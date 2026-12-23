import { computed } from 'vue';
import { fmt, compactNum } from '@/composables/usePlannerModel';
import { noteText } from '@/services/plannerEstimates';
import { useLocale } from '@/composables/useLocale';

/**
 * The state words and numbers the material cards and the editor show, from the planner model.
 * One colour role each: red = short (the number), sky = crafting fills it, green = enough.
 *
 * Whole plan: the engine's shortage per material (what the cards always showed). With a goal in
 * focus: that goal's own shortage after the goals above it took their share.
 */
export function useMaterialStates(m, focusGoal) {
  const { tUI } = useLocale();
  const focusState = computed(() => (focusGoal.value ? m.perGoal[focusGoal.value.key] || { shortages: {}, expShort: {} } : null));
  const shortages = () => (focusState.value ? focusState.value.shortages : m.total.shortages);
  const tierName = (item, i) => `T${item?.tier ?? i + 1}`;

  // one family = one number in one unit (its lowest tier): per-tier shortages move between tiers, their sum doesn't
  const eqShort = (fam) => {
    const sh = shortages();
    return fam.items.reduce((s, it, i) => s + (sh[it.id] || 0) * m.ratio ** i, 0);
  };
  const expNeed = (fam) => (focusGoal.value ? focusGoal.value.materials[fam.key] || 0 : m.totalNeeds[fam.key] || 0);
  const expShortOf = (fam) => (focusState.value ? focusState.value.expShort[fam.key] || 0 : m.total.expShort[fam.key] || 0);
  const crafted = (id) => {
    const t = m.total.materials[id];
    return t ? { up: t.synthesize || 0, down: t.decomposedGained || 0 } : { up: 0, down: 0 };
  };

  const famState = (fam) => {
    if (fam.unused) return { cls: 'muted', text: m.fill('planner.state.no_goal') };
    const lowest = tierName(fam.items[0], 0);
    if (focusGoal.value) {
      const short = fam.exp ? expShortOf(fam) : fam.items.some((it) => (shortages()[it.id] || 0) > 0);
      if (!short) return { cls: 'ok', text: m.fill('planner.state.goal_enough'), icon: 'check' };
      return fam.tiered
        ? { cls: 'bad', text: m.fill('planner.state.goal_eq', { tier: lowest }), num: `-${fmt(eqShort(fam))}` }
        : { cls: 'bad', text: m.fill('planner.state.goal'), num: m.fill('planner.state.short') };
    }
    if (fam.exp) return expShortOf(fam) ? { cls: 'bad', text: '', num: m.fill('planner.state.short') } : { cls: 'ok', text: m.fill('planner.state.enough'), icon: 'check' };
    if (fam.items.some((it) => (m.total.shortages[it.id] || 0) > 0)) {
      return fam.tiered ? { cls: 'bad', text: m.fill('planner.state.eq', { tier: lowest }), num: `-${fmt(eqShort(fam))}` } : { cls: 'bad', text: '', num: m.fill('planner.state.short') };
    }
    if (fam.items.some((it) => crafted(it.id).up > 0)) return { cls: 'craft', text: m.fill('planner.state.by_crafting'), icon: 'craft' };
    if (fam.items.some((it) => crafted(it.id).down > 0)) return { cls: 'craft', text: m.fill('planner.state.by_breakdown'), icon: 'breakdown' };
    return { cls: 'ok', text: m.fill('planner.state.enough'), icon: 'check' };
  };

  // the state after "필요 N ·" in an editor row
  const cellState = (id) => {
    if (focusGoal.value) {
      if (!focusGoal.value.materials[id]) return { cls: 'muted', text: '' };
      const s = shortages()[id] || 0;
      return s > 0 ? { cls: 'bad', text: `-${fmt(s)}` } : { cls: 'ok', text: '' };
    }
    if (!m.totalNeeds[id]) return { cls: 'muted', text: '' };
    const s = m.total.shortages[id] || 0;
    if (s > 0) return { cls: 'bad', text: `-${fmt(s)}` };
    const c = crafted(id);
    if (c.up > 0) return { cls: 'craft', text: fmt(c.up), icon: 'craft' };
    if (c.down > 0) return { cls: 'craft', text: fmt(c.down), icon: 'breakdown' };
    return { cls: 'ok', text: '' };
  };

  // the strip under a tile: −N short / ⇈N crafted / ✓ enough / nothing when not needed
  const band = (id) => {
    if (focusGoal.value) {
      const st = cellState(id);
      return st.cls === 'muted' ? { cls: 'none', text: '' } : { ...st, text: st.cls === 'bad' ? `-${compactNum(shortages()[id] || 0)}` : st.text };
    }
    if (!m.totalNeeds[id]) return { cls: 'none', text: '' };
    const s = m.total.shortages[id] || 0;
    if (s > 0) return { cls: 'bad', text: `-${compactNum(s)}` };
    const c = crafted(id);
    if (c.up > 0) return { cls: 'craft', text: compactNum(c.up), icon: 'craft' };
    if (c.down > 0) return { cls: 'craft', text: compactNum(c.down), icon: 'breakdown' };
    return { cls: 'ok', text: '', icon: 'check' };
  };

  // where a tier's stock went: the engine crafts upper tiers first from the tier below, so
  // "own 339, short 199" means the 339 went up into the next tier — say so
  const flow = (fam, id, i) => {
    const t = m.total.materials[id];
    if (!t || focusGoal.value || fam.exp) return '';
    const parts = [];
    const below = tierName(fam.items[i - 1], i - 1);
    const above = tierName(fam.items[i + 1], i + 1);
    if (t.synthesize) parts.push(m.fill('planner.flow.made', { tier: below, n: fmt(t.synthesize) }));
    if (t.synthesisConsumed) parts.push(m.fill('planner.flow.used_up', { tier: above, n: fmt(t.synthesisConsumed) }));
    if (t.decomposedGained) parts.push(m.fill('planner.flow.broken_in', { tier: above, n: fmt(t.decomposedGained) }));
    if (t.decomposedConsumed) parts.push(m.fill('planner.flow.broken_out', { tier: below, n: fmt(t.decomposedConsumed) }));
    return parts.join(' · ');
  };

  const usersLabel = (fam) => {
    const users = m.usersOf(fam);
    const all = m.calcGoals.length;
    const chars = m.calcGoals.filter((g) => g.type === 'character').length;
    const weaps = all - chars;
    if (users.length < 2) return '';
    if (users.length === all && all > 1) return m.fill('planner.users.all_goals', { n: all });
    if (users.every((u) => u.type === 'character') && users.length === chars && chars > 2) return m.fill('planner.users.all_characters', { n: chars });
    if (users.every((u) => u.type === 'weapon') && users.length === weaps && weaps > 2) return m.fill('planner.users.all_weapons', { n: weaps });
    return '';
  };
  const badUsers = (fam) => m.usersOf(fam).filter((u) => !u.ok).length;

  /**
   * How long a card takes to farm, for the whole plan or the focused goal: the days (weeks for a
   * weekly boss, runs without stamina) first, then what they are made of. Null = nothing to farm.
   * `short` fits a card; `full` is the sentence behind it (the editor, the tooltip).
   */
  const estimateOf = (fam) => {
    const e = (focusGoal.value ? m.perGoal[focusGoal.value.key]?.est : m.total.est)?.byCard?.[fam.key];
    if (!e) return null;
    const textOf = (base, source) => {
      const key = source ? `${base}.${source}` : base;
      return tUI(key) !== key ? tUI(key) : tUI(base);
    };
    if (e.noRoute) return { icon: 'leaf', cls: 'none', short: textOf('planner.card.noroute', e.unobtainableSource), rest: [], full: textOf('final.unobtainable', e.unobtainableSource) };
    const note = noteText(e.note, tUI);
    if (e.blocked) return { icon: 'alert', cls: 'warn', short: m.fill('planner.card.blocked'), rest: [], full: note };
    if (!Number(e.run)) return null;
    const runs = m.fill('planner.est.runs', { n: fmt(Number(e.run)) });
    const time = m.hasStamina && e.date ? m.fill(e.weekly ? 'planner.eta.weeks' : 'planner.eta.days', { n: fmt(e.date) }) : '';
    const rest = [time ? runs : '', m.hasStamina && e.resin ? m.fill('planner.est.stamina', { n: fmt(e.resin) }) : ''].filter(Boolean);
    return { icon: e.weekly ? 'crown' : 'calendar', cls: '', short: time || runs, rest, full: [[time || runs, ...rest].join(' · '), note].filter(Boolean).join(' — ') };
  };

  const tileName = (item, fam) => {
    const b = fam.exp ? null : band(item.id);
    const st = !b || b.cls === 'none' ? '' : b.cls === 'bad'
      ? `, ${m.fill('planner.state.short')} ${b.text.slice(1)}`
      : b.cls === 'craft' ? `, ${m.fill('planner.legend.craft_short')} ${b.text}` : `, ${m.fill('planner.state.enough')}`;
    return `${item.label}, ${m.fill('planner.owned')} ${fmt(m.inventory[item.id] || 0)}${st}`;
  };

  return { tierName, eqShort, expNeed, expShortOf, famState, cellState, band, flow, usersLabel, badUsers, estimateOf, tileName, shortages };
}

export default useMaterialStates;
