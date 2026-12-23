import { computed, reactive, toRaw } from 'vue';
import { usePlannerStore } from '@/store/planner';
import { useInventoryStore } from '@/store/inventory';
import { useGameStore } from '@/store/game';
import { useUserProfileStore } from '@/store/userProfile';
import { useLocale } from '@/composables/useLocale';
import { usePlannerHistory } from '@/composables/usePlannerHistory';
import { useStockDrafts } from '@/composables/useStockDrafts';
import { calculateMaterials, planMaterials } from '@/services/materialHelper/plannerCalc';
import { stockAfter } from '@/services/materialHelper/craftPlan';
import { planBoxOpening, createShortageEvaluator } from '@/services/materialHelper/boxPlan';
import { getSubstitutes, ownsSubstitute, allocateSubstitutes, partNeedsOf } from '@/services/materialHelper/substitutes';
import { spareTierStock } from '@/services/farmingStages';
import { createEstimator } from '@/services/plannerEstimates';
import { fillText } from '@/utils/fillText';

/**
 * Everything the planner page shows and does, game-agnostic:
 *
 * - the whole plan (every visible goal's needs, paid from the inventory with crafting) and its
 *   farming estimate;
 * - each goal in priority order: what it is still short of after the goals above it took their
 *   share (the same allocation goal Complete uses), whether it can be completed, its estimate;
 * - materials grouped the way the cards show them: per Category, a tiered SubCategory is one
 *   family (T1…Tn), any other material its own card; EXP categories as their items;
 * - the changes (received amount / overwrite / order / delete / hide / Complete / edit / boxes),
 *   each recorded first in the page history so ⌘Z or the log can take it back.
 */

export const fmt = (n) => (n ? Number(Math.round(n)).toLocaleString('en-US') : '0');
export const compactNum = (n) => (n >= 1e6
  ? `${(n / 1e6).toFixed(n >= 1e7 ? 1 : 2).replace(/\.?0+$/, '')}M`
  : n >= 1e5 ? `${Math.round(n / 1e3)}k` : fmt(n));
const pretty = (s) => String(s).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
// The words every name ends in: 'Elementary Combat Record', 'Advanced Combat Record' → 'Combat Record'
export const commonSuffix = (names) => {
  const words = names.map((n) => String(n ?? '').trim().split(/\s+/).filter(Boolean));
  if (words.length < 2 || words.some((w) => !w.length)) return '';
  const out = [];
  for (let i = 1; i <= words[0].length; i++) {
    const w = words[0][words[0].length - i];
    if (words.some((ws) => ws[ws.length - i] !== w)) break;
    out.unshift(w);
  }
  return out.join(' ');
};
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const EMPTY_BOX_PLAN = { steps: [], before: {}, after: {}, covered: {}, resolved: [] };
const EMPTY_SUBSTITUTE_PLAN = { uses: [], used: {}, covered: {}, remaining: {}, resolved: [] };

