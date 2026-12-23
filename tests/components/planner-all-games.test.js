import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, RouterLinkStub, flushPromises } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * The Planner page renders for every registered game on its real data: characters and weapons
 * at their highest level as goals, the page shows each needed material once as a tile (or its
 * EXP category as one card), every goal in the rail, and an estimate line or a "no route" for
 * what is still short.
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
  return { current: { game: null } };
});

vi.mock('@/composables/useLocale', async () => {
  const { ui } = (await import('@/locales/en.json')).default;
  return { useLocale: () => ({ tUI: (k) => ui[k] ?? k, tMaterial: (_i, n) => n, tCharacter: (_i, n) => n, tWeapon: (_i, n) => n, locale: { value: 'en' } }) };
});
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

let wrapper;
beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  resetPlannerHistory();
});
afterEach(() => { wrapper?.unmount(); wrapper = null; document.body.innerHTML = ''; });

describe.each(supportedGames.map((g) => g.id))('Planner page — %s', (gameId) => {
  it('renders the real data: every goal, every needed material once', async () => {
    const game = getGame(gameId);
    current.game = game;
    const planner = usePlannerStore();
    planner.currentGameId = gameId;
    useInventoryStore().currentGameId = gameId;
    const ff = game.config.formFields || {};
    const chars = Object.values(game.getData('characters') || {}).filter((c) => c.rarity).slice(0, 3);
    const weaps = Object.values(game.getData('weapons') || {}).filter((w) => w.rarity).slice(0, 2);
    chars.forEach((c) => {
      const s = { ...(game.config.createCharacterInitialSettings?.() || {}), currentLevel: '1', targetLevel: ff.characterLevelItems?.at(-1)?.value || '1' };
      planner.updateCharacterSettings(c.game_id, s);
      planner.addGoal({ id: c.game_id, type: 'character', materials: planner.calculateAllMaterials(c.game_id, 'character') });
    });
    weaps.forEach((w) => {
      planner.updateWeaponSettings(w.game_id, { currentLevel: '1', targetLevel: ff.weaponLevelItems?.at(-1)?.value || '1' });
      planner.addGoal({ id: w.game_id, type: 'weapon', materials: planner.calculateAllMaterials(w.game_id, 'weapon') });
    });

    wrapper = mount(PlannerView, { attachTo: document.body, global: { stubs: { RouterLink: RouterLinkStub } } });
    await flushPromises();
    await nextTick();
    const m = wrapper.vm.$.setupState.m;

    expect(wrapper.findAll('.rail .goal').length).toBe(chars.length + weaps.length);
    const needs = m.totalNeeds;
    expect(Object.keys(needs).length).toBeGreaterThan(0);
    const tiles = wrapper.findAll('.tile[data-tile]').map((t) => t.attributes('data-tile'));
    expect(new Set(tiles).size).toBe(tiles.length);
    Object.keys(needs).forEach((id) => {
      if (m.isExp(id)) expect(wrapper.find(`[data-fam="${id}"]`).exists()).toBe(true);
      else if (m.byId[id]) expect(tiles).toContain(id);
    });
    // nothing owned: the summary says what it takes, the breakdown has a line per farmed subcategory
    expect(wrapper.find('.summary .eta').exists()).toBe(true);
    expect(wrapper.findAll('.est-row').length).toBe(Object.keys(m.total.est.bySub).length);
  });

  // Endfield's player_exp_early / _late share the SubCategory `player_exp`: both used to be named
  // after it in the heading ("Combat Record · Combat Record") and fell back to "Player Exp Early"
  // on their cards
  it('names every category apart, the same on its heading and its card', () => {
    const game = getGame(gameId);
    current.game = game;
    usePlannerStore().currentGameId = gameId;
    wrapper = mount(PlannerView, { attachTo: document.body, global: { stubs: { RouterLink: RouterLinkStub } } });
    const m = wrapper.vm.$.setupState.m;
    const names = Object.keys(game.getData('materials') || {}).map((cat) => m.catName(cat));
    expect(new Set(names).size).toBe(names.length);
    Object.keys(m.expCats).forEach((cat) => expect(m.catName(cat)).toBe(m.sectionName(cat, m.db[cat])));
  });
});

describe('Endfield EXP names', () => {
  it('names the two Combat Record dungeons after their items', () => {
    current.game = getGame('endfield');
    usePlannerStore().currentGameId = 'endfield';
    wrapper = mount(PlannerView, { attachTo: document.body, global: { stubs: { RouterLink: RouterLinkStub } } });
    const m = wrapper.vm.$.setupState.m;
    expect(m.catName('player_exp_early')).toBe('Combat Record');
    expect(m.catName('player_exp_late')).toBe('Cognitive Carrier');
  });
});
