import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, RouterLinkStub, flushPromises } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * The pages as an English player reads them (every-screen.test.js is the Korean one): real data, the
 * real useLocale. Found by reading the captures on 2026-12-23: "LoginEvent" and "Weapon Banner Event"
 * under an event's name, "~1 days · 1 runs", a panel line called "Break Material" for the cards under
 * "Gathering Material", and an empty timeline that told the player to edit the Google Sheet.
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
  localStorage.setItem('gameplanner_locale', JSON.stringify('en')); // read once, when useLocale loads
  return { current: { game: null } };
});
vi.mock('@/store/game', () => ({
  useGameStore: () => ({
    get currentGameId() { return current.game.id; },
    get currentGameConfig() { return current.game.config; },
    get currentGame() { return current.game; },
    get formFields() { return current.game.config.formFields; },
    get filters() { return current.game.config.filters; },
    getData: (t) => current.game.getData(t),
    hydrate: () => {},
    getComponent: (name) => current.game.components?.[name] ?? null,
  }),
}));

import { getGame, supportedGames } from '@/games';
import { usePlannerStore } from '@/store/planner';
import { useInventoryStore } from '@/store/inventory';
import { resetPlannerHistory } from '@/composables/usePlannerHistory';
import { useLocale } from '@/composables/useLocale';
import TimelineView from '@/views/TimelineView.vue';
import PlannerView from '@/views/PlannerView.vue';
import CharacterView from '@/views/CharacterView.vue';
import WeaponView from '@/views/WeaponView.vue';

let wrapper;
const open = async (view) => {
  wrapper = mount(view, { attachTo: document.body, global: { stubs: { RouterLink: RouterLinkStub } } });
  await flushPromises();
  await nextTick();
};
/** "1 days", "~1 runs", "1 goals"… (a name such as "Stage 1 Boss" has no plural after the number) */
const oneOfMany = () => (document.body.textContent.match(/(?<![\d,.])1 (?:days|runs|goals|kinds|characters|weapons|materials|steps|substitutes|need another|field pickups)/g) || []);
const seed = (n, level) => {
  const planner = usePlannerStore();
  const { game } = current;
  const ff = game.config.formFields || {};
  const pick = (items) => items[Math.min(level, items.length - 1)].value;
  Object.values(game.getData('characters') || {}).filter((c) => c.rarity && c.element !== 'unknown').slice(0, n).forEach((c) => {
    planner.updateCharacterSettings(c.game_id, { ...(game.config.createCharacterInitialSettings?.() || {}), currentLevel: '1', targetLevel: pick(ff.characterLevelItems) });
    planner.addGoal({ id: c.game_id, type: 'character', materials: planner.calculateAllMaterials(c.game_id, 'character') });
  });
};

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00+09:00') }); });
afterEach(() => { wrapper?.unmount(); wrapper = null; document.body.innerHTML = ''; vi.useRealTimers(); });

describe.each(supportedGames.map((g) => g.id))('every page in English — %s', (gameId) => {
  beforeEach(async () => {
    localStorage.clear();
    globalThis.sessionStorage?.clear();
    setActivePinia(createPinia());
    resetPlannerHistory();
    current.game = getGame(gameId);
    const { initLocale, loadGameLocales, tUI } = useLocale();
    await initLocale(supportedGames.map((g) => g.id));
    await loadGameLocales(gameId);
    expect(tUI('timeline.ongoing')).toBe('Ongoing'); // English is really on
    usePlannerStore().currentGameId = gameId;
    useInventoryStore().currentGameId = gameId;
  });

  it('Timeline: no code word for a description; an empty one speaks to the player', async () => {
    localStorage.setItem('gameplanner_timeline_prefs', JSON.stringify({ view: 'list', showEnded: true, showCompleted: true }));
    await open(TimelineView);
    if (!(current.game.getData('events') || []).length) {
      expect(document.body.textContent).toContain('No event');
      expect(document.body.textContent).not.toMatch(/sheet|sync/i);
      return;
    }
    const all = wrapper.find('.group-toggle');
    if (all.exists() && all.attributes('aria-expanded') === 'false') await all.trigger('click');
    const said = wrapper.findAll('.event-card .card-desc').map((d) => d.text());
    expect(said.length).toBeGreaterThan(0);
    said.forEach((d) => { expect(d).not.toMatch(/[a-z](Event|Banner)\b/); expect(d).not.toMatch(/Banner Event$/); });
  });

  it.each([[1, 1], [1, 3], [2, 2], [3, 99]])('Planner, %i goals (level step %i): one is "1 day", "1 run", "1 kind"', async (n, level) => {
    seed(n, level);
    await open(PlannerView);
    await wrapper.find('.summary').trigger('click');
    expect(wrapper.findAll('.rail .goal').length).toBe(n);
    expect(oneOfMany()).toEqual([]);
    // a number typed: the editor's foot and the bar count it
    await wrapper.find('.mats .tile').trigger('click');
    await nextTick();
    await wrapper.find('.pl-editor input').setValue('5');
    expect(oneOfMany()).toEqual([]);
  });

  it('Character / Weapon with one found: "1 character", "1 weapon"', async () => {
    for (const [view, kind] of [[CharacterView, 'characters'], [WeaponView, 'weapons']]) {
      const [first] = Object.values(current.game.getData(kind));
      await open(view);
      await wrapper.find('input.ui-search').setValue(first.display_name);
      expect(oneOfMany()).toEqual([]);
      wrapper.unmount();
    }
  });

  it('the estimate calls a category’s only kind of material what its heading calls it', async () => {
    seed(3, 99);
    await open(PlannerView);
    await wrapper.find('.summary').trigger('click');
    const { m } = wrapper.vm.$.setupState;
    const heads = Object.fromEntries(wrapper.findAll('.mats h3.sec').map((h) => [h.find('span').text(), true]));
    const names = wrapper.findAll('.est-row .er-name').map((x) => x.text());
    expect(names.length).toBeGreaterThan(0);
    Object.entries(m.total.est.bySub).forEach(([sub, e], i) => {
      const items = Object.values(m.db[e.category]);
      if (!items.every((x) => x.SubCategory === sub)) return;
      expect(heads[names[i]], `"${names[i]}" (${e.category}) is no heading: ${Object.keys(heads).join(', ')}`).toBe(true);
    });
  });
});
