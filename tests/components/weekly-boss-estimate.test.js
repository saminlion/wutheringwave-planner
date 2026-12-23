import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

/**
 * Weekly bosses are capped per week (the cap differs per game), so the planner keeps them out
 * of the stamina day estimate and shows the total as "N days / M weeks".
 * Run through the planner page's model on the real WutheringWaves materials and config.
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

import { getGame, supportedGames } from '@/games';
import { isWeeklyBoss, weeklyLimitOf, DEFAULT_WEEKLY_LIMIT } from '@/services/weeklyBoss';
import { plannerFor, estOf, totalsOf } from '../helpers/plannerModel';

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

// boss 46 → ceil(46 / 4.3) = 11 runs × 60 = 660 Waveplates
// weekly 26 → ceil(26 / 3) = 9 runs × 60 = 540 Waveplates
const run = (needs = { [boss.game_id]: 46, [weekly.game_id]: 26 }) => plannerFor(current.game, { needs });
const etaIcons = (m) => m.totalEta.map((p) => `${p.icon}:${p.text}`);

describe('planner estimate — weekly bosses', () => {
  it('day total leaves weekly bosses out; weeks are counted separately', async () => {
    const { m, panel } = await run();
    const t = totalsOf(m);
    // Total stamina still counts every run, weekly included: 660 + 540
    expect(t.totalResin).toBe(1200);
    expect(panel.find('.est-head').text()).toContain('1,200 stamina in total');
    // Days from the boss stamina only: ceil(660 / 240) = 3 (was ceil(1200 / 240) = 5)
    expect(t.totalDays).toBe(3);
    // 9 weekly runs at WW's 3 a week = 3 weeks
    expect(t.totalWeeks).toBe(3);
    expect(etaIcons(m)).toEqual(['calendar:~3 days', 'crown:3 wk']);
    // The weekly line itself says weeks, not days
    const e = estOf(m, weekly.SubCategory);
    expect(e.weekly).toBe(true);
    expect(e.date).toBe(3);
    const row = panel.findAll('.est-row').find((r) => r.text().includes('9 runs'));
    expect(row.text()).toContain('3 wk');
  });

  it('each material has its own time on its card; the section adds them up', async () => {
    const [w1, w2] = Object.values(wwMaterials.weekly);
    const { m } = await run({ [boss.game_id]: 46, [w1.game_id]: 26, [w2.game_id]: 3 });
    const { byCard } = m.total.est;
    expect(byCard[boss.game_id]).toMatchObject({ run: 11, resin: 660, date: 3 });
    expect(byCard[w1.game_id]).toMatchObject({ weekly: true, run: 9, date: 3 });
    expect(byCard[w2.game_id]).toMatchObject({ weekly: true, run: 1, date: 1 });
    const sec = m.sections.find((x) => x.cats.includes('weekly') && x.cats.length === 1);
    expect(m.sectionEta(sec).map((p) => p.text)).toEqual(['4 wk']); // 10 runs, 3 a week
    // a section with one estimate says nothing more than its card does
    expect(m.sectionEta({ ...sec, families: sec.families.slice(0, 1) })).toEqual([]);
  });

  it('reads the weekly cap from the game config (stamina.weeklyLimit)', async () => {
    expect(ww.config.stamina.weeklyLimit).toBe(3);
    current.game = withStamina({ weeklyLimit: 1 });
    const { m } = await run();
    expect(totalsOf(m).totalWeeks).toBe(9);
    expect(estOf(m, weekly.SubCategory).date).toBe(9);
  });

  it('a game without weeklyLimit falls back to 3 a week', async () => {
    current.game = withStamina({ weeklyLimit: undefined });
    const { m } = await run();
    expect(totalsOf(m).totalWeeks).toBe(3);
    expect(weeklyLimitOf({})).toBe(DEFAULT_WEEKLY_LIMIT);
  });

  it('shows no weeks when no weekly boss material is still needed', async () => {
    const { m } = await run({ [boss.game_id]: 46 });
    expect(totalsOf(m).totalDays).toBe(3);
    expect(totalsOf(m).totalWeeks).toBe(0);
    expect(etaIcons(m)).toEqual(['calendar:~3 days']);
  });

  it('weekly only: no day chip, one week', async () => {
    const { m } = await run({ [weekly.game_id]: 3 });
    expect(totalsOf(m).totalDays).toBe(0);
    expect(etaIcons(m)).toEqual(['crown:1 wk']);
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
