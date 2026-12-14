import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * Final Material Needs with a staged FarmingRates, on the real Silver Palace materials:
 * the estimate uses the stage picked in Settings, a stage without upper tiers covers them by
 * synthesis alone, and a stage that can't reach a needed tier says so instead of a run count.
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

vi.mock('@/composables/useLocale', () => ({
  useLocale: () => ({ tUI: (k) => k, tMaterial: (_i, n) => n, locale: { value: 'en' } }),
}));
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
import FinalMaterialNeeds from '@/components/planner/FinalMaterialNeeds.vue';

const real = getGame('silverpalace');
const heroT3 = Object.values(real.getData('materials').forgery)
  .find((m) => m.SubCategory === 'hero' && m.tier === 3);

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  current.game = {
    ...real,
    config: {
      ...real.config,
      stamina: { ...real.config.stamina, farmingRates: {
        forgery: {
          content: 'Method Mastery',
          stages: {
            1: { drops: 2, stamina: 30, tiers: { 1: 6 } },          // T1 only
            6: { drops: 27, stamina: 30, tiers: { 3: 3, 4: 2 } },   // no T1/T2
          },
        },
      } },
    },
  };
});

const heroT1 = Object.values(real.getData('materials').forgery)
  .find((m) => m.SubCategory === 'hero' && m.tier === 1);

const render = (materials = { [heroT3.game_id]: { need: 2, owned: 0, synthesize: 0, shortage: 2 } }) => mount(FinalMaterialNeeds, {
  props: { materials },
  global: { stubs: { ItemDialog: true } },
});

describe('FinalMaterialNeeds — farming stage estimate', () => {
  it('stage 1 (T1 only): 2 × T3 = 18 × T1 by synthesis → 3 runs', async () => {
    useUserProfileStore().setDungeonLevel('Method Mastery', 1);
    const wrapper = render();
    await nextTick();
    expect(wrapper.text()).toContain('final.estimated_runs: 3');
    expect(wrapper.find('.estimate-note').text()).toBe('final.stage_synthesis_only');
  });

  it('stage 6 drops T3 directly: 2 × T3 / 3 per run → 1 run', async () => {
    useUserProfileStore().setDungeonLevel('Method Mastery', 6);
    const wrapper = render();
    await nextTick();
    expect(wrapper.text()).toContain('final.estimated_runs: 1');
    expect(wrapper.find('.estimate-note').text()).toBe('final.stage_used');
  });

  it('changing the stage in Settings updates the open planner', async () => {
    const profile = useUserProfileStore();
    profile.setDungeonLevel('Method Mastery', 6);
    const wrapper = render();
    await nextTick();
    expect(wrapper.text()).toContain('final.estimated_runs: 1');
    profile.setDungeonLevel('Method Mastery', 1);
    await nextTick();
    await nextTick();
    expect(wrapper.text()).toContain('final.estimated_runs: 3');
  });

  it('stage 6 can\'t reach a T1 need: no run count, the note says to change the stage', async () => {
    useUserProfileStore().setDungeonLevel('Method Mastery', 6);
    const wrapper = render({ [heroT1.game_id]: { need: 5, owned: 0, synthesize: 0, shortage: 5 } });
    await nextTick();
    expect(wrapper.text()).not.toContain('final.estimated_runs');
    expect(wrapper.find('.estimate-note').text()).toBe('final.stage_blocked');
  });
});
