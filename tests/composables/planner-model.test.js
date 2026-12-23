import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

/**
 * The planner page's model on the real WutheringWaves data: goals take stock in priority order,
 * Complete deducts or only marks done, every change is undoable and logged, and one log entry
 * can be reverted on its own.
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
import { usePlannerStore } from '@/store/planner';
import { useInventoryStore } from '@/store/inventory';
import { usePlannerModel, completedSettings, revertSettings } from '@/composables/usePlannerModel';
import { resetPlannerHistory, LOG_KEY_PREFIX } from '@/composables/usePlannerHistory';
import { resetStockDrafts } from '@/composables/useStockDrafts';

const ww = getGame('wutheringwave');
const db = ww.getData('materials');
const chars = Object.values(ww.getData('characters')).filter((c) => c.rarity && c.ascension && !String(c.ascension).match(/^\d{2}$/));
const boss = String(Object.values(db.boss)[0].game_id);
const other = String(Object.values(db.boss)[1].game_id);
const tiers = ww.getData('tiers');
const chain = Object.values(Object.values(tiers)[0]).map((t) => String(t.game_id)); // bottom tier first

let planner; let inventory;
const setup = ({ goals, owned = {} }) => {
  inventory.inventory = { ...owned };
  planner.goals = goals.map((materials, i) => ({ id: chars[i].game_id, type: 'character', materials, isHidden: false }));
  return usePlannerModel();
};

// one number typed and saved, as the editor does it: 'add' = the received amount that makes it `total`
const setOwned = (m, id, total, how) => {
  m.drafts.put(id, how === 'add' ? String(total - (inventory.inventory[id] || 0)) : `=${total}`);
  return m.drafts.save();
};

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  resetPlannerHistory();
  resetStockDrafts();
  current.game = ww;
  planner = usePlannerStore();
  planner.currentGameId = 'wutheringwave';
  inventory = useInventoryStore();
  inventory.currentGameId = 'wutheringwave';
});

describe('priority: goals take stock top to bottom', () => {
  it('the first goal is served first; moving the other up moves the stock with it', () => {
    const m = setup({ goals: [{ [boss]: 10 }, { [boss]: 10 }], owned: { [boss]: 12 } });
    const [a, b] = m.goals;
    expect(m.goalState(a.key).ready).toBe(true);
    expect(m.goalState(b.key).ready).toBe(false);
    expect(m.goalState(b.key).shortages[boss]).toBe(8);
    expect(m.readyCount).toBe(1);

    m.moveGoal(1, 0);
    expect(m.goals.map((g) => g.key)).toEqual([b.key, a.key]);
    expect(m.goalState(b.key).ready).toBe(true);
    expect(m.goalState(a.key).shortages[boss]).toBe(8);
    expect(m.history.log()[0].label).toContain('priority 2 → 1');

    m.history.undo();
    expect(m.goals.map((g) => g.key)).toEqual([a.key, b.key]);
  });

  it('crafting is reserved too: the T3 goal above crafts the T2 the goal below wanted', () => {
    const [, t2, t3] = chain;
    const m = setup({ goals: [{ [t3]: 1 }, { [t2]: 3 }], owned: { [t2]: 3 } });
    const [a, b] = m.goals;
    expect(m.goalState(a.key).ready).toBe(true);
    expect(m.goalState(b.key).shortages[t2]).toBe(3);
    // the whole plan is short of the T2 only, crafting covers the T3
    expect(m.total.shortages[t3]).toBeUndefined();
    expect(m.total.shortages[t2]).toBe(3);
  });

  it('hidden goals take no stock and sit out of the order', () => {
    const m = setup({ goals: [{ [boss]: 10 }, { [boss]: 10 }], owned: { [boss]: 12 } });
    const [a, b] = m.goals;
    m.setHidden(a.key, true);
    expect(m.goals.map((g) => g.key)).toEqual([b.key]);
    expect(m.hiddenGoals.map((g) => g.key)).toEqual([a.key]);
    expect(m.goalState(b.key).ready).toBe(true);
    expect(m.totalNeeds[boss]).toBe(10);
    m.setHidden(a.key, false);
    expect(m.goals.length).toBe(2);
  });
});

describe('stock edits', () => {
  it('a received amount is added, logged with before → after, and undone', () => {
    const m = setup({ goals: [{ [boss]: 10 }], owned: { [boss]: 12 } });
    expect(setOwned(m, boss, 12 + 8, 'add')).toBe(true);
    expect(inventory.inventory[boss]).toBe(20);
    const entry = m.history.log()[0];
    expect(entry.label).toMatch(/\+8 \(12 → 20\)$/);
    expect(entry.deltas).toEqual({ [boss]: 8 });
    expect(entry.warn).toBe(false);
    expect(JSON.parse(localStorage.getItem(LOG_KEY_PREFIX + 'wutheringwave'))[0].seq).toBe(entry.seq);

    m.history.undo();
    expect(inventory.inventory[boss]).toBe(12);
    expect(m.history.log()[0].undone).toBe(true);
  });

  it('the same number is no change; an overwrite that drops a big stock below half is flagged', () => {
    const m = setup({ goals: [{ [boss]: 10 }], owned: { [boss]: 40 } });
    expect(setOwned(m, boss, 40, 'set')).toBe(false);
    expect(m.history.depth()).toBe(0);
    setOwned(m, boss, 4, 'set');
    expect(m.history.top().warn).toBe(true);
    setOwned(m, boss, 0, 'set');
    expect(inventory.inventory[boss]).toBeUndefined(); // 0 clears the stock
  });

  it('reverting one entry undoes only that change; a stock spent below it stops at 0', () => {
    const m = setup({ goals: [{ [boss]: 10 }], owned: { [boss]: 2, [other]: 1 } });
    setOwned(m, boss, 7, 'add'); // +5
    const first = m.history.log()[0].seq;
    setOwned(m, other, 4, 'add'); // +3, later
    setOwned(m, boss, 3, 'set'); // spent 4 of it
    const res = m.revertEntry(first);
    expect(res.clamped).toEqual([boss]);
    expect(inventory.inventory[boss]).toBeUndefined(); // 3 − 5 → 0
    expect(inventory.inventory[other]).toBe(4); // the later edit stays
    expect(m.history.log().find((e) => e.seq === first).reverted).toBe(true);
    expect(m.revertEntry(first)).toBeNull(); // once
    // the revert is itself undoable
    m.history.undo();
    expect(inventory.inventory[boss]).toBe(3);
    expect(m.history.log().find((e) => e.seq === first).reverted).toBe(false);
  });
});

describe('undo when the state changed elsewhere', () => {
  const tick = () => Promise.resolve();

  it('another page changed the stock and goals: ⌘Z puts nothing back, the log can still revert', async () => {
    let m = setup({ goals: [{ [boss]: 5 }], owned: { [boss]: 1 } });
    setOwned(m, boss, 3, 'set');
    const seq = m.history.top().seq;
    await tick();
    // the Inventory and Character pages, while the planner is closed
    inventory.setMaterialQuantity(other, 50);
    planner.addGoal({ id: chars[1].game_id, type: 'character', materials: { [other]: 2 } });
    m = usePlannerModel(); // back on the planner

    expect(m.history.undo()).toEqual({ stale: true });
    expect(m.history.depth()).toBe(0);
    expect(m.history.undo()).toEqual({ stale: true }); // still says why, until the next change
    expect(inventory.inventory).toEqual({ [boss]: 3, [other]: 50 });
    expect(planner.goals.length).toBe(2);
    // the entry's own difference can still be taken back
    m.revertEntry(seq);
    expect(inventory.inventory).toEqual({ [boss]: 1, [other]: 50 });
    expect(planner.goals.length).toBe(2);
    m.history.undo(); // the revert is a new change: undoable again
    expect(inventory.inventory).toEqual({ [boss]: 3, [other]: 50 });
    expect(m.history.undo()).toBeNull();
  });

  it('nothing changed elsewhere: undo still works after coming back, step by step', async () => {
    let m = setup({ goals: [{ [boss]: 5 }], owned: { [boss]: 1, [other]: 1 } });
    setOwned(m, boss, 3, 'set');
    setOwned(m, other, 4, 'set'); // two in one go: the first one's end state is the second's start
    await tick();
    setOwned(m, boss, 9, 'set');
    await tick();
    m = usePlannerModel();
    expect(m.history.dropStale()).toBe(false);
    expect(m.history.undo().stale).toBeUndefined();
    expect(inventory.inventory).toEqual({ [boss]: 3, [other]: 4 });
    m.history.undo();
    expect(inventory.inventory).toEqual({ [boss]: 3, [other]: 1 });
    m.history.undo();
    expect(inventory.inventory).toEqual({ [boss]: 1, [other]: 1 });
    expect(m.history.depth()).toBe(0);
  });
});

describe('taking an undo back (redo)', () => {
  const tick = () => Promise.resolve();

  it('stock, goals and the log entry come back as the change had left them, step by step', async () => {
    const m = setup({ goals: [{ [boss]: 5 }, { [boss]: 5 }], owned: { [boss]: 1 } });
    const [a, b] = m.goals.map((g) => g.key);
    setOwned(m, boss, 4, 'add');
    await tick();
    m.moveGoal(1, 0);
    await tick();
    m.history.undo();
    m.history.undo();
    expect(inventory.inventory).toEqual({ [boss]: 1 });
    expect(m.goals.map((g) => g.key)).toEqual([a, b]);
    expect(m.history.redoDepth()).toBe(2);

    m.history.redo(); // oldest first: the received amount, then the reorder
    expect(inventory.inventory).toEqual({ [boss]: 4 });
    expect(m.goals.map((g) => g.key)).toEqual([a, b]);
    m.history.redo();
    expect(m.goals.map((g) => g.key)).toEqual([b, a]);
    expect(m.history.log().every((e) => !e.undone)).toBe(true);
    expect(m.history.redo()).toBeNull();
    // and it can be undone again
    expect(m.history.undo().stale).toBeUndefined();
    expect(m.goals.map((g) => g.key)).toEqual([a, b]);
  });

  it('a Complete taken back by mistake: its settings and payment are applied again', async () => {
    const m = setup({ goals: [] });
    const id = chars[0].game_id;
    planner.updateCharacterSettings(id, { ...ww.config.createCharacterInitialSettings(), currentLevel: '1', targetLevel: '40' });
    planner.goals = [{ id, type: 'character', materials: { [boss]: 2 }, isHidden: false }];
    inventory.inventory = { [boss]: 5 };
    m.completeGoal(`character_${id}`, true);
    await tick();
    m.history.undo();
    expect(planner.characterSettings[id].currentLevel).toBe('1');
    m.history.redo();
    expect(planner.characterSettings[id].currentLevel).toBe('40');
    expect(inventory.inventory).toEqual({ [boss]: 3 });
    expect(m.hiddenGoals.length).toBe(1);
  });

  it('a new change, here or on another page, ends it', async () => {
    const m = setup({ goals: [{ [boss]: 5 }], owned: { [boss]: 1 } });
    setOwned(m, boss, 4, 'add');
    await tick();
    m.history.undo();
    setOwned(m, other, 2, 'add');
    expect(m.history.redoDepth()).toBe(0);
    expect(m.history.redo()).toBeNull();
    await tick();

    m.history.undo();
    inventory.setMaterialQuantity(boss, 9); // another page
    expect(m.history.redo()).toEqual({ stale: true });
    expect(inventory.inventory[boss]).toBe(9);
    expect(m.history.redoDepth()).toBe(0);
  });
});

describe('Complete', () => {
  // a real goal: level 1 → 40 with its real cost rows
  const realGoal = (m, i = 0) => {
    const id = chars[i].game_id;
    const settings = { ...ww.config.createCharacterInitialSettings(), currentLevel: '1', targetLevel: '40' };
    planner.updateCharacterSettings(id, settings);
    const materials = planner.calculateAllMaterials(id, 'character');
    planner.goals = [{ id, type: 'character', materials, isHidden: false }];
    return { id, materials, key: `character_${id}` };
  };
  const enoughFor = (materials, extra = 0) => {
    const owned = {};
    Object.entries(materials).forEach(([id, q]) => {
      if (id === 'player_exp') {
        const top = Object.values(db.player_exp).sort((x, y) => y.value - x.value)[0];
        owned[top.game_id] = Math.ceil(q / top.value) + extra;
      } else owned[id] = q + extra;
    });
    return owned;
  };

  it('deduct: the stock pays the goal, current becomes target, the goal is hidden — undo puts all back', () => {
    const m = setup({ goals: [] });
    const g = realGoal(m);
    expect(Object.keys(g.materials).length).toBeGreaterThan(1);
    inventory.inventory = enoughFor(g.materials, 1);
    const before = { ...inventory.inventory };
    expect(m.goalState(g.key).ready).toBe(true);

    const c = m.completionOf(g.key);
    expect(c.validation.canComplete).toBe(true);
    expect(m.completeGoal(g.key, true)).toBeTruthy();
    // every non-EXP material paid exactly; one of each left (the +1)
    Object.keys(g.materials).filter((id) => id !== 'player_exp').forEach((id) => expect(inventory.inventory[id]).toBe(1));
    expect(planner.characterSettings[g.id].currentLevel).toBe('40');
    expect(m.hiddenGoals.map((x) => x.key)).toEqual([g.key]);
    expect(m.history.log()[0].label).toContain('Completed');

    m.history.undo();
    expect(inventory.inventory).toEqual(before);
    expect(planner.characterSettings[g.id].currentLevel).toBe('1');
    expect(m.goals.map((x) => x.key)).toEqual([g.key]);
  });

  it('mark only: the stock is left alone, the goal is still completed', () => {
    const m = setup({ goals: [] });
    const g = realGoal(m);
    inventory.inventory = {}; // short of everything
    expect(m.completeGoal(g.key, true)).toBeNull(); // can't deduct what isn't there
    expect(m.completeGoal(g.key, false)).toBeTruthy();
    expect(inventory.inventory).toEqual({});
    expect(planner.characterSettings[g.id].currentLevel).toBe('40');
    expect(m.hiddenGoals.length).toBe(1);
    expect(m.history.log()[0].label).toMatch(/^Marked .* done$/);
  });

  it('reverting an older Complete keeps the goal\'s later edits', async () => {
    const m = setup({ goals: [] });
    const g = realGoal(m);
    m.completeGoal(g.key, false); // 1 → 40 done
    const done = m.history.top().seq;
    // later: a new target for the same character, in its growth dialog
    m.beginEdit(g.key);
    m.writeSettings({ type: 'character', id: g.id }, { ...planner.characterSettings[g.id], targetLevel: '60' });
    m.flushEdit();
    expect(m.history.log().map((e) => e.seq)).toEqual([done + 1, done]);

    m.revertEntry(done);
    expect(planner.characterSettings[g.id].currentLevel).toBe('1'); // what Complete changed goes back
    expect(planner.characterSettings[g.id].targetLevel).toBe('60'); // the later edit stays
    expect(m.goals.map((x) => x.key)).toEqual([g.key]); // shown again
    expect(m.goals[0].materials).toEqual(planner.calculateAllMaterials(g.id, 'character'));
  });

  it('revertSettings: values still as the change left them go back, values changed since stay', () => {
    const before = { currentLevel: '1', targetLevel: '40', activeSkills: { a_current_level: 1, a_target_level: 5 } };
    const after = { currentLevel: '40', targetLevel: '40', activeSkills: { a_current_level: 5, a_target_level: 5 } };
    const now = { currentLevel: '40', targetLevel: '90', activeSkills: { a_current_level: 5, a_target_level: 10, b_target_level: 3 } };
    expect(revertSettings(now, before, after)).toEqual({
      currentLevel: '1', targetLevel: '90', activeSkills: { a_current_level: 1, a_target_level: 10, b_target_level: 3 },
    });
    expect(revertSettings(after, before, after)).toEqual(before);
  });

  it('completedSettings raises every current skill level to its target', () => {
    const s = completedSettings('character', {
      currentLevel: '20', targetLevel: '90',
      activeSkills: { normal_attack_current_level: 1, normal_attack_target_level: 10 },
      passiveSkills: { inherent1_current_level: 0, inherent1_target_level: 1 },
    });
    expect(s.currentLevel).toBe('90');
    expect(s.activeSkills.normal_attack_current_level).toBe(10);
    expect(s.passiveSkills.inherent1_current_level).toBe(1);
    expect(completedSettings('weapon', { currentLevel: '1', targetLevel: '90' }).currentLevel).toBe('90');
  });
});
