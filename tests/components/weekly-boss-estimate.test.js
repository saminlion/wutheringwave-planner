import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * Weekly bosses are capped per week (the cap differs per game), so the planner keeps them out
 * of the stamina day estimate and shows the total as "N days / M weeks".
 * Rendered on the real WutheringWaves materials and config.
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

import { getGame, supportedGames } from '@/games';
import { isWeeklyBoss, weeklyLimitOf, DEFAULT_WEEKLY_LIMIT } from '@/services/weeklyBoss';
import FinalMaterialNeeds from '@/components/planner/FinalMaterialNeeds.vue';

const ww = getGame('wutheringwave');
const wwMaterials = ww.getData('materials');
const weekly = Object.values(wwMaterials.weekly)[0];
const boss = Object.values(wwMaterials.boss)[0];

const withStamina = (patch) => ({
  ...ww,
  config: { ...ww.config, stamina: { ...ww.config.stamina, ...patch } },
});

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  current.game = ww;
});

const need = (n) => ({ need: n, owned: 0, synthesize: 0, shortage: n });

// boss 46 → ceil(46 / 4.3) = 11 runs × 60 = 660 Waveplates
// weekly 26 → ceil(26 / 3) = 9 runs × 60 = 540 Waveplates
const render = (materials = { [boss.game_id]: need(46), [weekly.game_id]: need(26) }) => mount(FinalMaterialNeeds, {
  props: { materials },
  global: { stubs: { ItemDialog: true } },
});

const summary = (wrapper) => {
  const [resinCard, daysCard] = wrapper.findAll('.summary-card');
  return {
    resin: resinCard.find('p').text(),
    days: daysCard.find('.total-days').text(),
    weeks: daysCard.find('.total-weeks'),
  };
};

describe('FinalMaterialNeeds — weekly boss estimate', () => {
  it('day total leaves weekly bosses out; weeks are shown separately', async () => {
    const wrapper = render();
    await nextTick();
    const s = summary(wrapper);
    // Total stamina still counts every run, weekly included: 660 + 540
    expect(s.resin).toBe('1200');
    // Days from the boss stamina only: ceil(660 / 240) = 3 (was ceil(1200 / 240) = 5)
    expect(s.days).toBe('3 final.days');
    // 9 weekly runs at WW's 3 a week = 3 weeks
    expect(s.weeks.exists()).toBe(true);
    expect(s.weeks.text()).toBe('/ 3 final.weeks');
    // The weekly card itself says weeks, not days
    expect(wrapper.text()).toContain('final.estimated_date: 3 final.weeks');
  });

  it('reads the weekly cap from the game config (stamina.weeklyLimit)', async () => {
    expect(ww.config.stamina.weeklyLimit).toBe(3);
    current.game = withStamina({ weeklyLimit: 1 });
    const wrapper = render();
    await nextTick();
    expect(summary(wrapper).weeks.text()).toBe('/ 9 final.weeks');
    expect(wrapper.text()).toContain('final.estimated_date: 9 final.weeks');
  });

  it('a game without weeklyLimit falls back to 3 a week', async () => {
    current.game = withStamina({ weeklyLimit: undefined });
    const wrapper = render();
    await nextTick();
    expect(summary(wrapper).weeks.text()).toBe('/ 3 final.weeks');
    expect(weeklyLimitOf({})).toBe(DEFAULT_WEEKLY_LIMIT);
  });

  it('hides "/ M weeks" when no weekly boss material is still needed', async () => {
    const wrapper = render({ [boss.game_id]: need(46) });
    await nextTick();
    const s = summary(wrapper);
    expect(s.days).toBe('3 final.days');
    expect(s.weeks.exists()).toBe(false);
  });

  it('shows a single week in the singular', async () => {
    const wrapper = render({ [weekly.game_id]: need(3) });
    await nextTick();
    const s = summary(wrapper);
    expect(s.days).toBe('0 final.days');
    expect(s.weeks.text()).toBe('/ 1 final.week');
  });
});

describe('isWeeklyBoss — every game\'s real materials', () => {
  // Category / SubCategory pairs of each game's weekly boss materials, as the sheets name them
  const expected = {
    wutheringwave: ['weekly', 'weeklyboss'],
    nte: ['weeklyBoss', 'weeklyBoss'],
    silverpalace: ['weeklyBoss', 'skill_boss'],
    dna: ['weeklyBoss', 'ring'],
  };

  it.each(supportedGames.map((g) => g.id))('%s: catches its weekly boss materials and nothing else', (gameId) => {
    const materials = getGame(gameId).getData('materials') || {};
    const flagged = new Set();
    for (const [topKey, items] of Object.entries(materials)) {
      for (const m of Object.values(items || {})) {
        if (!m || typeof m !== 'object') continue;
        const category = m.Category ?? topKey;
        if (isWeeklyBoss(category, m.SubCategory)) flagged.add(`${category}/${m.SubCategory}`);
        else expect(String(category).toLowerCase()).not.toContain('weekly');
      }
    }
    if (expected[gameId]) {
      expect([...flagged]).toEqual([expected[gameId].join('/')]);
    } else {
      expect([...flagged]).toEqual([]);
    }
  });
});
