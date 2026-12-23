import { describe, it, expect, vi, beforeEach } from 'vitest';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * The planner estimate with a staged FarmingRates, on the real Silver Palace materials:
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
import { plannerFor, estOf } from '../helpers/plannerModel';

const real = getGame('silverpalace');
const heroOf = (tier) => Object.values(real.getData('materials').forgery)
  .find((m) => m.SubCategory === 'hero' && m.tier === tier);
const heroT1 = heroOf(1);
const heroT3 = heroOf(3);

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

const run = (stage, needs = { [heroT3.game_id]: 2 }) => plannerFor(current.game, { needs, dungeonLevels: { 'Method Mastery': stage } });

describe('planner estimate — farming stage', () => {
  it('stage 1 (T1 only): 2 × T3 = 18 × T1 by synthesis → 3 runs', async () => {
    const { m, panel } = await run(1);
    expect(estOf(m, 'hero').run).toBe(3);
    expect(estOf(m, 'hero').note.key).toBe('final.stage_synthesis_only');
    expect(panel.find('.estimate-note').text()).toBe("Stage 1: T3 don't drop — covered by synthesis only");
  });

  it('stage 6 drops T3 directly: 2 × T3 / 3 per run → 1 run', async () => {
    const { m, panel } = await run(6);
    expect(estOf(m, 'hero').run).toBe(1);
    expect(panel.find('.er-runs').text()).toBe('1 runs');
    expect(panel.find('.estimate-note').text()).toBe('Based on Stage 6');
  });

  it('changing the stage in Settings updates the open planner', async () => {
    const { m, panel, profile } = await run(6);
    expect(estOf(m, 'hero').run).toBe(1);
    profile.setDungeonLevel('Method Mastery', 1);
    await nextTick();
    expect(estOf(m, 'hero').run).toBe(3);
    expect(panel.find('.er-runs').text()).toBe('3 runs');
  });

  it('stage 6 can\'t reach a T1 need: no run count, the note says to change the stage', async () => {
    const { m, panel } = await run(6, { [heroT1.game_id]: 5 });
    const e = estOf(m, 'hero');
    expect(e.run).toBe('');
    expect(e.blocked).toBe(true);
    expect(panel.find('.er-runs').exists()).toBe(false);
    expect(panel.find('.estimate-note').text()).toBe("T1 doesn't drop at Stage 6 — pick another stage in Settings");
    // the summary and the goal's line say so instead of a day count
    expect(m.totalEta.map((p) => p.icon)).toEqual(['alert']);
    expect(m.goalState(m.goals[0].key).eta.map((p) => p.text)).toEqual(['1 need another stage']);
  });
});
