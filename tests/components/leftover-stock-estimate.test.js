import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * The run estimate counts the stock the plan leaves over, on real game data through the real
 * calculator, fed to Final Material Needs the way PlannerView does.
 *
 * Own the bottom tier ×20, need the bottom tier ×10 + the top tier ×1: the planner reports
 * "top ×1 short, bottom ×10 left". Those 10 still go into the top-tier craft, so only
 * 27 − 10 = 17 bottom-tier-worth is left to farm. The estimate used to count all 27.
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
import { calculateMaterials } from '@/services/materialHelper/plannerCalc';
import { spareTierStock } from '@/services/farmingStages';
import FinalMaterialNeeds from '@/components/planner/FinalMaterialNeeds.vue';

// The game with its stamina farming rates replaced, so run counts are easy to read.
const useGame = (id, farmingRates) => {
  const real = getGame(id);
  current.game = farmingRates
    ? { ...real, config: { ...real.config, stamina: { ...real.config.stamina, farmingRates } } }
    : real;
};

const tiersOf = () => current.game.config.materials?.tiers || current.game.getData('tiers');

// A forgery chain with `count` tiers: its game_ids, bottom tier first.
const forgeryChain = (count) => {
  const tiers = tiersOf();
  const byTier = {};
  Object.values(current.game.getData('materials').forgery).forEach((m) => {
    if (tiers[m.SubCategory]) (byTier[m.SubCategory] ||= []).push(m);
  });
  const chain = Object.values(byTier).find((list) => list.length === count);
  return chain.sort((a, b) => a.tier - b.tier).map((m) => String(m.game_id));
};

// PlannerView's props for these needs: the calculator result per material + spare tier stock.
const plan = (owned, needs) => {
  const result = calculateMaterials({ ...owned }, tiersOf(), needs);
  const materials = {};
  Object.entries(needs).forEach(([id, need]) => {
    materials[id] = {
      need,
      shortage: result.final_needs[id] || 0,
      synthesize: result.synthesized_per_game_id[id] || 0,
      owned: result.final_inventory[id] || 0, // PlannerView reads it after the calculator ran
    };
  });
  return { result, materials, tierStock: spareTierStock(tiersOf(), result.final_inventory) };
};

const render = (props) => mount(FinalMaterialNeeds, { props, global: { stubs: { ItemDialog: true } } });

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe('run estimate — spare stock left after the plan', () => {
  it('WW (pooled rate): 17 runs, not 27, and the day total follows', async () => {
    // 1 T2-equivalent per run, 40 stamina: runs = T2-equivalents still to farm.
    useGame('wutheringwave', { forgery: { drops: 1, stamina: 40 } });
    const [t2, , , t5] = forgeryChain(4);
    const { result, materials, tierStock } = plan({ [t2]: 20 }, { [t2]: 10, [t5]: 1 });

    // The planner side: T5 ×1 short, T2 ×10 left over
    expect(result.final_needs[t5]).toBe(1);
    expect(result.final_needs[t2]).toBe(0);
    expect(tierStock[t2]).toBe(10);

    const wrapper = render({ materials, tierStock });
    await nextTick();
    expect(wrapper.text()).toContain('final.estimated_runs: 17');
    expect(wrapper.find('.total-days').text()).toBe('3 final.days'); // 17 × 40 / 240 → 3

    // Without the spare stock it is the old count
    const before = render({ materials });
    await nextTick();
    expect(before.text()).toContain('final.estimated_runs: 27');
    expect(before.find('.total-days').text()).toBe('5 final.days');
  });

  it('Silver Palace (staged rate, T1-only stage): 17 / 6 → 3 runs, not 27 / 6 → 5', async () => {
    useGame('silverpalace', {
      forgery: { content: 'Method Mastery', stages: { 1: { drops: 2, stamina: 30, tiers: { 1: 6 } } } },
    });
    useUserProfileStore().setDungeonLevel('Method Mastery', 1);
    const [t1, , , t4] = forgeryChain(4);
    const { result, materials, tierStock } = plan({ [t1]: 20 }, { [t1]: 10, [t4]: 1 });
    expect(result.final_needs[t4]).toBe(1);
    expect(tierStock[t1]).toBe(10);

    const wrapper = render({ materials, tierStock });
    await nextTick();
    expect(wrapper.text()).toContain('final.estimated_runs: 3');
  });

  it('Endfield (tier-separated): reads the same shortage as the cards — own T2 3, need T2 5 → 2', async () => {
    // Endfield has no tier synthesis (tiers {}), so the shortage is need − owned.
    useGame('endfield');
    const t2 = String(Object.values(getGame('endfield').getData('materials').forgery)
      .find((m) => m.SubCategory === 'proto_skill' && m.tier === 2).game_id);
    const { materials, tierStock } = plan({ [t2]: 3 }, { [t2]: 5 });
    materials[t2].shortage = 2; // PlannerView: non-tiered shortage = need − owned − synthesize
    expect(tierStock).toEqual({});

    const wrapper = render({ materials, tierStock });
    await nextTick();
    expect(wrapper.find('.tier2-estimate .tier-label').text()).toBe('final.tier2 (2)');
  });
});
