import { describe, it, expect } from 'vitest';
import { planCrafting, deltaOperations, stockAfter } from '@/services/materialHelper/craftPlan';
import { MaterialCalculator } from '@/core/engine/calculator';
import { seededRandom } from '../helpers/synthesisInvariants';

/**
 * planCrafting: what goal / tab Complete actually crafts and breaks down, and what the Crafting
 * Plan and the cards' badges show. On a 4-tier 3:1 chain (T1 401 … T4 404).
 */
const tieredMaterials = {
  chain: {
    1: { game_id: 401, synthesizable: { to: 2, count: 3 } },
    2: { game_id: 402, synthesizable: { to: 3, count: 3 } },
    3: { game_id: 403, synthesizable: { to: 4, count: 3 } },
    4: { game_id: 404 },
  },
};
const database = {
  common: Object.fromEntries([401, 402, 403, 404].map((id) => [id, { game_id: id, SubCategory: 'chain' }])),
};
const ids = [401, 402, 403, 404];
const nonZero = (map) => Object.fromEntries(Object.entries(map).filter(([, v]) => v));
const plan = (decomposes, owned, needs) =>
  planCrafting(owned, needs, tieredMaterials, { database, synthesis: { ratio: 3, supportsDecomposition: decomposes } });
const engine = (decomposes, owned, needs) => new MaterialCalculator({
  logger: { debug() {}, warn() {} },
  materials: { database, synthesis: { ratio: 3, supportsDecomposition: decomposes } },
}).calculate({ ...owned }, tieredMaterials, { ...needs });

describe('planCrafting — synthesis (no decomposition)', () => {
  it('crafts exactly the missing unit: need T3 ×1, own T2 ×9 → 3 T2 → 1 T3', () => {
    const p = plan(false, { 402: 9 }, { 403: 1 });
    expect(p.steps).toEqual([{ type: 'synthesis', fromId: '402', toId: '403', fromQty: 3, toQty: 1 }]);
    expect(nonZero(p.delta)).toEqual({ 402: -3, 403: 1 });
    expect(p.shortages).toEqual({});
  });

  it('two tiers up: need T4 ×1, own T2 ×9 → 3 T3 → 1 T4, nothing left', () => {
    const p = plan(false, { 402: 9 }, { 404: 1 });
    expect(p.steps).toEqual([
      { type: 'synthesis', fromId: '402', toId: '403', fromQty: 9, toQty: 3 },
      { type: 'synthesis', fromId: '403', toId: '404', fromQty: 3, toQty: 1 },
    ]);
    expect(nonZero(p.delta)).toEqual({ 402: -9, 404: 1 });
  });

  it('a tier\'s own need is not spent twice: need T2 ×9 + T3 ×1, own T2 ×9 → T2 3 short', () => {
    const p = plan(false, { 402: 9 }, { 402: 9, 403: 1 });
    expect(p.shortages).toEqual({ 402: 3 });
  });

  it('counts net crafts, not the ones backward took back', () => {
    // forward crafts 10 T2, 4 T3, 1 T4; backward undoes 3 T2 and 1 T3
    const p = plan(false, { 401: 30, 402: 4, 403: 1 }, { 404: 2, 403: 1, 402: 2, 401: 5 });
    expect(p.steps.map((s) => [s.toId, s.toQty])).toEqual([['402', 7], ['403', 3], ['404', 1]]);
    expect(p.synthesized).toEqual({ 402: 7, 403: 3, 404: 1 });
    expect(p.shortages).toEqual({ 404: 1 });
  });

  it('never breaks anything down', () => {
    const p = plan(false, { 404: 1 }, { 401: 9 });
    expect(p.steps).toEqual([]);
    expect(p.shortages).toEqual({ 401: 9 });
  });

  it('a non-tiered need is just owned against needed', () => {
    const p = plan(false, { 999: 4 }, { 999: 10 });
    expect(p.shortages).toEqual({ 999: 6 });
  });
});