/** Settings with every current value moved up to its target (what Complete does to a goal). */
export function completedSettings(type, settings) {
  const next = { ...settings, currentLevel: settings.targetLevel };
  if (type !== 'character') return next;
  const raise = (group) => {
    const out = {};
    Object.keys(group).forEach((key) => {
      out[key] = key.endsWith('_current_level') ? group[key.replace('_current_level', '_target_level')] : group[key];
    });
    return out;
  };
  // WW-style skills
  if (settings.activeSkills) next.activeSkills = raise(settings.activeSkills);
  if (settings.passiveSkills) next.passiveSkills = raise(settings.passiveSkills);
  // Endfield-style skills
  if (settings.skills) {
    next.skills = {};
    Object.entries(settings.skills).forEach(([k, s]) => {
      next.skills[k] = { current_level: s.target_level, target_level: s.target_level, current_mastery: s.target_mastery, target_mastery: s.target_mastery };
    });
  }
  ['special', 'baseSkill'].forEach((group) => {
    if (!settings[group]) return;
    next[group] = {};
    Object.entries(settings[group]).forEach(([k, s]) => { next[group][k] = { current_level: s.target_level, target_level: s.target_level }; });
  });
  // attributes (Endfield attribute boosts, GFL2 bonus stats): true = "still to unlock", the only
  // thing the engine charges — once completed nothing is left, so all false. Endfield keeps how
  // many are unlocked in attributeLevel.
  if (settings.attributes) next.attributes = Object.fromEntries(Object.keys(settings.attributes).map((k) => [k, false]));
  if (settings.attributeLevel) {
    const t = settings.attributeLevel.target_level ?? 0;
    next.attributeLevel = { current_level: t, target_level: t };
  }
  return next;
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/**
 * A goal's settings with one logged change taken back and the changes made after it kept: each
 * value that is still what that change left (`after`) goes back to `before`; a value changed
 * since stays as it is now.
 */
export function revertSettings(current, before, after) {
  if (!isObj(current) || !isObj(before) || !isObj(after)) return clone(same(current, after) ? before : current);
  const out = {};
  new Set([...Object.keys(current), ...Object.keys(before), ...Object.keys(after)]).forEach((k) => {
    const v = isObj(current[k]) && isObj(before[k]) && isObj(after[k])
      ? revertSettings(current[k], before[k], after[k])
      : clone(same(current[k], after[k]) ? before[k] : current[k]);
    if (v !== undefined) out[k] = v;
  });
  return out;
}

export function usePlannerModel() {
  const plannerStore = usePlannerStore();
  const inventoryStore = useInventoryStore();
  const gameStore = useGameStore();
  const userProfileStore = useUserProfileStore();
  const { locale, tUI, tMaterial, tCharacter, tWeapon } = useLocale();
  const history = usePlannerHistory();

  const fill = (key, vars = {}) => fillText(tUI(key), vars);
  // A tier line the sheet has no translation for yet: its key is an English code, so another language
  // takes the words its materials share ("저주파수 / 중주파수 전투 기원 성핵" → "전투 기원 성핵"), or
  // else the lowest tier's name
  const lineName = (sub) => {
    if (locale.value === 'en') return '';
    const items = Object.values(byId.value).filter((m) => m.SubCategory === sub);
    if (items.length < 2 || new Set(items.map((m) => m.tier)).size !== items.length) return '';
    items.sort((a, b) => (a.tier || 0) - (b.tier || 0));
    // (a tier still in English shares no word with the others: "초급 / 중급 무기 부품: 장식" name the line)
    const names = items.map((m) => tMaterial(m.game_id, '')).filter(Boolean);
    return names.length ? commonSuffix(names) || label(items[0].game_id) : '';
  };
  // A SubCategory that is all its category holds (Silver Palace's weeklyBoss → `skill_boss`) says no
  // more than the category does: without a name of its own it goes by the category's
  const onlyOneIn = (sub) => {
    const cats = Object.entries(db.value).filter(([, items]) => Object.values(items || {}).some((m) => m?.SubCategory === sub));
    if (cats.length !== 1 || !Object.values(cats[0][1]).every((m) => m?.SubCategory === sub)) return '';
    const key = `category.${cats[0][0]}`;
    return tUI(key) !== key ? tUI(key) : '';
  };
  const plainName = (name) => {
    const key = `category.${name}`;
    const t = tUI(key);
    return t !== key ? t : onlyOneIn(name) || lineName(name) || pretty(name);
  };
  // A Category's name goes through sectionName (it may borrow its SubCategory's); anything else
  // (a SubCategory, an estimate line) is its own translation
  const catName = (name) => (db.value[name] ? sectionName(name, db.value[name]) : plainName(name));
  // An estimate line of a SubCategory that is all its category holds is that category's time: it goes by
  // the heading's name (Silver Palace: "Gathering Material" on the board, "Break Material" in the panel)
  const estName = (cat, sub) => {
    const items = Object.values(db.value[cat] || {});
    return items.length && items.every((m) => m?.SubCategory === sub) ? sectionName(cat, db.value[cat]) : catName(sub);
  };

  // ── game data ──
  const config = computed(() => gameStore.currentGame?.config || {});
  const db = computed(() => gameStore.getData('materials') || {});
  const tiers = computed(() => gameStore.getData('tiers') || {});
  const ratio = computed(() => Number(config.value?.materials?.synthesis?.ratio || config.value?.constants?.SYNTHESIS_RATIO) || 3);
  const supportsDecomposition = computed(() => config.value?.materials?.synthesis?.supportsDecomposition ?? false);
  const hasStamina = computed(() => Boolean(config.value?.stamina));
  const inventory = computed(() => inventoryStore.inventory);

  const byId = computed(() => {
    const out = {};
    Object.values(db.value).forEach((cat) => Object.values(cat || {}).forEach((m) => { if (m?.game_id != null) out[String(m.game_id)] = m; }));
    return out;
  });
  const fieldOf = (id, field) => byId.value[String(id)]?.[field] ?? null;
  // EXP categories: items with a value > 0, highest value first (paid in that order)
  const expCats = computed(() => {
    const out = {};
    Object.entries(db.value).forEach(([cat, items]) => {
      const list = Object.values(items || {}).filter((m) => typeof m?.value === 'number' && m.value > 0);
      const first = Object.values(items || {})[0];
      if (list.length && typeof first?.value === 'number' && first.value > 0) {
        out[cat] = list.map((m) => ({ id: String(m.game_id), value: m.value })).sort((a, b) => b.value - a.value);
      }
    });
    return out;
  });
  const isExp = (key) => key in expCats.value;
  const craftNeedsOf = (materials) => Object.fromEntries(Object.entries(materials || {})
    .filter(([id, qty]) => id !== 'processed' && !isExp(id) && qty > 0));
  const expValueOf = (inv, cat) => (expCats.value[cat] || []).reduce((s, it) => s + (Number(inv[it.id]) || 0) * it.value, 0);
  // The currency is all its category holds, so the heading and the coin are one name: whichever of the
  // two the sheet translates (DNA only the coin, GFL2 only the category: "크레딧" stood over "쿠퍼")
  const coinName = computed(() => {
    const items = Object.values(db.value.credit || {});
    if (items.length !== 1) return null;
    const text = tUI('category.credit');
    return { id: String(items[0].game_id), name: tMaterial(items[0].game_id, '') || (text !== 'category.credit' ? text : items[0].label) };
  });
  const label = (id) => (isExp(id) ? catName(id)
    : String(id) === coinName.value?.id ? coinName.value.name : tMaterial(id, fieldOf(id, 'label') || String(id)));

  const charById = computed(() => Object.fromEntries(Object.values(gameStore.getData('characters') || {}).map((c) => [String(c.game_id), c])));
  const weapById = computed(() => Object.fromEntries(Object.values(gameStore.getData('weapons') || {}).map((w) => [String(w.game_id), w])));

  // ── goals ──
  const allGoals = computed(() => plannerStore.goals.map((g, index) => {
    const info = (g.type === 'character' ? charById.value : weapById.value)[String(g.id)];
    const name = info ? (g.type === 'character' ? tCharacter(g.id, info.display_name) : tWeapon(g.id, info.display_name)) : String(g.id);
    return { key: `${g.type}_${g.id}`, id: g.id, type: g.type, index, isHidden: !!g.isHidden, exists: !!info, name, icon: info?.icon || '', rarity: info?.rarity, materials: g.materials || {} };
  }));
  // priority order = the stored order; hidden goals sit out of it
  const goals = computed(() => allGoals.value.filter((g) => !g.isHidden));
  const hiddenGoals = computed(() => allGoals.value.filter((g) => g.isHidden));
  const calcGoals = computed(() => goals.value.filter((g) => g.exists));

  const substitutes = computed(() => getSubstitutes(gameStore.getData('boxes')));
  const hasOwnedSubstitute = computed(() => ownsSubstitute(substitutes.value, inventory.value));
  const goalParts = (goal) => (hasOwnedSubstitute.value ? plannerStore.calculateMaterialParts(goal.id, goal.type) : {});

  const estimator = computed(() => createEstimator({
    config: config.value,
    materialsDb: db.value,
    tiers: tiers.value,
    dungeonLevels: userProfileStore.dungeonLevels,
    dailyStamina: userProfileStore.dailyStamina,
    fieldOf,
  }));

  // ── the whole plan ──
  const totalNeeds = computed(() => {
    const needs = {};
    calcGoals.value.forEach((g) => Object.entries(g.materials).forEach(([id, q]) => { if (id !== 'processed') needs[id] = (needs[id] || 0) + q; }));
    return needs;
  });

  const total = computed(() => {
    const needs = totalNeeds.value;
    const owned = { ...inventory.value };
    // The engine's shortages (cards) and the spare tiered stock it leaves (run estimate)
    // (a copy: the engine works on the stock it is given, and `owned` stays the real stock)
    const { final_needs = {}, final_inventory = {} } = calculateMaterials({ ...owned }, tiers.value, { ...needs });
    const tierStock = spareTierStock(tiers.value, final_inventory);
    // The crafting Complete carries out: badges, the crafting plan, the editor's flow line
    const plan = planMaterials(inventory.value, craftNeedsOf(needs), tiers.value);
    const materials = {};
    const shortages = {};
    Object.entries(needs).forEach(([id, need]) => {
      if (isExp(id)) return;
      const category = fieldOf(id, 'Category');
      if (!category) return; // stale ids the data no longer has
      const sub = fieldOf(id, 'SubCategory') || category;
      const ownedQty = Number(owned[id]) || 0;
      const synthesize = plan.synthesized[id] || 0;
      const shortage = sub in tiers.value ? (final_needs[id] || 0) : Math.max(0, need - ownedQty - synthesize);
      if (shortage > 0) shortages[id] = shortage;
      materials[id] = {
        need, shortage, synthesize, owned: ownedQty,
        synthesisConsumed: plan.synthesisConsumed[id] || 0,
        decomposedConsumed: plan.decomposedConsumed[id] || 0,
        decomposedGained: plan.decomposedGained[id] || 0,
      };
    });
    const expShort = {};
    Object.keys(expCats.value).forEach((cat) => {
      if (needs[cat] > 0) {
        materials[cat] = { need: needs[cat], shortage: 0, synthesize: 0, owned: 0 };
        expShort[cat] = Math.max(0, needs[cat] - expValueOf(owned, cat));
      }
    });
    const est = estimator.value(materials, { inventory: owned, tierStock });
    return { needs, materials, shortages, expShort, plan, tierStock, est };
  });

  // ── each goal, in priority order ──
  // A goal's materials are reserved for it whether or not it can be completed yet, so a goal
  // below it can't take them (as goal Complete would leave them).
  const allocate = (stock, goal) => {
    const needs = craftNeedsOf(goal.materials);
    const plan = planMaterials(stock, needs, tiers.value);
    const shortages = { ...(plan.shortages || {}) };
    const remaining = { ...stockAfter(stock, needs, plan) };
    const expShort = {};
    Object.entries(goal.materials).filter(([id]) => isExp(id)).forEach(([cat, qty]) => {
      if (expValueOf(stock, cat) < qty) expShort[cat] = qty - expValueOf(stock, cat);
      let left = qty;
      for (const it of expCats.value[cat]) {
        const use = Math.min(remaining[it.id] || 0, Math.ceil(left / it.value));
        remaining[it.id] = (remaining[it.id] || 0) - use;
        left -= use * it.value;
        if (left <= 0) break;
      }
    });
    return { plan, shortages, expShort, remaining };
  };

  const etaOf = (est) => {
    const parts = [];
    const t = est.totals;
    if (hasStamina.value) {
      if (t.totalDays) parts.push({ icon: 'calendar', text: fill('planner.eta.days', { n: t.totalDays }), title: fill('planner.eta.days_title', { n: t.totalDays }) });
    } else if (t.totalRuns) {
      parts.push({ icon: 'calendar', text: fill('planner.eta.runs', { n: t.totalRuns }), title: fill('planner.eta.runs_title', { n: t.totalRuns }) });
    }
    if (t.totalWeeks) parts.push({ icon: 'crown', text: fill('planner.eta.weeks', { n: t.totalWeeks }), title: fill('planner.eta.weeks_title', { n: t.totalWeeks }) });
    if (est.noRoute.length) {
      const sources = [...new Set(est.noRoute.map((r) => r.source || ''))];
      const key = sources.length === 1 && sources[0] ? `planner.noroute.${sources[0]}` : 'planner.noroute';
      const text = tUI(key) !== key ? fill(key, { n: est.noRoute.length }) : fill('planner.noroute', { n: est.noRoute.length });
      parts.push({ icon: 'leaf', text, title: est.noRoute.map((r) => estName(r.category, r.subCategory)).join(', ') });
    }
    const blocked = Object.values(est.bySub).filter((e) => e.blocked).length;
    if (blocked) parts.push({ icon: 'alert', text: fill('planner.eta.blocked', { n: blocked }), title: tUI('planner.eta.blocked_title') });
    return parts;
  };

  const perGoal = computed(() => {
    const out = {};
    let remaining = { ...inventory.value };
    for (const goal of calcGoals.value) {
      const before = remaining;
      const r = allocate(remaining, goal);
      remaining = r.remaining;
      // what is still short, the game fills from substitutes; this goal reserves them
      let left = { ...r.shortages };
      if (Object.keys(left).length > 0 && substitutes.value.length) {
        const covered = allocateSubstitutes(left, substitutes.value, remaining, partNeedsOf(goalParts(goal)));
        left = covered.remaining;
        Object.entries(covered.used).forEach(([subId, count]) => { remaining[subId] = Math.max(0, (remaining[subId] || 0) - count); });
      }
      const shortCount = Object.values(left).filter((q) => q > 0).length + Object.keys(r.expShort).length;
      const materials = {};
      Object.entries(goal.materials).forEach(([id, need]) => {
        if (id === 'processed' || !(need > 0)) return;
        materials[id] = isExp(id)
          ? { need, shortage: 0, synthesize: 0, owned: 0 }
          : { need, shortage: r.shortages[id] || 0, synthesize: r.plan.synthesized?.[id] || 0, owned: Number(before[id]) || 0 };
      });
      const est = shortCount ? estimator.value(materials, { inventory: before, tierStock: spareTierStock(tiers.value, r.remaining) }) : null;
      out[goal.key] = {
        shortages: r.shortages, expShort: r.expShort, shortCount, ready: shortCount === 0,
        crafted: { up: r.plan.synthesized || {}, down: r.plan.decomposedGained || {} },
        est, eta: est ? etaOf(est) : [],
      };
    }
    return out;
  });
  const goalState = (key) => perGoal.value[key] || null;
  const readyCount = computed(() => calcGoals.value.filter((g) => perGoal.value[g.key]?.ready).length);
  const totalEta = computed(() => etaOf(total.value.est));
  /** Days / weeks (runs without stamina) of a board section: the head summary's parts, for its category only. */
  const sectionEta = (sec) => {
    const est = total.value.est;
    const cards = sec.families.filter((f) => est.byCard[f.key]?.run);
    if (cards.length < 2) return []; // one card: it says the same itself
    return etaOf({ totals: est.totalsOf([sec.key]), noRoute: [], bySub: {} });
  };

  // shortages if the stock were `next`: the whole plan (focusKey null) or one goal after the goals above it
  const shortAfter = (next, focusKey = null) => {
    if (!focusKey) {
      const needs = totalNeeds.value;
      const plan = planMaterials(next, craftNeedsOf(needs), tiers.value);
      const expShort = {};
      Object.keys(needs).filter(isExp).forEach((cat) => { expShort[cat] = Math.max(0, needs[cat] - expValueOf(next, cat)); });
      return { shortages: plan.shortages || {}, expShort };
    }
    let remaining = { ...next };
    for (const goal of calcGoals.value) {
      const r = allocate(remaining, goal);
      if (goal.key === focusKey) return r;
      remaining = r.remaining;
    }
    return { shortages: {}, expShort: {} };
  };

  // ── materials as cards ──
  const familiesOf = (cat, items, sec, onlyNeeded) => {
    const out = [];
    if (isExp(cat)) {
      if (onlyNeeded && !totalNeeds.value[cat]) return out;
      const list = Object.values(items || {}).filter((m) => m?.value > 0).sort((a, b) => a.value - b.value)
        .map((m) => ({ id: String(m.game_id), label: label(m.game_id), icon: m.icon, value: m.value, rarity: m.rarity ?? m.tier }));
      if (list.length) out.push({ key: cat, label: sec, exp: true, items: list, needKeys: [cat], sec });
      return out;
    }
    const subs = {};
    Object.values(items || {}).forEach((m) => { if (m?.game_id != null) (subs[m.SubCategory ?? cat] ||= []).push(m); });
    Object.entries(subs).forEach(([sub, list]) => {
      const tiered = list.length > 1 && new Set(list.map((m) => m.tier)).size > 1;
      const toItem = (m) => ({ id: String(m.game_id), label: label(m.game_id), icon: m.icon, tier: m.tier, rarity: m.rarity ?? m.tier });
      if (tiered) {
        if (onlyNeeded && !list.some((m) => totalNeeds.value[String(m.game_id)])) return;
        const sorted = [...list].sort((a, b) => (a.tier || 0) - (b.tier || 0));
        out.push({ key: `${cat}::${sub}`, sub, label: catName(sub), tiered: true, items: sorted.map(toItem), needKeys: sorted.map((m) => String(m.game_id)), sec });
      } else {
        list.filter((m) => !onlyNeeded || totalNeeds.value[String(m.game_id)])
          .forEach((m) => out.push({ key: String(m.game_id), label: label(m.game_id), single: true, items: [toItem(m)], needKeys: [String(m.game_id)], sec }));
      }
    });
    return out;
  };
  // A category's heading: its own name, or — when the locale only names its one SubCategory
  // (WW's `weekly` holds only `weeklyboss`) — that name
  // When other categories hold that SubCategory too (Endfield's player_exp_early / _late are both
  // `player_exp`), its name would say both: the words every item's name ends in say which one
  // ("Elementary / Advanced Cognitive Carrier" → "Cognitive Carrier").
  const sectionName = (cat, items) => {
    if (cat === 'credit' && coinName.value) return coinName.value.name;
    const own = tUI(`category.${cat}`);
    if (own !== `category.${cat}`) return own;
    const list = Object.values(items || {});
    const subs = [...new Set(list.map((m) => m?.SubCategory).filter(Boolean))];
    if (subs.length === 1 && tUI(`category.${subs[0]}`) !== `category.${subs[0]}`) {
      const shared = Object.entries(db.value).some(([c, its]) => c !== cat && Object.values(its || {}).some((m) => m?.SubCategory === subs[0]));
      if (!shared) return tUI(`category.${subs[0]}`);
      const suffix = commonSuffix(list.map((m) => tMaterial(m.game_id, m.label || String(m.game_id))));
      if (suffix) return suffix;
    }
    return pretty(cat);
  };
  // One section per category, in data order: never two under one heading (the board puts small ones
  // side by side, services/boardRows.js)
  const sections = computed(() => Object.entries(db.value).map(([cat, items]) => {
    const label = sectionName(cat, items);
    return { key: cat, label, families: familiesOf(cat, items, label, true) };
  }).filter((s) => s.families.length));
  // every material of the game, needed or not (the board's search)
  const catalogSections = computed(() => Object.entries(db.value).map(([cat, items]) => {
    const label = sectionName(cat, items);
    return { key: cat, label, families: familiesOf(cat, items, label, false) };
  }));
  const catalog = computed(() => catalogSections.value.flatMap((s) => s.families));

  // who uses a family, with that goal's state for it (priority allocation)
  const usersOf = (fam) => calcGoals.value.map((g, gi) => {
    const qty = fam.needKeys.reduce((s, k) => s + (g.materials[k] || 0), 0);
    if (!qty) return null;
    const pg = perGoal.value[g.key] || { shortages: {}, expShort: {} };
    const short = fam.exp ? (pg.expShort[fam.key] || 0) : fam.needKeys.reduce((s, k) => s + (pg.shortages[k] || 0), 0);
    const tierText = (map, sign = '') => fam.needKeys.map((k, i) => (map[k] ? `T${fam.items[i]?.tier ?? i + 1} ${sign}${fmt(map[k])}` : null)).filter(Boolean).join(' · ');
    return {
      key: g.key, name: g.name, icon: g.icon, type: g.type, gi, qty, short, ok: short <= 0,
      need: fam.tiered ? tierText(g.materials) : fmt(qty),
      shortText: fam.tiered && !fam.exp ? tierText(pg.shortages, '-') : fmt(short),
    };
  }).filter(Boolean);

  // ── boxes and substitutes ──
  const shortageEvaluator = computed(() => createShortageEvaluator({
    totalNeeds: totalNeeds.value,
    tieredMaterials: tiers.value,
    expCategories: expCats.value,
    calculate: calculateMaterials,
    subCategoryOf: (id) => fieldOf(id, 'SubCategory') || fieldOf(id, 'Category'),
  }));
  const boxPlan = computed(() => {
    const boxes = Object.values(gameStore.getData('boxes') || {}).filter((box) => box?.type !== 'substitute');
    if (!boxes.some((box) => (inventory.value[box.game_id] || 0) > 0)) return EMPTY_BOX_PLAN;
    return planBoxOpening({ inventory: inventory.value, boxes, evaluate: shortageEvaluator.value });
  });
  const substitutePlan = computed(() => {
    if (!hasOwnedSubstitute.value) return EMPTY_SUBSTITUTE_PLAN;
    const shortages = boxPlan.value.steps.length > 0 ? boxPlan.value.after : shortageEvaluator.value(inventory.value);
    const partNeeds = partNeedsOf(...calcGoals.value.map(goalParts));
    return allocateSubstitutes(shortages, substitutes.value, inventory.value, partNeeds);
  });
  const craftSteps = computed(() => (total.value.plan.steps || [])
    .filter((s) => s.type === 'synthesis' || supportsDecomposition.value));

  // ── completion ──
  /**
   * Can these materials be paid from the inventory, crafting included (planCrafting), and what
   * is still missing after substitutes? Used by goal Complete and by a dialog tab's Complete.
   */
  const validate = (requiredMaterials, stock, partNeeds = {}) => {
    const shortages = [];
    Object.entries(requiredMaterials).forEach(([id, qty]) => {
      if (!isExp(id)) return;
      const have = expValueOf(stock, id);
      if (have < qty) shortages.push({ materialId: id, materialName: catName(id), needed: qty - have });
    });
    const plan = planMaterials(stock, craftNeedsOf(requiredMaterials), tiers.value);
    Object.entries(plan.shortages).forEach(([id, needed]) => shortages.push({ materialId: id, materialName: label(id), needed }));
    const covered = allocateSubstitutes(Object.fromEntries(shortages.map((s) => [String(s.materialId), s.needed])), substitutes.value, stock, partNeeds);
    const left = shortages.filter((s) => covered.remaining[String(s.materialId)] > 0)
      .map((s) => ({ ...s, needed: covered.remaining[String(s.materialId)] }));
    return { canComplete: left.length === 0, shortages: left, craftSteps: plan.steps, craftDelta: plan.delta, substitutesUsed: covered.uses };
  };

  /** The stock after paying `materials`: the plan's crafting, then the needs (EXP highest value first), then substitutes. */
  const paidStock = (materials, stock, validation) => {
    const next = { ...stock };
    Object.entries(validation.craftDelta || {}).forEach(([id, d]) => { next[id] = (Number(next[id]) || 0) + d; });
    const take = (id, qty) => { const left = (Number(next[id]) || 0) - qty; if (left > 0) next[id] = left; else delete next[id]; };
    Object.entries(materials).forEach(([id, qty]) => {
      if (id === 'processed' || !(qty > 0)) return;
      if (isExp(id)) {
        let left = qty;
        for (const it of expCats.value[id]) {
          const use = Math.min(Number(next[it.id]) || 0, Math.ceil(left / it.value));
          if (use > 0) { take(it.id, use); left -= use * it.value; }
          if (left <= 0) break;
        }
        return;
      }
      take(id, qty);
    });
    validation.substitutesUsed.forEach(({ substituteId, count }) => take(substituteId, count));
    Object.keys(next).forEach((id) => { if (!(next[id] > 0)) delete next[id]; });
    return next;
  };
  const diff = (from, to) => {
    const deltas = {};
    new Set([...Object.keys(from), ...Object.keys(to)]).forEach((id) => {
      const d = (Number(to[id]) || 0) - (Number(from[id]) || 0);
      if (d) deltas[id] = d;
    });
    return deltas;
  };

  const settingsOf = (goal) => (goal.type === 'character' ? plannerStore.characterSettings[goal.id] : plannerStore.weaponSettings[goal.id]);
  const writeSettings = (goal, settings) => (goal.type === 'character'
    ? plannerStore.updateCharacterSettings(goal.id, settings)
    : plannerStore.updateWeaponSettings(goal.id, settings));
  const recalcGoal = (goal) => plannerStore.addGoal({ id: goal.id, type: goal.type, materials: plannerStore.calculateAllMaterials(goal.id, goal.type) || {} });

  /** What Complete would do for this goal, for the done menu. */
  const completionOf = (key) => {
    const goal = allGoals.value.find((g) => g.key === key);
    if (!goal) return null;
    const settings = settingsOf(goal);
    const validation = validate(goal.materials, inventory.value, partNeedsOf(goalParts(goal)));
    const after = validation.canComplete ? paidStock(goal.materials, inventory.value, validation) : null;
    const deltas = after ? diff(inventory.value, after) : {};
    return { goal, settings, validation, after, deltas, priorityReady: !!perGoal.value[key]?.ready };
  };

  const goalOpOf = (kind, goal) => ({ kind, key: goal.key, type: goal.type, id: goal.id, settings: clone(settingsOf(goal)), materials: clone(goal.materials), isHidden: goal.isHidden });

  /** Complete: deduct (crafting, needs, substitutes) or only mark done; then current = target and hide. */
  const completeGoal = (key, deduct) => {
    const c = completionOf(key);
    if (!c || !c.settings) return null;
    if (deduct && !c.validation.canComplete) return null;
    const { goal } = c;
    const touch = [{ type: goal.type, id: goal.id }];
    const done = completedSettings(goal.type, c.settings);
    const goalOp = { ...goalOpOf('complete', goal), after: clone(done) };
    if (deduct) {
      history.record(fill('planner.log.complete', { name: goal.name, n: Object.values(c.deltas).filter((d) => d < 0).length }), { deltas: c.deltas, goalOp, touch });
      inventoryStore.inventory = c.after;
      inventoryStore.saveInventory(inventoryStore.currentGameId);
    } else {
      history.record(fill('planner.log.mark_done', { name: goal.name }), { goalOp, touch });
    }
    writeSettings(goal, done);
    plannerStore.hideGoal(goal.id, goal.type);
    recalcGoal(goal);
    return c;
  };

  // ── stock edits: typed numbers wait in the shared drafts until Save (useStockDrafts) ──
  const drafts = useStockDrafts();
  /**
   * Anything else that changes the stock (Complete, opening boxes, undo, a revert) waits for them:
   * a typed total (`=70`) was read off the game with the stock as it is now. '' = nothing waiting.
   */
  const unsavedNote = () => (drafts.count.value ? fill('planner.save.first', { n: drafts.count.value }) : '');

  const openBoxes = (step) => {
    const owned = Number(inventory.value[step?.boxId]) || 0;
    if (!step || step.count <= 0 || owned < step.count) return false;
    const deltas = { [step.boxId]: -step.count };
    Object.entries(step.gains || {}).forEach(([id, q]) => { deltas[id] = (deltas[id] || 0) + q; });
    history.record(fill('planner.log.boxes', { name: label(step.boxId), n: step.count }), { deltas });
    inventoryStore.batchUpdateMaterials([
      { materialId: step.boxId, quantity: step.count, operation: 'remove' },
      ...Object.entries(step.gains || {}).map(([materialId, quantity]) => ({ materialId, quantity, operation: 'add' })),
    ]);
    return true;
  };

  // ── goal order / remove / hide ──
  const moveGoal = (fromVis, toVis) => {
    const list = goals.value;
    if (fromVis === toVis || toVis < 0 || toVis >= list.length || !list[fromVis]) return;
    const from = list[fromVis].index;
    const to = list[toVis].index;
    history.record(fill('planner.log.move', { name: list[fromVis].name, from: fromVis + 1, to: toVis + 1 }), { goalOp: { kind: 'move', key: list[fromVis].key, from, to } });
    plannerStore.moveGoalToIndex(from, to);
  };
  const removeGoal = (key) => {
    const g = allGoals.value.find((x) => x.key === key);
    if (!g) return;
    const raw = toRaw(plannerStore.goals[g.index]);
    history.record(fill('planner.log.remove', { name: g.name }), { goalOp: { kind: 'remove', goal: clone(raw), index: g.index } });
    plannerStore.removeGoal(g.id, g.type);
  };
  const setHidden = (key, hidden) => {
    const g = allGoals.value.find((x) => x.key === key);
    if (!g || g.isHidden === hidden) return;
    history.record(fill(hidden ? 'planner.log.hide' : 'planner.log.reveal', { name: g.name }), { goalOp: { kind: hidden ? 'hide' : 'reveal', key } });
    if (hidden) plannerStore.hideGoal(g.id, g.type); else plannerStore.revealGoal(g.id, g.type);
  };

  // what reverting a logged goal change does (history.revert)
  const undoGoalOp = (op) => {
    const find = () => plannerStore.goals.findIndex((g) => `${g.type}_${g.id}` === op.key);
    if (op.kind === 'move') {
      return { apply: () => { const i = find(); if (i >= 0) plannerStore.moveGoalToIndex(i, Math.min(op.from, plannerStore.goals.length - 1)); } };
    }
    if (op.kind === 'remove') {
      return { apply: () => {
        if (plannerStore.goals.some((g) => g.id === op.goal.id && g.type === op.goal.type)) return;
        const list = [...plannerStore.goals];
        list.splice(Math.min(op.index, list.length), 0, op.goal);
        plannerStore.goals = list;
        plannerStore.saveGoals(plannerStore.currentGameId);
      } };
    }
    if (op.kind === 'hide' || op.kind === 'reveal') {
      return { apply: () => {
        const i = find(); if (i < 0) return;
        const g = plannerStore.goals[i];
        if (op.kind === 'hide') plannerStore.revealGoal(g.id, g.type); else plannerStore.hideGoal(g.id, g.type);
      } };
    }
    // complete / edit / tab: the settings this change replaced, put back where nothing has
    // changed them since (later edits of the same goal stay); the materials follow the settings
    return {
      touch: [{ type: op.type, id: op.id }],
      apply: () => {
        const field = op.type === 'character' ? 'characterSettings' : 'weaponSettings';
        const current = plannerStore[field][op.id];
        const settings = current === undefined ? clone(op.settings) : revertSettings(current, op.settings, op.after ?? current);
        plannerStore[field] = { ...plannerStore[field], [op.id]: settings };
        plannerStore.saveSettings(plannerStore.currentGameId);
        const i = find();
        if (i < 0) return; // deleted since: that stays (its own log entry brings it back)
        const list = [...plannerStore.goals];
        const materials = plannerStore.calculateAllMaterials(op.id, op.type) || clone(op.materials);
        // Complete hid the goal; taking it back shows it again
        list[i] = { ...list[i], materials, ...(op.kind === 'complete' ? { isHidden: !!op.isHidden } : {}) };
        plannerStore.goals = list;
        plannerStore.saveGoals(plannerStore.currentGameId);
      },
    };
  };
  const revertEntry = (seq) => history.revert(seq, undoGoalOp, (entry) => fill('planner.log.revert', { label: entry.label }));

  // ── growth dialog edits: one log entry per dialog session ──
  let editSession = null;
  const beginEdit = (key) => {
    const goal = allGoals.value.find((g) => g.key === key);
    editSession = null; // never left over from another dialog
    if (!goal) return;
    editSession = { gameId: gameStore.currentGameId, key, goal, before: history.snapshot([{ type: goal.type, id: goal.id }]), op: goalOpOf('edit', goal), settings: JSON.stringify(settingsOf(goal) || null) };
  };
  /** Record the dialog's changes so far (on close, and before a tab Complete inside it). */
  const flushEdit = (keepOpen = false) => {
    const s = editSession;
    if (!s) return;
    // the game changed under an open dialog: its snapshot is the other game's — recording it here
    // would put that game's stock and goals into this one on undo
    if (s.gameId !== gameStore.currentGameId) { editSession = null; return; }
    const now = JSON.stringify(settingsOf(s.goal) || null);
    if (now !== s.settings) history.record(fill('planner.log.edit', { name: s.goal.name }), { before: s.before, goalOp: { ...s.op, after: clone(settingsOf(s.goal)) } });
    editSession = null;
    if (keepOpen) beginEdit(s.key);
  };
  /** Start the dialog's session again from now without recording (a change it made was logged on its own). */
  const restartEdit = () => {
    const s = editSession;
    editSession = null;
    if (s) beginEdit(s.key);
  };

  // reactive: computeds read as plain values (m.total.plan, m.goals) in templates and scripts alike
  return reactive({
    // data
    config, db, tiers, ratio, hasStamina, supportsDecomposition, inventory, byId, expCats, isExp, label, catName, sectionName, estName, fill, hasOwnedSubstitute,
    goals, hiddenGoals, calcGoals, allGoals, perGoal, goalState, readyCount, total, totalEta, sectionEta, totalNeeds,
    sections, catalog, catalogSections, usersOf, shortAfter, expValueOf, boxPlan, substitutePlan, craftSteps,
    // actions
    drafts, unsavedNote, openBoxes, moveGoal, removeGoal, setHidden, completionOf, completeGoal, validate, paidStock, diff,
    settingsOf, writeSettings, recalcGoal, goalOpOf, beginEdit, flushEdit, restartEdit, revertEntry,
    history,
  });
}

export default usePlannerModel;
