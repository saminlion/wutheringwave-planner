import { describe, it, expect, vi } from 'vitest';
import { transformFarmingRates } from '../../scripts/lib/farmingRates.js';
import {
  stagedContents, selectedStage, resolveStagedRate, resolveStagedRates, runsForTiers,
} from '@/services/farmingStages';

/**
 * Farming stages: a content whose difficulty stages drop different tiers (Silver Palace).
 * The FarmingRates tab marks rows with `stage`; the sync groups them per stage and the player
 * picks a stage per content in Settings.
 */
describe('transformFarmingRates — stages (sync)', () => {
  it('a sheet without a stage column gives the same output as before', () => {
    const rows = [
      { category: 'credit', stamina: '40', avg: '30000' },
      { category: 'forgery_1', stamina: '40', avg: '3' }, { category: 'forgery_2', avg: '2' },
      { category: 'boss', unobtainable: 'TRUE', source: 'field' },
      { category: 'player_exp_1', stamina: '40', avg: '3', value_per_item: '1000' },
    ];
    const out = transformFarmingRates(rows);
    expect(out).toEqual({
      credit: { drops: 30000, stamina: 40 },
      boss: { unobtainable: true, source: 'field' },
      forgery: { drops: 3, stamina: 40 },
      player_exp: { drops: 3000, stamina: 40 },
    });
    // plain categories before tiered ones, as the synced JSON always had
    expect(Object.keys(out)).toEqual(['credit', 'boss', 'forgery', 'player_exp']);
  });

  it('rows with a stage become one rate per stage, tiers combined within the stage', () => {
    const out = transformFarmingRates([
      { category: 'forgery_1', stage: '1', stamina: '20', avg: '6', content: 'Method Mastery' },
      { category: 'forgery_1', stage: '4', stamina: '30', avg: '3' },
      { category: 'forgery_2', stage: '4', avg: '3' },
      { category: 'forgery_4', stage: '6', stamina: '40', avg: '1' },
      { category: 'credit', stamina: '30', avg: '9000' },
    ]);
    expect(out.forgery).toEqual({
      content: 'Method Mastery',
      stages: {
        // drops per tier kept: stage 1 has no T2+, the planner must synthesise those
        1: { drops: 2, stamina: 20, tiers: { 1: 6 } },
        4: { drops: 4, stamina: 30, tiers: { 1: 3, 2: 3 } },
        6: { drops: 9, stamina: 40, tiers: { 4: 1 } },
      },
    });
    expect(out.credit).toEqual({ drops: 9000, stamina: 30 });
  });

  it('skips a bad stage and ignores unstaged rows mixed into a staged category, with a warning', () => {
    const warn = vi.fn();
    const out = transformFarmingRates([
      { category: 'ascension', stage: '2', stamina: '30', avg: '5' },
      { category: 'ascension', stamina: '30', avg: '99' },
      { category: 'ascension', stage: 'two', avg: '7' },
    ], warn);
    expect(out.ascension).toEqual({ stages: { 2: { drops: 5, stamina: 30 } } });
    expect(warn).toHaveBeenCalledTimes(2);
  });
});

describe('farmingStages (app)', () => {
  const rates = {
    credit: { drops: 9000, stamina: 30 },
    forgery: { content: 'Method Mastery', stages: { 1: { drops: 2, stamina: 20 }, 4: { drops: 4, stamina: 30 } } },
    weeklyBoss: { content: 'Method Mastery', stages: { 2: { drops: 1, stamina: 30 } } },
    ascension: { stages: { 3: { drops: 5, stamina: 30 } } },
  };

  it('lists each content once, with the stages its categories have', () => {
    expect(stagedContents(rates)).toEqual([
      { key: 'Method Mastery', content: 'Method Mastery', categories: ['forgery', 'weeklyBoss'], stages: [1, 2, 4] },
      { key: 'ascension', content: null, categories: ['ascension'], stages: [3] },
    ]);
  });

  it('uses the picked stage, the highest when nothing (or an unmeasured stage) is picked', () => {
    expect(selectedStage('forgery', rates.forgery, {})).toBe(4);
    expect(selectedStage('forgery', rates.forgery, { 'Method Mastery': 1 })).toBe(1);
    expect(selectedStage('forgery', rates.forgery, { 'Method Mastery': 2 })).toBe(4);
    expect(resolveStagedRate('forgery', rates.forgery, { 'Method Mastery': 1 }))
      .toEqual({ drops: 2, stamina: 20, stage: 1 });
  });

  it('leaves unstaged categories untouched', () => {
    const out = resolveStagedRates(rates, { ascension: 3 });
    expect(out.credit).toBe(rates.credit);
    expect(out.ascension).toEqual({ drops: 5, stamina: 30, stage: 3 });
  });
});

describe('runsForTiers — synthesis only goes up', () => {
  it('a stage without upper tiers covers them by synthesis alone', () => {
    // 2 × T3 = 18 × T1 at 3:1; 6 T1 per run → 3 runs
    const plan = runsForTiers({ 3: 2 }, { 1: 6 }, 3);
    expect(plan.runs).toBeCloseTo(3, 6);
    expect(plan.synthesizedTiers).toEqual([3]);
    expect(plan.blockedTier).toBeNull();
  });

  it('a high-tier drop never covers a low-tier need', () => {
    // 10 × T4 per run is useless for T1; 1 T1 per run → 10 runs (a pooled T2-equivalent would say ~0.1)
    expect(runsForTiers({ 1: 10 }, { 1: 1, 4: 10 }, 3).runs).toBeCloseTo(10, 6);
  });

  it('low-tier surplus is synthesised into the next tier', () => {
    // per run 6 T1 + 1 T2. Need 3 T1 and 3 T2: after R runs T1 left = 6R−3 → (6R−3)/3 T2
    // T2: R + 2R − 1 ≥ 3 → R = 4/3
    expect(runsForTiers({ 1: 3, 2: 3 }, { 1: 6, 2: 1 }, 3).runs).toBeCloseTo(4 / 3, 6);
  });

  it('a needed tier below everything the stage drops cannot be reached', () => {
    const plan = runsForTiers({ 1: 5, 4: 1 }, { 3: 2, 4: 1 }, 3);
    expect(plan.runs).toBeNull();
    expect(plan.blockedTier).toBe(1);
  });

  it('nothing missing → 0 runs', () => {
    expect(runsForTiers({ 2: 0 }, { 1: 3 }, 3).runs).toBe(0);
  });
});