describe('planCrafting — with decomposition', () => {
  it('breaks down only what the shortage takes: own T4 ×1, need T1 ×9', () => {
    const p = plan(true, { 404: 1 }, { 401: 9 });
    expect(p.steps).toEqual([
      { type: 'decomposition', fromId: '404', toId: '403', fromQty: 1, toQty: 3 },
      { type: 'decomposition', fromId: '403', toId: '402', fromQty: 1, toQty: 3 },
      { type: 'decomposition', fromId: '402', toId: '401', fromQty: 3, toQty: 9 },
    ]);
    expect(nonZero(p.delta)).toEqual({ 404: -1, 403: 2, 401: 9 }); // 2 T3 stay T3
    expect(p.shortages).toEqual({});
  });

  it('breaks nothing down when it is not needed', () => {
    expect(plan(true, { 404: 2, 401: 9 }, { 401: 9 }).steps).toEqual([]);
  });

  it('takes a crafted unit back when a breakdown covers its tier anyway', () => {
    // own T1 ×6 + T3 ×1, need T2 ×3: one T3 → three T2; the six T1 are kept
    const p = plan(true, { 401: 6, 403: 1 }, { 402: 3 });
    expect(p.steps).toEqual([{ type: 'decomposition', fromId: '403', toId: '402', fromQty: 1, toQty: 3 }]);
    expect(nonZero(p.delta)).toEqual({ 403: -1, 402: 3 });
  });
});

describe('planCrafting — random plans', () => {
  const randomPlan = (rand) => {
    const owned = {};
    const needs = {};
    ids.forEach((id, i) => {
      const have = rand(i === 0 ? 40 : 6);
      const need = rand(i === 0 ? 20 : 3);
      if (have) owned[id] = have;
      if (need) needs[id] = need;
    });
    return { owned, needs };
  };

  for (const decomposes of [false, true]) {
    it(`decomposition ${decomposes ? 'on' : 'off'}: same shortages as the engine, a plan that can be carried out`, () => {
      const rand = seededRandom(decomposes ? 11 : 12);
      for (let n = 0; n < 1500; n += 1) {
        const { owned, needs } = randomPlan(rand);
        const label = JSON.stringify({ owned, needs });
        const p = plan(decomposes, owned, needs);

        // Complete passes exactly when the cards (the engine) show nothing missing
        expect(p.shortages, label).toEqual(nonZero(engine(decomposes, owned, needs).final_needs));

        ids.forEach((id, i) => {
          const paid = (needs[id] || 0) - (p.shortages[id] || 0);
          const left = (owned[id] || 0) + (p.delta[id] || 0) - paid;
          expect(left, `${label} stock of ${id}`).toBeGreaterThanOrEqual(0);
          // nothing crafted sits spare
          if (i > 0 && left > 0) expect(p.synthesized[id] || 0, `${label} idle craft ${id}`).toBe(0);
        });
        if (!decomposes) expect(p.steps.some((s) => s.type === 'decomposition'), label).toBe(false);
        // breaking down only happens where synthesis alone leaves something short
        if (Object.keys(plan(false, owned, needs).shortages).length === 0) {
          expect(p.steps.some((s) => s.type === 'decomposition'), label).toBe(false);
        }
      }
    });
  }
});

describe('stockAfter — goals in priority order', () => {
  it('the next goal gets what this one leaves, needs paid once', () => {
    // own T2 ×6; goal 1 and goal 2 each need T2 ×3 → both are met
    const needs = { 402: 3 };
    const first = plan(false, { 402: 6 }, needs);
    const left = stockAfter({ 402: 6 }, needs, first);
    expect(left).toEqual({ 402: 3 });
    expect(plan(false, left, needs).shortages).toEqual({});
    // The engine's final_inventory has the needs paid already: taking them off again (as the
    // goal check once did) left goal 2 nothing
    expect(nonZero(engine(false, { 402: 6 }, needs).final_inventory)).toEqual({ 402: 3 });
  });

  it('crafted and broken-down stock moves with the plan', () => {
    const needs = { 403: 1 };
    const p = plan(false, { 402: 9, 401: 2 }, needs);
    expect(stockAfter({ 402: 9, 401: 2 }, needs, p)).toEqual({ 402: 6, 401: 2 });
  });
});

describe('deltaOperations', () => {
  it('one add / remove per material, zero changes left out', () => {
    expect(deltaOperations({ 401: -9, 402: 0, 403: 3 })).toEqual([
      { materialId: '401', quantity: 9, operation: 'remove' },
      { materialId: '403', quantity: 3, operation: 'add' },
    ]);
  });
});
