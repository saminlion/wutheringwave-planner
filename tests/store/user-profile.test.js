import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

/** Settings after a reload: the saved stamina and stages are read before anything is changed. */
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
  globalThis.localStorage = new MemoryStorage();
});
vi.mock('@/store/game', () => ({ useGameStore: () => ({ currentGameId: 'endfield', currentGameConfig: { stamina: { dailyLimit: 200 } } }) }));

import { useUserProfileStore } from '@/store/userProfile';

// a reload: a new store over the same localStorage, nobody has called hydrate()
const reload = () => { setActivePinia(createPinia()); return useUserProfileStore(); };
beforeEach(() => localStorage.clear());

describe('user profile', () => {
  it('a page that never called hydrate() still shows what was saved', () => {
    reload().setDailyStamina(320);
    expect(reload().dailyStamina).toBe(320);
  });

  it('changing one setting after a reload keeps the others', () => {
    const first = reload();
    first.setDailyStamina(320);
    first.setDungeonLevel('forgery_skill', 2);
    reload().setDungeonLevel('player_exp', 3);
    const last = reload();
    expect(last.dailyStamina).toBe(320);
    expect(last.dungeonLevels).toMatchObject({ forgery_skill: 2, player_exp: 3 });
  });
});
