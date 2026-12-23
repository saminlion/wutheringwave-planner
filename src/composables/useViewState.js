import { reactive, watch } from 'vue';
import { useGameStore } from '@/store/game';
import logger from '@/utils/logger';

/**
 * View state that is still there after going to another page and coming back.
 *
 * A page's own `ref` is gone the moment its route is left, so anything the user set on a page
 * (a checkbox, a filter, a search, an opened panel) belongs here instead:
 *
 *   const view = useViewState('planner', { shortOnly: false });          // kept on this device
 *   const place = useViewState('planner', { query: '' }, { keep: 'tab', perGame: true });
 *
 * - `keep: 'device'` (default) — how a page is shown: stays until changed (localStorage)
 * - `keep: 'tab'` — what was being looked at (search, filters, selected goal): survives other pages
 *   and a reload, a newly opened tab starts clean (sessionStorage)
 * - `perGame` — one set per game; a game switch puts that game's back
 *
 * Neither is cloud-synced: `gameplanner_view_state` is a DEVICE_KEYS entry. Only the keys in
 * `defaults`, with the type they have there, are read back (`null` takes anything).
 */
export const VIEW_STATE_KEY = 'gameplanner_view_state';

const storageOf = (keep) => {
  try {
    return keep === 'tab' ? globalThis.sessionStorage : globalThis.localStorage;
  } catch {
    return null; // storage blocked: the state just lives as long as the page
  }
};
const readAll = (keep) => {
  try {
    const all = JSON.parse(storageOf(keep)?.getItem(VIEW_STATE_KEY) || '{}');
    return all && typeof all === 'object' ? all : {};
  } catch {
    return {};
  }
};

export function useViewState(name, defaults, { keep = 'device', perGame = false } = {}) {
  const gameStore = perGame ? useGameStore() : null;
  const slotOf = (gameId) => (perGame ? `${name}:${gameId}` : name);
  let slot = slotOf(gameStore?.currentGameId);

  const load = () => {
    const saved = readAll(keep)[slot] || {};
    return Object.fromEntries(Object.entries(defaults).map(([k, d]) => {
      const usable = k in saved && (d === null || typeof saved[k] === typeof d);
      return [k, usable ? saved[k] : (d && typeof d === 'object' ? { ...d } : d)];
    }));
  };
  const state = reactive(load());

  // sync: a page can be left, or the game switched, right after the change
  let loading = false;
  watch(state, () => {
    if (loading) return;
    try {
      storageOf(keep)?.setItem(VIEW_STATE_KEY, JSON.stringify({ ...readAll(keep), [slot]: { ...state } }));
    } catch (error) {
      logger.warn('view state not saved', error);
    }
  }, { deep: true, flush: 'sync' });
  if (perGame) {
    watch(() => gameStore.currentGameId, (gameId) => {
      slot = slotOf(gameId);
      loading = true;
      Object.assign(state, load());
      loading = false;
    }, { flush: 'sync' });
  }
  return state;
}

export default useViewState;
