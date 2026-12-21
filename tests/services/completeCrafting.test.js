import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useGameStore } from '@/store/game';
import { useInventoryStore } from '@/store/inventory';
import { getEnabledGames, getGame } from '@/games';
import { calculateMaterials, planMaterials } from '@/services/materialHelper/plannerCalc';
import { deltaOperations, stockAfter } from '@/services/materialHelper/craftPlan';
import { seededRandom } from '../helpers/synthesisInvariants';

vi.hoisted(() => {
  class MemoryStorage {
    map = new Map();
    get length() { return this.map.size; }
    key(i) { return [...this.map.keys()][i] ?? null; }
    getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
    setItem(k, v) { this.map.set(k, String(v)); }
    removeItem(k) { this.map.delete(k); }
    clear() { this.map.clear(); }
  }
  globalThis.localStorage = new MemoryStorage(); // the inventory store saves on every change
});

/**
 * Goal / tab Complete on every game's real tiers.js, the way PlannerView does it: the plan
 * (planMaterials), its delta through the real inventory store's batchUpdateMaterials, then the
 * needs through batchRemoveMaterials.
 *
 * Complete used to craft from every lower tier on its own: need T3 ×1 with T2 ×9 owned left
 * T3 ×2 (all nine T2 spent); need T2 ×9 + T3 ×1 with T2 ×9 passed and spent the T2 twice.
 */

const nonZero = (map) => Object.fromEntries(Object.entries(map || {}).filter(([, v]) => v > 0));

// Chains bottom first, with each tier's worth in bottom-tier units (count of the tier below).
const chainsOf = (game) => {
  const ratio = game.config?.materials?.synthesis?.ratio ?? 3;
  return Object.entries(game.getData('tiers') || {})
    .map(([sub, chain]) => {
      const keys = Object.keys(chain).map(Number).filter((t) => !Number.isNaN(t)).sort((a, b) => a - b);
      const consecutive = keys.every((t, i) => i === 0 || t === keys[i - 1] + 1);
      const noExtra = keys.every((t) => !chain[t].synthesizable?.extra);
      if (keys.length < 2 || !consecutive || !noExtra) return null;
      let worth = 1;
      const tiers = keys.map((t, i) => {
        if (i > 0) worth *= chain[keys[i - 1]].synthesizable?.count ?? ratio;
        return { id: String(chain[t].game_id), worth };
      });
      return { sub, tiers };
    })
    .filter(Boolean);
};

const games = getEnabledGames()
  .map(({ id }) => [id, getGame(id)])
  .filter(([, game]) => chainsOf(game).length > 0);

// What Complete does to the inventory
const complete = (owned, needs, plan) => {
  const store = useInventoryStore();
  store.inventory = { ...owned };
  store.batchUpdateMaterials(deltaOperations(plan.delta));
  store.batchRemoveMaterials(Object.entries(needs).map(([materialId, quantity]) => ({ materialId, quantity })));
  return { ...store.inventory };
};

describe.each(games)('%s: Complete crafts what the cards plan', (gameId, game) => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useGameStore().switchGame(gameId);
  });

  const decomposes = game.config?.materials?.synthesis?.supportsDecomposition ?? true;

  it('random plans on the real chains', () => {
    const rand = seededRandom(gameId.length * 104729);
    let completed = 0;
    for (const { sub, tiers } of chainsOf(game)) {
      for (let n = 0; n < 150; n += 1) {
        const owned = {};
        const needs = {};
        tiers.forEach(({ id }, i) => {
          const have = rand(i === 0 ? 60 : 8);
          const need = rand(i === 0 ? 20 : 4);
          if (have) owned[id] = have;
          if (need) needs[id] = need;
        });
        const label = JSON.stringify({ sub, owned, needs });
        const plan = planMaterials(owned, needs, game.getData('tiers'));
        const engine = calculateMaterials({ ...owned }, game.getData('tiers'), { ...needs });

        // Complete passes exactly when the cards show nothing missing
        expect(plan.shortages, label).toEqual(nonZero(engine.final_needs));
        if (!decomposes) expect(plan.steps.filter((s) => s.type === 'decomposition'), label).toEqual([]);

        // Every removal has the stock it takes
        Object.entries(plan.delta).forEach(([id, qty]) => {
          expect((owned[id] || 0) + qty, `${label} ${id}`).toBeGreaterThanOrEqual(0);
        });

        if (Object.keys(plan.shortages).length > 0) continue;
        completed += 1;
        const after = complete(owned, needs, plan);
        expect(after, label).toEqual(stockAfter(owned, needs, plan));

        // Crafting moves worth between tiers, it never makes or loses any
        const worth = (map) => tiers.reduce((sum, { id, worth: w }) => sum + (Number(map[id]) || 0) * w, 0);
        expect(worth(after), label).toBe(worth(owned) - worth(needs));

        // Nothing crafted sits spare
        tiers.forEach(({ id }, i) => {
          if (i > 0 && (after[id] || 0) > 0) expect(plan.synthesized[id] || 0, `${label} idle ${id}`).toBe(0);
        });

        // Without decomposition this is exactly the stock the engine leaves
        if (!decomposes) {
          const ids = new Set(tiers.map((t) => t.id));
          const engineLeft = nonZero(Object.fromEntries(Object.entries(engine.final_inventory).filter(([id]) => ids.has(String(id)))));
          expect(nonZero(after), label).toEqual(engineLeft);
        }
      }
    }
    expect(completed).toBeGreaterThan(0);
  });

  it('crafts one tier up only what is missing (need T(n) ×1, own T(n−1) ×9)', () => {
    const { tiers } = chainsOf(game)[0];
    const [lower, upper] = tiers;
    const r = upper.worth / lower.worth;
    const owned = { [lower.id]: 3 * r };
    const needs = { [upper.id]: 1 };
    const plan = planMaterials(owned, needs, game.getData('tiers'));
    expect(plan.steps).toEqual([{ type: 'synthesis', fromId: lower.id, toId: upper.id, fromQty: r, toQty: 1 }]);
    expect(complete(owned, needs, plan)).toEqual({ [lower.id]: 2 * r });
  });

  it('does not spend a tier twice (need T(n−1) ×3r + T(n) ×1, own T(n−1) ×3r)', () => {
    const { tiers } = chainsOf(game)[0];
    const [lower, upper] = tiers;
    const r = upper.worth / lower.worth;
    const plan = planMaterials({ [lower.id]: 3 * r }, { [lower.id]: 3 * r, [upper.id]: 1 }, game.getData('tiers'));
    expect(Object.keys(plan.shortages).length).toBeGreaterThan(0);
  });

  it.skipIf(!decomposes)('breaks down only what a lower-tier shortage takes', () => {
    const { tiers } = chainsOf(game).find((c) => c.tiers.length >= 3) || chainsOf(game)[0];
    const bottom = tiers[0];
    const top = tiers[tiers.length - 1];
    const owned = { [top.id]: 2 };
    const needs = { [bottom.id]: 1 };
    const plan = planMaterials(owned, needs, game.getData('tiers'));
    expect(plan.shortages).toEqual({});
    const after = complete(owned, needs, plan);
    expect(after[top.id]).toBe(1); // the second top-tier unit is not touched
    expect(plan.steps.every((s) => s.type === 'decomposition' && s.fromQty === 1)).toBe(true);
  });
});
