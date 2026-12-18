import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';

// Node 25's own global localStorage shadows happy-dom's and does not work without a file.
class MemoryStorage {
  #map = new Map();
  get length() { return this.#map.size; }
  key(i) { return [...this.#map.keys()][i] ?? null; }
  getItem(k) { return this.#map.has(k) ? this.#map.get(k) : null; }
  setItem(k, v) { this.#map.set(k, String(v)); }
  removeItem(k) { this.#map.delete(k); }
  clear() { this.#map.clear(); }
}
vi.stubGlobal('localStorage', new MemoryStorage());

const { useGameStore } = await import('@/store/game');
const { usePlannerStore } = await import('@/store/planner');
const { getGame } = await import('@/games');

/**
 * Silver Palace Motives used to offer "80A", a 7th break the game does not have; the MAX
 * button saved it. With 80A gone from costs.json such a weapon matched no cost row and its
 * whole level plan came out empty. Real plugin, real data, real store.
 */
const weapon = Object.values(getGame('silverpalace').getData('weapons')).find((w) => w.rarity === 5);
const key = (type) => `gameplanner_${type}_silverpalace`;

describe('Silver Palace weapons saved at the removed 80A', () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    useGameStore().switchGame('silverpalace');
  });

  it('are read as Lv80 and keep their level materials', () => {
    localStorage.setItem(key('weapon'), JSON.stringify({ [weapon.game_id]: { currentLevel: '1', targetLevel: '80A' } }));
    localStorage.setItem(key('goals'), JSON.stringify([
      { id: String(weapon.game_id), type: 'weapon', isHidden: false, materials: {} },
    ]));

    const planner = usePlannerStore();
    planner.hydrate('silverpalace');

    expect(planner.weaponSettings[weapon.game_id].targetLevel).toBe('80');
    expect(JSON.parse(localStorage.getItem(key('weapon')))[weapon.game_id].targetLevel).toBe('80');
    expect(planner.goals[0].materials.weapon_exp).toBe(3_790_750);
  });

  it('leave settings that are still valid untouched', () => {
    const saved = JSON.stringify({ [weapon.game_id]: { currentLevel: '20', targetLevel: '80' } });
    localStorage.setItem(key('weapon'), saved);
    usePlannerStore().hydrate('silverpalace');
    expect(localStorage.getItem(key('weapon'))).toBe(saved);
  });
});
