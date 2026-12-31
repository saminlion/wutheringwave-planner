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
  it('places the shared checklist directly under the header only for games with Task sheets', async () => {
    current.game = getGame(gameId);
    usePlannerStore().currentGameId = gameId;
    useInventoryStore().currentGameId = gameId;
    wrapper = mount(PlannerView, { global: { stubs: { RouterLink: RouterLinkStub } } });
    await flushPromises();
    const enabled = ['wutheringwave', 'endfield', 'nte', 'silverpalace'].includes(gameId);
    expect(wrapper.findAll('.tasks')).toHaveLength(enabled ? 1 : 0);
    if (!enabled) return;

    const bar = wrapper.get('.pl-head + .tasks');
    const tasks = current.game.getData('tasks');
    expect(bar.findAll('label > span').map(el => el.text())).toEqual(tasks.map(t => t.name));
    expect(bar.findAll('input[type="checkbox"]')).toHaveLength(tasks.length);
    await bar.get('input').setValue(true);
    expect(JSON.parse(localStorage.getItem('gameplanner_tasks_' + gameId))).toHaveProperty(tasks[0].id);
  });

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
    if (gameId === 'nte') {
      const materials = game.getData('materials');
      expect(new Set(Object.values(materials.forgery).map(item => item.tier))).toEqual(new Set([1, 2, 3]));
      for (const category of Object.values(materials)) {
        for (const item of Object.values(category)) {
          expect(item.rarity, item.label).toBe(item.tier + 1);
          const art = wrapper.find(`[data-tile="${item.game_id}"] .art`);
          if (art.exists()) expect(art.classes()).toContain('r' + item.rarity);
        }
      }
      for (const category of ['player_exp', 'weapon_exp']) {
        const items = Object.values(game.getData('materials')[category]).sort((a, b) => a.value - b.value);
        expect(items.map(item => item.tier)).toEqual([1, 2, 3]);
        items.forEach((item, i) => {
          expect(wrapper.get(`[data-tile="${item.game_id}"] .art`).classes()).toContain('r' + (i + 2));
        });
      }
    }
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

  // a goal's covered materials had an empty grey band — the look of "not needed" — while the card's
  // head said "Enough for this goal"
  it('with one goal selected, a tile says ✓ enough, ⇈N from crafting, -N short or nothing (not needed)', async () => {
    const game = getGame(gameId);
    current.game = game;
    const planner = usePlannerStore();
    const inventory = useInventoryStore();
    planner.currentGameId = gameId;
    inventory.currentGameId = gameId;
    const ff = game.config.formFields || {};
    const c = Object.values(game.getData('characters') || {}).find((x) => x.rarity);
    planner.updateCharacterSettings(c.game_id, { ...(game.config.createCharacterInitialSettings?.() || {}), currentLevel: '1', targetLevel: ff.characterLevelItems?.at(-1)?.value || '1' });
    const materials = planner.calculateAllMaterials(c.game_id, 'character');
    planner.addGoal({ id: c.game_id, type: 'character', materials });
    wrapper = mount(PlannerView, { attachTo: document.body, global: { stubs: { RouterLink: RouterLinkStub } } });
    await flushPromises();
    const m = wrapper.vm.$.setupState.m;
    // everything the goal needs is owned in full, but for one line the game can craft (only its
    // lowest tier, plenty of it) and one material outside that line (none)
    const chain = Object.values(game.getData('tiers') || {})
      .map((tiers) => Object.keys(tiers).sort((a, b) => a - b).map((t) => String(tiers[t].game_id)))
      .find((ids) => ids.length > 1 && ids.slice(1).some((id) => materials[id])) || [];
    const plain = Object.keys(materials).filter((id) => m.byId[id] && !m.isExp(id));
    plain.forEach((id) => { inventory.inventory[id] = materials[id]; });
    chain.forEach((id, i) => { inventory.inventory[id] = i === 0 ? 1e6 : 0; });
    inventory.inventory[plain.filter((id) => !chain.includes(id)).at(-1)] = 0;
    await flushPromises();
    await wrapper.find('.rail .goal').trigger('click');
    await flushPromises();
    await nextTick();
    expect(wrapper.find('.focus-bar').exists()).toBe(true);

    const { shortages } = Object.values(m.perGoal)[0];
    const seen = { ok: 0, bad: 0, craft: 0 };
    wrapper.findAll('.tile[data-tile]').filter((t) => t.find('.band').exists()).forEach((t) => {
      const id = t.attributes('data-tile');
      const band = t.find('.band');
      // enough = the stock itself pays the goal; paid any other way = crafted, never a bare ✓
      const own = inventory.inventory[id] || 0;
      const kind = !materials[id] ? 'none' : shortages[id] > 0 ? 'bad' : own >= materials[id] ? 'ok' : 'craft';
      expect(band.classes(), id).toContain(kind);
      expect(band.find('svg').exists(), `${id} icon`).toBe(kind === 'ok' || kind === 'craft');
      expect(band.text(), id).toMatch({ none: /^$/, ok: /^$/, bad: /^-\d/, craft: /^\d/ }[kind]);
      if (kind !== 'none') seen[kind] += 1;
    });
    expect(seen.ok).toBeGreaterThan(0);
    expect(seen.bad).toBeGreaterThan(0);
    if (chain.length) expect(seen.craft).toBeGreaterThan(0);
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
