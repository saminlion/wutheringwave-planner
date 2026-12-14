import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * The farming stage / dungeon level is picked in Settings (not on the planner page). Endfield
 * keeps its single dungeon level; a game whose FarmingRates tab has a `stage` column gets one
 * selector per content. Rendered with the real game data.
 */
// Node 25's own global localStorage shadows happy-dom's and does not work without a file.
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

vi.mock('@/composables/useLocale', () => ({ useLocale: () => ({ tUI: (k) => k }) }));
vi.mock('@/store/game', () => ({
  useGameStore: () => ({
    get currentGameId() { return current.game.id; },
    get currentGameConfig() { return current.game.config; },
    get currentGame() { return current.game; },
    getData: (t) => current.game.getData(t),
  }),
}));

import { getGame } from '@/games';
import { useUserProfileStore } from '@/store/userProfile';
import FarmingStageSetting from '@/components/settings/FarmingStageSetting.vue';
import { stagedContents } from '@/services/farmingStages';

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe('FarmingStageSetting', () => {
  it('Endfield: one dungeon level, stored where the planner reads it', async () => {
    current.game = getGame('endfield');
    const wrapper = mount(FarmingStageSetting);
    const selects = wrapper.findAll('select');
    expect(selects).toHaveLength(1);
    expect(selects[0].findAll('option').map((o) => o.text())).toEqual(['Lv.1', 'Lv.2', 'Lv.3', 'Lv.4', 'Lv.5']);
    expect(selects[0].element.value).toBe('5');

    await selects[0].setValue('3');
    await nextTick();
    expect(useUserProfileStore().dungeonLevels.forgery_skill).toBe(3);
  });

  it('Silver Palace with the real synced data: one selector per staged content, its stages as options', () => {
    current.game = getGame('silverpalace');
    const contents = stagedContents(current.game.config.stamina.farmingRates);
    const selects = mount(FarmingStageSetting).findAll('select');
    expect(selects).toHaveLength(contents.length);
    selects.forEach((select, i) => {
      expect(select.findAll('option').map((o) => Number(o.element.value))).toEqual(contents[i].stages);
    });
  });

  it('a staged FarmingRates gives one selector per content, defaulting to the highest stage', async () => {
    const real = getGame('silverpalace');
    current.game = {
      ...real,
      config: {
        ...real.config,
        stamina: { ...real.config.stamina, farmingRates: {
          credit: { drops: 9000, stamina: 30 },
          forgery: { content: 'Method Mastery', stages: { 1: { drops: 2, stamina: 30 }, 6: { drops: 9, stamina: 30 } } },
          ascension: { content: 'Potential Exploration', stages: { 2: { drops: 3, stamina: 30 }, 4: { drops: 5, stamina: 30 } } },
        } },
      },
    };
    const wrapper = mount(FarmingStageSetting);
    const labels = wrapper.findAll('label').map((l) => l.text());
    expect(labels).toEqual(['Method Mastery', 'Potential Exploration']);
    const selects = wrapper.findAll('select');
    expect(selects.map((s) => s.element.value)).toEqual(['6', '4']);

    await selects[1].setValue('2');
    await nextTick();
    expect(useUserProfileStore().dungeonLevels['Potential Exploration']).toBe(2);
  });
});
