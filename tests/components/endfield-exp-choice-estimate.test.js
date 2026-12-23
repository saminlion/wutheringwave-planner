import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

/**
 * Endfield's EXP dungeon drops early (Combat Record, Lv.1-60) and, from Lv.3, late (Cognitive
 * Carrier, Lv.61-90) EXP: the planner shows one combined estimate split per choice. On the real
 * Endfield config, materials and dungeon data:
 * - the split is switched on (it never was: the handler read `this.sharedDungeonCategories`
 *   with `this` = uiHandlers)
 * - owned EXP items count, each only towards its own category (they are level-bound)
 * - when early needs nothing more, the late card carries the estimate and the day total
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
import { plannerFor, estOf, totalsOf } from '../helpers/plannerModel';

const endfield = getGame('endfield');
const dungeon = (lv) => endfield.config.dungeonData.player_exp[lv];
// The 10,000-EXP item of an EXP category (looked up, not hard-coded)
const item10k = (category) => String(Object.values(endfield.getData('materials')[category])
  .find((m) => m.value === 10000).game_id);
const EARLY = item10k('player_exp_early');
const LATE = item10k('player_exp_late');

// A goal needing these EXP totals (goals store an EXP category's total under the category key)
const expNeeds = (early, late) => Object.fromEntries(
  [['player_exp_early', early], ['player_exp_late', late]].filter(([, need]) => need > 0),
);

const run = (needs, owned, level = 5) => plannerFor(endfield, { needs, owned, dungeonLevels: { forgery_skill: level } });
const daysOf = (runs, profile) => Math.ceil((runs * dungeon(5).stamina) / profile.dailyStamina);
const LATE_NOTICE = 'Drops from dungeon Lv.3 — raise the dungeon level in Settings';

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  current.game = endfield;
});

describe('Endfield EXP — early/late split estimate', () => {
  it('is switched on for both EXP categories', () => {
    const { useChoiceSeparatedEstimates } = endfield.config.uiHandlers;
    expect(endfield.config.uiHandlers.useChoiceSeparatedEstimates({ name: 'player_exp_early' })).toBe(true);
    expect(endfield.config.uiHandlers.useChoiceSeparatedEstimates({ name: 'player_exp_late' })).toBe(true);
    expect(useChoiceSeparatedEstimates({ name: 'forgery' })).toBe(false);
  });

  it('Lv.5: owned early EXP is subtracted from the early need only', async () => {
    // Need 1,000,000 + 1,000,000, own 50 × 10,000 early → early 500,000, late 1,000,000
    const { early, late, stamina } = dungeon(5);
    const { m, panel, profile } = await run(expNeeds(1000000, 1000000), { [EARLY]: 50 });

    const e = estOf(m, 'player_exp_early');
    expect(e.isChoiceSeparated).toBe(true);
    expect(e.early.need).toBe(500000);
    expect(e.late.need).toBe(1000000);
    expect(panel.find('.early-estimate').text()).toContain('500,000 EXP');
    expect(panel.find('.late-estimate').text()).toContain('1,000,000 EXP');
    const runs = Math.ceil(500000 / early) + Math.ceil(1000000 / late);
    expect(e.run).toBe(runs);
    expect(e.resin).toBe(runs * stamina);
    expect(panel.find('.tier-total').text()).toContain(`${runs} runs`);
    // one combined estimate: the late category adds nothing of its own
    expect(estOf(m, 'player_exp_late')).toBeUndefined();
    expect(totalsOf(m).totalDays).toBe(daysOf(runs, profile));
  });

  it('owned late items never cover the early need', async () => {
    const { m } = await run(expNeeds(1000000, 0), { [LATE]: 500 });
    expect(estOf(m, 'player_exp_early').early.need).toBe(1000000);
  });

  it('early fully owned: the late category carries the estimate and the day total counts it', async () => {
    const { late } = dungeon(5);
    const { m, panel, profile } = await run(expNeeds(200000, 1000000), { [EARLY]: 20 });

    expect(estOf(m, 'player_exp_early')).toBeUndefined();
    expect(panel.find('.early-estimate').exists()).toBe(false);
    expect(estOf(m, 'player_exp_late').late.need).toBe(1000000);
    expect(panel.find('.late-estimate').text()).toContain('1,000,000 EXP');
    expect(totalsOf(m).totalDays).toBe(daysOf(Math.ceil(1000000 / late), profile));
  });

  it('Lv.2 (no choice yet): one estimate from early drops, owned EXP subtracted', async () => {
    // Need 200,000 early, own 10 × 10,000 → 100,000 to farm
    const { early } = dungeon(2);
    expect(dungeon(2).late).toBeUndefined();
    const { m } = await run(expNeeds(200000, 0), { [EARLY]: 10 }, 2);
    expect(estOf(m, 'player_exp_early').isChoiceSeparated).toBe(false);
    expect(estOf(m, 'player_exp_early').run).toBe(Math.ceil(100000 / early));
  });

  it('Lv.2 with late EXP needed: late gets the dungeon-level notice, the total is early only', async () => {
    // Lv.1-2 drop Combat Record only, which can't level 61-90: late is not farmable here,
    // where it used to be counted as early drops ((early + late) ÷ early drops).
    const { early, stamina } = dungeon(2);
    const { m, panel, profile } = await run(expNeeds(200000, 500000), { [EARLY]: 10 }, 2);

    const e = estOf(m, 'player_exp_early');
    expect(e.late.need).toBe(500000);
    expect(e.late.requiresLevel).toBe(3);
    const lateRow = panel.find('.late-estimate');
    expect(lateRow.text()).toContain('500,000 EXP');
    expect(lateRow.find('.estimate-note').text()).toBe(LATE_NOTICE);
    expect(lateRow.text()).not.toContain('runs');

    const runs = Math.ceil(100000 / early);
    expect(panel.find('.early-estimate').text()).toContain(`${runs} runs`);
    expect(e.run).toBe(runs);
    expect(totalsOf(m).totalDays).toBe(Math.ceil((runs * stamina) / profile.dailyStamina));
  });

  it('Lv.2 with only late EXP needed: just the notice, no run total', async () => {
    const { m, panel } = await run(expNeeds(0, 500000), {}, 2);
    expect(panel.find('.late-estimate .estimate-note').text()).toBe(LATE_NOTICE);
    expect(panel.find('.tier-total').exists()).toBe(false);
    expect(totalsOf(m).totalDays).toBe(0);
  });

  it('each EXP card carries its own share of the shared dungeon', async () => {
    const { early, late, stamina } = dungeon(5);
    const { m } = await run(expNeeds(1000000, 1000000), {});
    const { byCard } = m.total.est;
    expect(byCard.player_exp_early.run).toBe(Math.ceil(1000000 / early));
    expect(byCard.player_exp_late.run).toBe(Math.ceil(1000000 / late));
    expect(byCard.player_exp_early.resin + byCard.player_exp_late.resin).toBe(estOf(m, 'player_exp_early').resin);
    expect(byCard.player_exp_early.resin).toBe(byCard.player_exp_early.run * stamina);
    // below Lv.3 the late card can't be farmed: it says why instead of a time
    const low = (await run(expNeeds(200000, 500000), {}, 2)).m.total.est.byCard;
    expect(low.player_exp_late.blocked).toBe(true);
    expect(low.player_exp_early.run).toBe(Math.ceil(200000 / dungeon(2).early));
  });

  it('Lv.3 (first level with late drops): late gets a run count again', async () => {
    const { late } = dungeon(3);
    const { m, panel } = await run(expNeeds(0, 500000), {}, 3);
    expect(panel.find('.late-estimate .estimate-note').exists()).toBe(false);
    expect(estOf(m, 'player_exp_late').late.runs).toBe(Math.ceil(500000 / late));
    expect(panel.find('.late-estimate').text()).toContain(`${Math.ceil(500000 / late)} runs`);
  });
});
