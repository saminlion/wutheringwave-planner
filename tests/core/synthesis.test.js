import { describe, it, expect } from 'vitest';
import { SynthesisEngine } from '@/core/engine/synthesis';
import { MaterialCalculator } from '@/core/engine/calculator';
import { noDecompositionViolations, seededRandom } from '../helpers/synthesisInvariants';

describe('SynthesisEngine', () => {
  it('should create with default 3:1 ratio', () => {
    const engine = new SynthesisEngine();
    expect(engine.ratio).toBe(3);
  });

  it('should accept custom ratio', () => {
    const engine = new SynthesisEngine({ ratio: 4 });
    expect(engine.ratio).toBe(4);
  });

  describe('forward (minimal synthesis)', () => {
    // Ascension-style chain with no T1 (game ids 2..5), 3:1 ratio.
    const tieredMaterials = {
      chain: {
        2: { name: 'chain_t2', game_id: 102, synthesizable: { to: 3, count: 3 } },
        3: { name: 'chain_t3', game_id: 103, synthesizable: { to: 4, count: 3 } },
        4: { name: 'chain_t4', game_id: 104, synthesizable: { to: 5, count: 3 } },
        5: { name: 'chain_t5', game_id: 105 },
      },
    };
    const db = {
      forgery_ascension: {
        a: { game_id: 102, SubCategory: 'chain' },
        b: { game_id: 103, SubCategory: 'chain' },
        c: { game_id: 104, SubCategory: 'chain' },
        d: { game_id: 105, SubCategory: 'chain' },
      },
    };

    it('synthesizes only the minimum and reports the remaining shortage at the lowest tier', () => {
      const engine = new SynthesisEngine({ ratio: 3 });
      // Need: t2=120, t3=4, t4=3, t5=2  (= 213 T2-equivalent). Own 200 t2 → short 13.
      const shortages = { 102: 120, 103: 4, 104: 3, 105: 2 };
      const inventory = { 102: 200 };

      const fwd = engine.forward(inventory, tieredMaterials, shortages, db);
      // Minimal craft amounts, not the greedy "all excess".
      expect(fwd.synthesisResults[103].synthesized).toBe(31);
      expect(fwd.synthesisResults[104].synthesized).toBe(9);
      expect(fwd.synthesisResults[105].synthesized).toBe(2);

      const back = engine.backward(fwd.updatedInventory, tieredMaterials, shortages);
      // Shortage lands entirely on the farmable lowest tier, higher tiers satisfied.
      expect(back.finalNeeds[102]).toBe(13);
      expect(back.finalNeeds[103]).toBe(0);
      expect(back.finalNeeds[104]).toBe(0);
      expect(back.finalNeeds[105]).toBe(0);
    });

    it('reports zero shortage when low-tier stock fully covers all tiers', () => {
      const engine = new SynthesisEngine({ ratio: 3 });
      const shortages = { 102: 120, 103: 4, 104: 3, 105: 2 }; // 213 T2-equiv
      const inventory = { 102: 213 };

      const fwd = engine.forward(inventory, tieredMaterials, shortages, db);
      const back = engine.backward(fwd.updatedInventory, tieredMaterials, shortages);
      expect(back.finalNeeds[102]).toBe(0);
      expect(back.finalNeeds[103]).toBe(0);
      expect(back.finalNeeds[104]).toBe(0);
      expect(back.finalNeeds[105]).toBe(0);
    });

    it('does not synthesize when nothing is needed above', () => {
      const engine = new SynthesisEngine({ ratio: 3 });
      const shortages = { 102: 10 };
      const inventory = { 102: 100 };
      const fwd = engine.forward(inventory, tieredMaterials, shortages, db);
      expect(Object.keys(fwd.synthesisResults)).toHaveLength(0);
    });
  });

  describe('per-subcategory ratios', () => {
    // Two subcategories in one game with different, non-default ratios.
    const tieredMaterials = {
      stone: {
        1: { name: 'stone_t1', game_id: 201, synthesizable: { to: 2, count: 4 } },
        2: { name: 'stone_t2', game_id: 202 },
      },
      pearl: {
        1: { name: 'pearl_t1', game_id: 301, synthesizable: { to: 2, count: 2 } },
        2: { name: 'pearl_t2', game_id: 302, synthesizable: { to: 3, count: 5 } },
        3: { name: 'pearl_t3', game_id: 303 },
      },
    };
    const db = {
      common: {
        a: { game_id: 201, SubCategory: 'stone' },
        b: { game_id: 202, SubCategory: 'stone' },
      },
      ascension: {
        c: { game_id: 301, SubCategory: 'pearl' },
        d: { game_id: 302, SubCategory: 'pearl' },
        e: { game_id: 303, SubCategory: 'pearl' },
      },
    };

    it('uses each subcategory own ratio instead of the engine default', () => {
      const engine = new SynthesisEngine({ ratio: 3 });
      const fwd = engine.forward({ 201: 12, 301: 6 }, tieredMaterials, { 202: 3, 302: 3 }, db);

      // stone is 4:1 -> 12 T1 makes exactly 3 T2 (a 3:1 default would make 4).
      expect(fwd.synthesisResults[202].synthesized).toBe(3);
      expect(fwd.synthesisResults[202].used).toBe(12);
      // pearl is 2:1 -> 6 T1 makes exactly 3 T2.
      expect(fwd.synthesisResults[302].synthesized).toBe(3);
      expect(fwd.synthesisResults[302].used).toBe(6);
    });

    it('propagates demand through tiers at differing ratios', () => {
      const engine = new SynthesisEngine({ ratio: 3 });
      // 1x T3 needs 5x T2, each of which needs 2x T1 => 10x T1.
      const fwd = engine.forward({ 301: 10 }, tieredMaterials, { 303: 1 }, db);

      expect(fwd.synthesisResults[302].synthesized).toBe(5);
      expect(fwd.synthesisResults[303].synthesized).toBe(1);

      const back = engine.backward(fwd.updatedInventory, tieredMaterials, fwd.effectiveShortages);
      expect(back.finalNeeds[303]).toBe(0);
    });

    it('decomposes surplus at the lower tier payout rate', () => {
      const engine = new SynthesisEngine({ ratio: 3 });
      // 2 surplus pearl T3, no needs. Each T3 came from 5x T2, each T2 from 2x T1.
      const back = engine.backward({ 303: 2 }, tieredMaterials, {});

      expect(back.decomposedGained[302]).toBe(10); // 2 x 5, not 2 x 3
      expect(back.decomposedGained[301]).toBe(20); // 10 x 2
    });
  });

  describe('cross-subcategory recipes', () => {
    // Crafting pearl T2 consumes 2x pearl T1 AND 3x stone T2 from another subcategory.
    const tieredMaterials = {
      stone: {
        1: { name: 'stone_t1', game_id: 201, synthesizable: { to: 2, count: 4 } },
        2: { name: 'stone_t2', game_id: 202 },
      },
      pearl: {
        1: {
          name: 'pearl_t1',
          game_id: 301,
          synthesizable: { to: 2, count: 2, extra: { 202: 3 } },
        },
        2: { name: 'pearl_t2', game_id: 302 },
      },
    };
    const db = {
      common: {
        a: { game_id: 201, SubCategory: 'stone' },
        b: { game_id: 202, SubCategory: 'stone' },
      },
      ascension: {
        c: { game_id: 301, SubCategory: 'pearl' },
        d: { game_id: 302, SubCategory: 'pearl' },
      },
    };

    it('consumes the cross-subcategory ingredient alongside the tier below', () => {
      const engine = new SynthesisEngine({ ratio: 3 });
      const inventory = { 301: 4, 202: 6 };
      const fwd = engine.forward(inventory, tieredMaterials, { 302: 2 }, db);

      expect(fwd.synthesisResults[302].synthesized).toBe(2);
      expect(fwd.synthesisResults[302].used).toBe(4); // 2 x 2 pearl T1
      expect(fwd.synthesisResults[302].usedExtra).toEqual({ 202: 6 }); // 2 x 3 stone T2
      expect(fwd.updatedInventory[301]).toBe(0);
      expect(fwd.updatedInventory[202]).toBe(0);
    });

    it('caps the craft by the scarcer cross-subcategory ingredient', () => {
      const engine = new SynthesisEngine({ ratio: 3 });
      // Enough pearl T1 for 5 crafts, but only enough stone T2 for 2.
      const fwd = engine.forward({ 301: 10, 202: 6 }, tieredMaterials, { 302: 5 }, db);

      expect(fwd.synthesisResults[302].synthesized).toBe(2);
      expect(fwd.updatedInventory[301]).toBe(6); // 10 - 2x2, untouched remainder
    });

    it('reports the ingredient as a need and crafts it from its own lower tier first', () => {
      const engine = new SynthesisEngine({ ratio: 3 });
      // No stone T2 owned, but 12 stone T1 -> 3 stone T2 at 4:1, enough for 1 pearl craft.
      const fwd = engine.forward({ 301: 2, 201: 12 }, tieredMaterials, { 302: 1 }, db);

      // stone T2 was never a listed shortage; the pearl recipe created the demand.
      expect(fwd.extraDemand[202]).toBe(3);
      expect(fwd.effectiveShortages[202]).toBe(3);
      expect(fwd.synthesisResults[202].synthesized).toBe(3); // supplier crafted first
      expect(fwd.synthesisResults[302].synthesized).toBe(1);
    });

    it('surfaces unfarmed ingredient demand in final needs', () => {
      const engine = new SynthesisEngine({ ratio: 3 });
      // Enough pearl T1 for 2 crafts, but zero stone anywhere.
      const fwd = engine.forward({ 301: 4 }, tieredMaterials, { 302: 2 }, db);
      const back = engine.backward(fwd.updatedInventory, tieredMaterials, fwd.effectiveShortages);

      expect(back.finalNeeds[202]).toBe(6); // must farm 6 stone T2
      expect(back.finalNeeds[302]).toBe(2); // pearl T2 still short, craft impossible
    });

    it('does not decompose a craft that consumed cross-subcategory ingredients', () => {
      const engine = new SynthesisEngine({ ratio: 3 });
      // 3 surplus pearl T2. Un-crafting would hand back pearl T1 the player cannot
      // actually recover, since the stone T2 is spent for good.
      const back = engine.backward({ 302: 3 }, tieredMaterials, {});

      expect(back.decomposedGained[301]).toBeUndefined();
      expect(back.decomposedConsumed[302]).toBeUndefined();
    });
  });

  describe('games without decomposition (supportsDecomposition: false)', () => {
    // 4-tier 3:1 chain, as Silver Palace / WW common and forgery.
    const tieredMaterials = {
      chain: {
        1: { name: 't1', game_id: 401, synthesizable: { to: 2, count: 3 } },
        2: { name: 't2', game_id: 402, synthesizable: { to: 3, count: 3 } },
        3: { name: 't3', game_id: 403, synthesizable: { to: 4, count: 3 } },
        4: { name: 't4', game_id: 404 },
      },
    };
    const database = {
      common: {
        a: { game_id: 401, SubCategory: 'chain' },
        b: { game_id: 402, SubCategory: 'chain' },
        c: { game_id: 403, SubCategory: 'chain' },
        d: { game_id: 404, SubCategory: 'chain' },
      },
    };
    const calc = (supportsDecomposition, inventory, shortages) =>
      new MaterialCalculator({
        logger: { debug() {}, warn() {} },
        materials: { database, synthesis: { ratio: 3, supportsDecomposition } },
      }).calculate({ ...inventory }, tieredMaterials, shortages);

    it('owned higher-tier surplus never covers a lower-tier shortage', () => {
      // Own T4 x5, need T4 x1 + T1 x30: the 4 spare T4 cannot become T1.
      const r = calc(false, { 404: 5 }, { 404: 1, 401: 30 });
      expect(r.final_needs[404]).toBe(0);
      expect(r.final_needs[401]).toBe(30);
      expect(r.final_inventory[404]).toBe(4);
      expect(r.decomposed_consumed_per_game_id[404]).toBeUndefined();
    });

    it('a game with decomposition (or none declared) still breaks owned surplus down', () => {
      expect(calc(true, { 404: 5 }, { 404: 1, 401: 30 }).final_needs[401]).toBe(0);
      expect(calc(undefined, { 404: 5 }, { 404: 1, 401: 30 }).final_needs[401]).toBe(0);
    });

    it('still refunds crafts that never reached their target', () => {
      // Own T2 x6, need T2 x6 + T4 x1. forward spends all six T2 on two T3 and then
      // cannot make the T4; those T3 go back so T2's own need is met.
      const r = calc(false, { 402: 6 }, { 402: 6, 404: 1 });
      expect(r.final_needs[404]).toBe(1);
      expect(r.final_needs[402]).toBe(0);
    });

    it('refunds a partial chain down to the stock it came from', () => {
      // Own T2 x2 + T1 x3, need T2 x2 + T4 x1: T1→T2→T3 crafts are all undone.
      const r = calc(false, { 402: 2, 401: 3 }, { 402: 2, 404: 1 });
      expect(r.final_needs).toMatchObject({ 404: 1, 402: 0 });
      expect(r.final_inventory[401]).toBe(3);
      expect(r.final_inventory[403] ?? 0).toBe(0);
    });

    it('keeps owned stock at its tier while refunding crafted units below it', () => {
      // Own T1 x8, need T3 x1: two T2 are crafted, T3 cannot be; T1 is restored to 8.
      const r = calc(false, { 401: 8 }, { 403: 1 });
      expect(r.final_needs[403]).toBe(1);
      expect(r.final_inventory[401]).toBe(8);
      expect(r.final_inventory[402] ?? 0).toBe(0);
    });

    // Non-zero entries only, so expectations list just what is there.
    const nonZero = (map) => Object.fromEntries(Object.entries(map).filter(([, v]) => v));

    describe('forward: top tier first, only the deficit', () => {
      it('crafts exactly the top-tier deficit, however much lower stock there is', () => {
        const r = calc(false, { 401: 100 }, { 404: 1 });
        expect(r.synthesized_per_game_id).toEqual({ 402: 9, 403: 3, 404: 1 });
        expect(nonZero(r.final_needs)).toEqual({});
        expect(nonZero(r.final_inventory)).toEqual({ 401: 73 });
      });

      it('takes the deficit from the nearest tier the player owns', () => {
        const r = calc(false, { 401: 9, 402: 9, 403: 9 }, { 404: 1 });
        expect(r.synthesized_per_game_id).toEqual({ 404: 1 });
        expect(nonZero(r.final_inventory)).toEqual({ 401: 9, 402: 9, 403: 6 });
      });

      it('leaves what is still missing on the lowest tier once the top tier is met', () => {
        // Need 27 + 10 T1-equivalents, own 30: the T4 is made and T1 is 7 short.
        const r = calc(false, { 401: 30 }, { 401: 10, 404: 1 });
        expect(nonZero(r.final_needs)).toEqual({ 401: 7 });
        expect(r.synthesized_per_game_id[404]).toBe(1);
      });
    });

    describe('backward: refunds crafted units, never owned ones', () => {
      it('sends every spare crafted unit back down (a tier holding owned + crafted)', () => {
        // Own T1 30 · T2 4 · T3 1; need T4 2 + T3 1 + T2 2 + T1 5. forward crafts 10 T2, 4 T3 and
        // one T4, then cannot make the second. The 3 spare T2 count as crafted ones — crafting 7
        // T2 instead of 10 is a real plan — so T1's own need is met. Keeping 2 of them as "owned"
        // used to report T1 2 short while 2 T2 sat idle.
        const r = calc(false, { 401: 30, 402: 4, 403: 1 }, { 404: 2, 403: 1, 402: 2, 401: 5 });
        expect(nonZero(r.final_needs)).toEqual({ 404: 1 });
        expect(nonZero(r.final_inventory)).toEqual({ 401: 4 });
        expect(r.decomposed_consumed_per_game_id).toEqual({ 403: 1, 402: 3 });
      });

      it('refunds no more than was crafted into a tier; the owned rest stays there', () => {
        // Own T2 4 · T1 3; need T4 1. One T2 and one T3 are crafted, the T4 cannot be.
        const off = calc(false, { 402: 4, 401: 3 }, { 404: 1 });
        expect(nonZero(off.final_needs)).toEqual({ 404: 1 });
        expect(nonZero(off.final_inventory)).toEqual({ 401: 3, 402: 4 });
        expect(off.decomposed_consumed_per_game_id).toEqual({ 403: 1, 402: 1 });
        // With decomposition the owned T2 break down as well (4 × 3 + 3 = 15 T1).
        expect(nonZero(calc(true, { 402: 4, 401: 3 }, { 404: 1 }).final_inventory)).toEqual({ 401: 15 });
      });

      it('keeps owned mid-tier stock the plan does not use', () => {
        const r = calc(false, { 403: 10 }, { 404: 1 });
        expect(nonZero(r.final_inventory)).toEqual({ 403: 7 });
        expect(r.decomposed_consumed_per_game_id).toEqual({});
      });
    });

    describe('random plans', () => {
      const ids = [401, 402, 403, 404];
      const chain = ids.map((game_id) => ({ game_id, count: 3 }));
      const randomPlan = (rand, ownUpper) => {
        const owned = {};
        const needs = {};
        ids.forEach((id, i) => {
          const have = i === 0 ? rand(60) : (ownUpper ? rand(8) : 0);
          const need = rand(i === 0 ? 20 : 4);
          if (have) owned[id] = have;
          if (need) needs[id] = need;
        });
        return { owned, needs };
      };

      it('keeps every no-decomposition rule over 2000 plans', () => {
        const rand = seededRandom(20261221);
        for (let n = 0; n < 2000; n += 1) {
          const { owned, needs } = randomPlan(rand, true);
          const r = calc(false, owned, needs);
          expect(noDecompositionViolations(chain, owned, needs, r), JSON.stringify({ owned, needs })).toEqual([]);
        }
      });

      it('matches the decomposing result when only the bottom tier is owned', () => {
        // Every upper-tier unit is then crafted in this plan, so refunding all spare stock (with
        // decomposition) and refunding only crafted stock (without) are the same thing.
        const rand = seededRandom(7);
        for (let n = 0; n < 500; n += 1) {
          const { owned, needs } = randomPlan(rand, false);
          const off = calc(false, owned, needs);
          const on = calc(true, owned, needs);
          const label = JSON.stringify({ owned, needs });
          expect(nonZero(off.final_needs), label).toEqual(nonZero(on.final_needs));
          expect(nonZero(off.final_inventory), label).toEqual(nonZero(on.final_inventory));
        }
      });
    });
  });
});
