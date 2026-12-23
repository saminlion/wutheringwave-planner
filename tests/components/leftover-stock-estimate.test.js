import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

/**
 * The run estimate counts the stock the plan leaves over, on real game data through the real
 * calculator and the planner page's model (what PlannerView provides to its panels).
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

vi.mock('@/composables/useLocale', async () => {
  const { ui } = (await import('@/locales/en.json')).default;
  return { useLocale: () => ({ tUI: (k) => ui[k] ?? k, tMaterial: (_i, n) => n, tCharacter: (_i, n) => n, tWeapon: (_i, n) => n, locale: { value: 'en' } }) };
});
vi.mock('@/store/game', () => ({
  useGameStore: () => ({
    get currentGameId() { return current.game.id; },
    get currentGameConfig() { return current.game.config; },
    get currentGame() { return current.game; },
    getData: (t) => current.game.getData(t),
  }),
}));

import { getGame } from '@/games';
import { createEstimator } from '@/services/plannerEstimates';
import { plannerFor, estOf, totalsOf } from '../helpers/plannerModel';

// The game with its stamina farming rates replaced, so run counts are easy to read.
const useGame = (id, farmingRates) => {
  const real = getGame(id);
  current.game = farmingRates
    ? { ...real, config: { ...real.config, stamina: { ...real.config.stamina, farmingRates } } }
    : real;
};

const tiersOf = () => current.game.config.materials?.tiers || current.game.getData('tiers');
const forgeryOf = () => Object.values(current.game.getData('materials').forgery);

// A forgery chain with `count` tiers: its game_ids, bottom tier first.
const forgeryChain = (count) => {
  const tiers = tiersOf();
  const byTier = {};
  forgeryOf().forEach((m) => { if (tiers[m.SubCategory]) (byTier[m.SubCategory] ||= []).push(m); });
  const chain = Object.values(byTier).find((list) => list.length === count);
  return chain.sort((a, b) => a.tier - b.tier).map((m) => String(m.game_id));
};
const subOf = (id) => forgeryOf().find((m) => String(m.game_id) === id).SubCategory;

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
});

describe('run estimate — spare stock left after the plan', () => {
  it('WW (pooled rate): 17 runs, not 27, and the day total follows', async () => {
    // 1 T2-equivalent per run, 40 stamina: runs = T2-equivalents still to farm.
    useGame('wutheringwave', { forgery: { drops: 1, stamina: 40 } });
    const [t2, , , t5] = forgeryChain(4);
    const sub = subOf(t2);
    const { m, panel } = await plannerFor(current.game, { needs: { [t2]: 10, [t5]: 1 }, owned: { [t2]: 20 } });

    // The planner side: T5 ×1 short, T2 ×10 left over
    expect(m.total.shortages[t5]).toBe(1);
    expect(m.total.shortages[t2]).toBeUndefined();
    expect(m.total.tierStock[t2]).toBe(10);

    expect(estOf(m, sub).run).toBe(17);
    expect(totalsOf(m).totalDays).toBe(3); // 17 × 40 / 240 → 3
    expect(panel.text()).toContain('17 runs');
    // the goal's own estimate in the rail is the same maths
    expect(m.goalState(m.goals[0].key).est.bySub[sub].run).toBe(17);

    // Without the spare stock it is the old count
    const byId = Object.fromEntries(forgeryOf().map((it) => [String(it.game_id), it]));
    const bare = createEstimator({
      config: current.game.config, materialsDb: current.game.getData('materials'), tiers: tiersOf(),
      dailyStamina: 240, fieldOf: (id, f) => byId[id]?.[f] ?? null,
    })(m.total.materials, { inventory: { [t2]: 20 } });
    expect(bare.bySub[sub].run).toBe(27);
    expect(bare.totals.totalDays).toBe(5);
  });

  it('Silver Palace (staged rate, T1-only stage): 17 / 6 → 3 runs, not 27 / 6 → 5', async () => {
    useGame('silverpalace', {
      forgery: { content: 'Method Mastery', stages: { 1: { drops: 2, stamina: 30, tiers: { 1: 6 } } } },
    });
    const [t1, , , t4] = forgeryChain(4);
    const { m } = await plannerFor(current.game, {
      needs: { [t1]: 10, [t4]: 1 }, owned: { [t1]: 20 }, dungeonLevels: { 'Method Mastery': 1 },
    });
    expect(m.total.shortages[t4]).toBe(1);
    expect(m.total.tierStock[t1]).toBe(10);
    expect(estOf(m, subOf(t1)).run).toBe(3);
  });

  it('Endfield (tier-separated): reads the same shortage as the cards — own T2 3, need T2 5 → 2', async () => {
    // Endfield has no tier synthesis (tiers {}), so the shortage is need − owned.
    useGame('endfield');
    const t2 = String(forgeryOf().find((m) => m.SubCategory === 'proto_skill' && m.tier === 2).game_id);
    const { m, panel } = await plannerFor(current.game, { needs: { [t2]: 5 }, owned: { [t2]: 3 } });
    expect(m.total.shortages[t2]).toBe(2);
    expect(m.total.tierStock).toEqual({});

    expect(estOf(m, 'proto_skill').tier2.need).toBe(2);
    expect(panel.find('.tier2-estimate').text()).toMatch(/^T2 \(2\)/);
  });
});
