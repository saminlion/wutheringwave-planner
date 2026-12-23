import { describe, it, expect, vi, beforeEach } from 'vitest';

/** What the user set on a page is still set after another page, a reload or a game switch. */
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
  globalThis.sessionStorage = new MemoryStorage();
});
vi.mock('@/store/game', async () => {
  const { reactive } = await import('vue');
  const store = reactive({ currentGameId: 'ww' });
  return { useGameStore: () => store };
});

import { useGameStore } from '@/store/game';
import { useViewState, VIEW_STATE_KEY } from '@/composables/useViewState';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); useGameStore().currentGameId = 'ww'; });

describe('useViewState', () => {
  it('kept on the device, or in the tab, under the page\'s name', () => {
    useViewState('planner', { shortOnly: false }).shortOnly = true;
    useViewState('planner', { query: '' }, { keep: 'tab' }).query = 'coin';
    expect(JSON.parse(localStorage.getItem(VIEW_STATE_KEY))).toEqual({ planner: { shortOnly: true } });
    expect(JSON.parse(sessionStorage.getItem(VIEW_STATE_KEY))).toEqual({ planner: { query: 'coin' } });
    expect(useViewState('planner', { shortOnly: false }).shortOnly).toBe(true);
    expect(useViewState('inventory', { shortOnly: false }).shortOnly).toBe(false);
  });

  it('per game: a switch puts that game\'s back and mixes nothing', () => {
    const view = useViewState('character', { query: '', filters: { element: 'all' } }, { keep: 'tab', perGame: true });
    view.query = 'a';
    view.filters.element = 'fire';
    useGameStore().currentGameId = 'endfield';
    expect(view).toEqual({ query: '', filters: { element: 'all' } });
    view.query = 'b';
    useGameStore().currentGameId = 'ww';
    expect(view).toEqual({ query: 'a', filters: { element: 'fire' } });
  });

  it('a broken or outdated save falls back to the defaults', () => {
    localStorage.setItem(VIEW_STATE_KEY, '{broken');
    expect(useViewState('planner', { shortOnly: false }).shortOnly).toBe(false);
    localStorage.setItem(VIEW_STATE_KEY, JSON.stringify({ planner: { shortOnly: 'yes', gone: 1 } }));
    expect(useViewState('planner', { shortOnly: false })).toEqual({ shortOnly: false });
  });
});
