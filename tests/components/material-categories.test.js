import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, RouterLinkStub, flushPromises } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * What stands under which heading, on the Planner and the Inventory of every game with its real
 * data and Korean names. Small categories used to be merged under one joined heading ("coins ·
 * boss · ascension · EXP…"), which also kept naming the ones "short only" had hidden (2026-12-23) —
 * and every other test passed, since none looked at the headings.
 *
 * Reads the page as a person does — a heading, then the cards up to the next heading — so it holds
 * whatever the markup between them is.
 */
const { current } = vi.hoisted(() => {
  class MemoryStorage {
    map = new Map();
    get length() { return this.map.size; }
    key(i) { return [...this.map.keys()][i] ?? null; }
    getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
    setItem(k, v) { this.map.set(k, String(v)); }
    removeItem(k) { this.map.delete(k); }
    clear() { this.map.clear(); }
  }
  globalThis.localStorage = new MemoryStorage();
  localStorage.setItem('gameplanner_locale', JSON.stringify('ko')); // read once, when useLocale loads
  return { current: { game: null } };
});
// (the real useLocale, with every game's texts loaded as the app does: a mock of it hid one game's
// names showing up in another)
vi.mock('@/store/game', () => ({
  useGameStore: () => ({
    get currentGameId() { return current.game.id; },
    get currentGameConfig() { return current.game.config; },
    get currentGame() { return current.game; },
    get formFields() { return current.game.config.formFields; },
    getData: (t) => current.game.getData(t),
    getComponent: (name) => current.game.components?.[name] ?? null,
  }),
}));

import { getGame, supportedGames } from '@/games';
import { usePlannerStore } from '@/store/planner';
import { useInventoryStore } from '@/store/inventory';
import { resetPlannerHistory } from '@/composables/usePlannerHistory';
import PlannerView from '@/views/PlannerView.vue';
import InventoryView from '@/views/InventoryView.vue';
import { useLocale } from '@/composables/useLocale';
import baseKo from '@/locales/ko.json';

const gameKo = import.meta.glob('/src/games/*/locales/ko.json', { eager: true, import: 'default' });

let wrapper;
const open = async (view) => {
  wrapper = mount(view, { attachTo: document.body, global: { stubs: { RouterLink: RouterLinkStub } } });
  await flushPromises();
  await nextTick();
};
/** Every heading with the cards (and folds) between it and the next one. */
const headings = () => {
  const out = [];
  document.querySelectorAll('.mats h3.sec, .mats .fam, .mats .fold').forEach((el) => {
    if (el.matches('h3')) out.push({ text: el.querySelector('span').textContent.trim(), cards: [], folds: 0 });
    else if (!out.length) throw new Error(`a card with no heading over it: ${el.dataset.fam}`);
    else if (el.matches('.fold')) out.at(-1).folds += 1;
    else out.at(-1).cards.push(el);
  });
  return out;
};
const checkHeadings = (where) => {
  const m = wrapper.vm.$.setupState.m;
  const list = headings();
  expect(list.length, where).toBeGreaterThan(0);
  const seen = list.map(({ text, cards, folds }) => {
    expect(cards.length + folds, `${where}: "${text}" has nothing under it`).toBeGreaterThan(0);
    const categories = [...new Set(cards.flatMap((c) => [...c.querySelectorAll('.tile')].map((t) => Object.keys(m.db).find((cat) => Object.values(m.db[cat]).some((x) => String(x.game_id) === t.dataset.tile)))))];
    expect(categories.length, `${where}: "${text}" holds ${categories.join(' + ')}`).toBeLessThanOrEqual(1);
    if (categories[0]) expect(text, where).toBe(m.sectionName(categories[0], m.db[categories[0]]));
    return text;
  });
  expect(new Set(seen).size, `${where}: a heading twice`).toBe(seen.length);
  return list;
};
const seed = (n) => {
  const planner = usePlannerStore();
  const { game } = current;
  const ff = game.config.formFields || {};
  const add = (id, type) => planner.addGoal({ id, type, materials: planner.calculateAllMaterials(id, type) });
  Object.values(game.getData('characters') || {}).filter((c) => c.rarity && c.element !== 'unknown').slice(0, n).forEach((c) => {
    planner.updateCharacterSettings(c.game_id, { ...(game.config.createCharacterInitialSettings?.() || {}), currentLevel: '1', targetLevel: ff.characterLevelItems?.at(-1)?.value || '1' });
    add(c.game_id, 'character');
  });
  Object.values(game.getData('weapons') || {}).filter((w) => w.rarity && w.weapon_type !== 'unknown').slice(0, n).forEach((w) => {
    planner.updateWeaponSettings(w.game_id, { currentLevel: '1', targetLevel: ff.weaponLevelItems?.at(-1)?.value || '1' });
    add(w.game_id, 'weapon');
  });
};

afterEach(() => { wrapper?.unmount(); wrapper = null; document.body.innerHTML = ''; });

describe.each(supportedGames.map((g) => g.id))('headings over the materials — %s', (gameId) => {
  beforeEach(async () => {
    localStorage.clear();
    globalThis.sessionStorage?.clear();
    setActivePinia(createPinia());
    resetPlannerHistory();
    current.game = getGame(gameId);
    const { initLocale, loadGameLocales, tUI } = useLocale();
    await initLocale(supportedGames.map((g) => g.id));
    await loadGameLocales(gameId);
    expect(tUI('category.common')).toMatch(/[가-힣]/); // Korean is really on
    usePlannerStore().currentGameId = gameId;
    useInventoryStore().currentGameId = gameId;
  });

  it.each([1, 3, 8])('Planner, %i of each: one category under each heading — all, short only, one goal', async (n) => {
    seed(n);
    // half of the materials owned, and all the coins: "short only" takes at least that card away
    const coins = Object.values(current.game.getData('materials').credit).map((x) => String(x.game_id));
    const needs = {};
    usePlannerStore().goals.forEach((g) => Object.entries(g.materials).forEach(([id, q]) => { needs[id] = (needs[id] || 0) + q; }));
    useInventoryStore().inventory = Object.fromEntries(Object.entries(needs).filter(([id], i) => coins.includes(id) || (/^\d+$/.test(id) && i % 2)).map(([id, q]) => [id, q]));
    await open(PlannerView);
    const all = checkHeadings('all').flatMap((h) => h.cards).length;
    await wrapper.find('.pl-head .check input').setValue(true);
    expect(checkHeadings('short only').flatMap((h) => h.cards).length).toBeLessThan(all);
    await wrapper.find('.pl-head .check input').setValue(false);
    await wrapper.find('.rail .goal').trigger('click');
    await nextTick();
    checkHeadings('one goal');
  });

  it('Planner search: what no goal needs stands under its own category too, and is found', async () => {
    seed(1);
    await open(PlannerView);
    const m = wrapper.vm.$.setupState.m;
    // a letter many names hold, so that several categories answer, needed and not
    const names = Object.values(m.db).flatMap((items) => Object.values(items)).map((x) => m.label(x.game_id));
    const count = {};
    names.forEach((n) => new Set(n.replace(/[^가-힣a-z]/gi, '')).forEach((c) => { count[c] = (count[c] || 0) + 1; }));
    const query = Object.entries(count).sort((x, y) => y[1] - x[1])[0][0];
    await wrapper.find('.pl-head input.search').setValue(query);
    await nextTick();
    checkHeadings(`search "${query}"`);
  });

  it('the estimate says "days · runs · stamina" as the cards do, and no stage for what no stage drops', async () => {
    seed(3);
    await open(PlannerView);
    await wrapper.find('.summary').trigger('click');
    const rows = wrapper.findAll('.est-row');
    expect(rows.length).toBeGreaterThan(0);
    rows.forEach((r) => {
      const runs = r.find('.er-runs');
      if (runs.exists() && current.game.config.stamina?.dailyLimit) {
        // three parts in this order; the dots between them are drawn by planner.css (.er-parts)
        expect(runs.element.closest('.er-parts'), r.text()).not.toBeNull();
        expect([...runs.element.closest('.er-parts').children].map((p) => p.textContent.trim()).join(' · ')).toMatch(/^(~[\d,]+일|[\d,]+주) · [\d,]+회 · 스태미나 [\d,]+$/);
      }
      if (r.find('.estimate-unobtainable').exists()) expect(r.find('.estimate-note').exists(), r.text()).toBe(false);
    });
  });

  it('the currency is called the same in its heading and on its card', async () => {
    await open(InventoryView);
    const m = wrapper.vm.$.setupState.m;
    const [coin] = Object.values(m.db.credit);
    expect(m.sectionName('credit', m.db.credit)).toBe(m.label(coin.game_id));
  });

  it('Inventory: one category under each heading, every category there', async () => {
    await open(InventoryView);
    expect(checkHeadings('inventory')).toHaveLength(Object.keys(current.game.getData('materials')).length);
    if (wrapper.find('.fold-all').exists()) {
      await wrapper.find('.fold-all').trigger('click');
      checkHeadings('all versions open');
    }
  });

  it('Inventory: only the currency and the EXP kinds share a row; every other category stands alone, in order', async () => {
    await open(InventoryView);
    const m = wrapper.vm.$.setupState.m;
    const money = (key) => key === 'credit' || m.isExp(key);
    const rows = wrapper.findAll('.mats .sec-row').map((r) => r.findAll('h3.sec').map((h) => h.attributes('data-sec')));
    // the room beside the EXP used to be filled with whatever came next (boss, gathering, special)
    rows.filter((r) => r.length > 1).forEach((r) => expect(r.filter((key) => !money(key)), r.join(' | ')).toEqual([]));
    expect(rows[0].length, rows[0].join(' | ')).toBeGreaterThan(1);
    const order = Object.keys(current.game.getData('materials')).filter((key) => !money(key));
    expect(rows.flat().filter((key) => !money(key))).toEqual(order);
    // a line of tiers fits in a group's columns; a group alone in its row doesn't break
    const perGroup = Number(wrapper.find('.mats').element.style.getPropertyValue('--n'));
    expect(perGroup).toBe(gameId === 'mongilstardive' ? 5 : 4);
    wrapper.findAll('.mats .sec-row:not(.strip) .cards').forEach((cards) => {
      const fams = cards.findAll('.fam');
      if (fams.length === 1) expect(fams[0].classes('wide'), fams[0].attributes('data-fam')).toBe(fams[0].findAll('.tile').length > perGroup);
    });
  });

  it('no name comes from another game', () => {
    const { tUI } = useLocale();
    const own = gameKo[`/src/games/${gameId}/locales/ko.json`]?.ui || {};
    Object.entries(gameKo).forEach(([path, texts]) => Object.keys(texts.ui || {}).forEach((key) => {
      if (key.startsWith('game.')) expect(tUI(key), key).toBe(texts.ui[key]); // the header names every game
      else expect(tUI(key), `${key} (${path})`).toBe(own[key] || baseKo.ui[key] || key);
    }));
  });

  it('a tier line without a translation is named after its materials, not by its English code', async () => {
    await open(InventoryView);
    const m = wrapper.vm.$.setupState.m;
    const translated = gameKo[`/src/games/${gameId}/locales/ko.json`]?.materials || {};
    Object.values(m.db).forEach((items) => {
      const subs = {};
      Object.values(items).forEach((x) => (subs[x.SubCategory] ||= []).push(x));
      Object.entries(subs).filter(([, l]) => l.length > 1 && new Set(l.map((x) => x.tier)).size === l.length && l.every((x) => translated[String(x.game_id)]))
        .forEach(([sub]) => expect(m.catName(sub), sub).toMatch(/[가-힣]/));
    });
  });
});
