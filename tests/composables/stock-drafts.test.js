import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { reactive, nextTick } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import { createPinia, setActivePinia } from 'pinia';

/**
 * Stock numbers typed but not saved: shared by the Planner and the Inventory, kept over a reload and
 * per game, applied all at once by Save (one log entry, one undo), thrown away by Cancel.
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
  return { current: { id: 'wutheringwave', getGame: null } };
});
vi.mock('@/composables/useLocale', async () => {
  const { ui } = (await import('@/locales/en.json')).default;
  return { useLocale: () => ({ tUI: (k) => ui[k] ?? k, tMaterial: (_i, n) => n }) };
});
vi.mock('@/store/game', async () => {
  const { reactive: r } = await import('vue');
  const state = r(current);
  return { useGameStore: () => ({
    get currentGameId() { return state.id; },
    set currentGameId(id) { state.id = id; },
    getData: (t) => state.getGame(state.id).getData(t),
  }) };
});

import { getGame } from '@/games';
import { useGameStore } from '@/store/game';
import { useInventoryStore } from '@/store/inventory';
import { usePlannerHistory, resetPlannerHistory } from '@/composables/usePlannerHistory';
import { useStockDrafts, resetStockDrafts, DRAFTS_KEY } from '@/composables/useStockDrafts';
import { buildSnapshot } from '@/services/cloudSync';
import StockSaveBar from '@/components/common/StockSaveBar.vue';

current.getGame = getGame;
const [a, b, c] = Object.values(getGame('wutheringwave').getData('materials').boss).map((m) => String(m.game_id));
let inventory; let drafts;
beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  resetPlannerHistory();
  resetStockDrafts();
  useGameStore().currentGameId = 'wutheringwave';
  inventory = useInventoryStore();
  inventory.currentGameId = 'wutheringwave';
  drafts = reactive(useStockDrafts());
});

describe('typed, not saved', () => {
  it('a received amount and a total, over the stock as it is; nothing is saved', () => {
    inventory.inventory = { [a]: 50, [b]: 9 };
    drafts.put(a, '1,020');
    drafts.put(b, '=4');
    drafts.put(c, '');
    expect(drafts.byId[a]).toMatchObject({ from: 50, to: 1070, how: 'add', err: null });
    expect(drafts.byId[b]).toMatchObject({ from: 9, to: 4, how: 'set', err: null });
    expect(drafts.count).toBe(2);
    expect(drafts.stockAfterSave).toEqual({ [a]: 1070, [b]: 4 });
    expect(inventory.inventory).toEqual({ [a]: 50, [b]: 9 });
  });

  it('survives a reload, per game, on this device only', () => {
    drafts.put(a, '5');
    resetStockDrafts(); // what a reload does to the memory
    drafts = reactive(useStockDrafts());
    expect(drafts.byId[a].to).toBe(5);
    useGameStore().currentGameId = 'endfield';
    expect(drafts.count).toBe(0);
    useGameStore().currentGameId = 'wutheringwave';
    expect(drafts.count).toBe(1);
    expect(Object.keys(buildSnapshot())).not.toContain(DRAFTS_KEY);
  });

  it('leaving a box drops what is nothing to save: a lone "=", the total it already has', () => {
    inventory.inventory = { [a]: 50 };
    drafts.put(a, '=50'); drafts.put(b, '='); drafts.put(c, '=abc');
    [a, b, c].forEach((id) => drafts.tidy(id));
    expect(Object.keys(drafts.byId)).toEqual([c]); // a wrong number stays, with its reason
  });
});

describe('Save', () => {
  it('several materials: one entry with every difference, one undo', () => {
    const history = usePlannerHistory();
    inventory.inventory = { [a]: 50, [b]: 9 };
    drafts.put(a, '20'); drafts.put(b, '=0'); drafts.put(c, '3');
    expect(drafts.save()).toBe(true);
    expect(inventory.inventory).toEqual({ [a]: 70, [c]: 3 });
    expect(JSON.parse(localStorage.getItem('gameplanner_inventory_wutheringwave'))).toEqual({ [a]: 70, [c]: 3 });
    expect(drafts.count).toBe(0);
    expect(localStorage.getItem(DRAFTS_KEY)).toBe('{}');
    const [entry, ...rest] = history.log();
    expect(rest).toEqual([]);
    expect(entry.label).toBe('Saved 3 materials');
    expect(entry.deltas).toEqual({ [a]: 20, [b]: -9, [c]: 3 });
    history.undo();
    expect(inventory.inventory).toEqual({ [a]: 50, [b]: 9 });
  });

  it('one material is named, and a total that drops a big stock below half is flagged', () => {
    const history = usePlannerHistory();
    inventory.inventory = { [a]: 339 };
    drafts.put(a, '=33');
    drafts.save();
    expect(history.log()[0].label).toMatch(/ 339 → 33$/);
    expect(history.log()[0].warn).toBe(true);
  });

  it('all or nothing: with a wrong number nothing is saved, and it says where', () => {
    drafts.put(a, '20'); drafts.put(b, '1.5');
    expect(drafts.save()).toBe(false);
    expect(inventory.inventory).toEqual({});
    expect(drafts.fixAt).toBe(b);
    expect(drafts.count).toBe(2);
  });

  it('nothing typed, or nothing different: no entry in the log', () => {
    inventory.inventory = { [a]: 5 };
    expect(drafts.save()).toBe(false);
    drafts.put(a, '=5');
    expect(drafts.save()).toBe(false);
    expect(usePlannerHistory().log()).toEqual([]);
    expect(drafts.byId).toEqual({});
  });
});

it('Cancel throws everything away, and can be taken back for a moment', () => {
  vi.useFakeTimers();
  drafts.put(a, '20'); drafts.put(b, '4');
  drafts.cancel();
  expect(drafts.count).toBe(0);
  expect(drafts.lost).toBe(2);
  drafts.put(b, '6'); // typed since
  drafts.restore();
  expect([drafts.byId[a].text, drafts.byId[b].text, drafts.lost]).toEqual(['20', '6', 0]);
  drafts.cancel();
  vi.advanceTimersByTime(11000);
  expect(drafts.lost).toBe(0);
  vi.useRealTimers();
});

describe('the bar on every page', () => {
  let wrapper;
  const open = async (path) => {
    const router = createRouter({ history: createMemoryHistory(), routes: ['/', '/planner', '/inventory', '/character'].map((p) => ({ path: p, component: { template: '<i/>' } })) });
    router.push(path);
    await router.isReady();
    wrapper = mount(StockSaveBar, { attachTo: document.body, global: { plugins: [router] } });
    return router;
  };
  afterEach(() => { wrapper.unmount(); });
  const press = (key, mods = {}) => { const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods }); document.body.dispatchEvent(e); return e; };

  it('shows only with something unsaved, and steps aside while an editor is open', async () => {
    await open('/character');
    expect(wrapper.find('.save-bar').exists()).toBe(false);
    expect(press('s', { metaKey: true }).defaultPrevented).toBe(false);
    drafts.put(a, '20');
    await nextTick();
    expect(wrapper.find('.save-bar').text()).toContain('1 materials not saved');
    drafts.editing = true;
    await nextTick();
    expect(wrapper.find('.save-bar').exists()).toBe(false);
    drafts.editing = false;
    expect(press('s', { metaKey: true }).defaultPrevented).toBe(true); // ⌘S saves
    await nextTick();
    expect(inventory.inventory).toEqual({ [a]: 20 });
    expect(wrapper.find('.save-bar').exists()).toBe(false);
  });

  it('a wrong number on a page without the board: Fix goes to the planner', async () => {
    const router = await open('/character');
    drafts.put(a, 'abc');
    await nextTick();
    expect(wrapper.text()).toContain('1 wrong number(s)');
    await wrapper.find('.ss-save').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/planner');
    expect(drafts.fixAt).toBe(a);
  });

  it('Cancel → Bring them back', async () => {
    await open('/');
    drafts.put(a, '20');
    await nextTick();
    await wrapper.find('.ss-cancel').trigger('click');
    expect(wrapper.text()).toContain('Discarded 1 typed amounts');
    await wrapper.find('button').trigger('click');
    expect(drafts.byId[a].text).toBe('20');
  });
});
