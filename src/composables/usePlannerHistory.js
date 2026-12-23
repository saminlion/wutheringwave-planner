import { ref, watch } from 'vue';
import { usePlannerStore } from '@/store/planner';
import { useInventoryStore } from '@/store/inventory';
import { useGameStore } from '@/store/game';
import logger from '@/utils/logger';

/**
 * Undo and the change log of the planner page.
 *
 * Every change the page makes (a received amount, an overwrite, a reorder, a delete, a hide,
 * a Complete, an edit in the growth dialog, opening boxes) goes through `record()` *before* it
 * is applied. Two things are kept:
 *
 * - `stack` — snapshots of the state before each change (inventory, goals, and the settings of
 *   the goal the change touches), newest last, at most MAX_UNDO. ⌘Z / Ctrl+Z pops one and puts
 *   that state back, whatever kind of change it was. In memory only. Each one also keeps a
 *   fingerprint of the state right after its change: if the stores no longer match it (stock or
 *   goals changed on another page, or another game's page, in between), putting the snapshot back
 *   would wipe those changes, so the stack is dropped instead (`dropStale`) and the log's
 *   per-entry Undo, which applies only that entry's difference, is what is left.
 *   An undone change goes onto `redos` with the state it had left, so an undo pressed by mistake
 *   can be taken back (`redo`) until the next change.
 * - `log` — what changed, newest first, at most MAX_LOG, kept in localStorage per game
 *   (`gameplanner_planner_log_<gameId>`, cloud-synced like the data it describes). Each entry
 *   carries its stock difference (`deltas`) and its goal change (`goalOp`), so one entry can be
 *   reverted later on its own without touching the edits made after it.
 */

const MAX_UNDO = 100;
const MAX_LOG = 200;
export const LOG_KEY_PREFIX = 'gameplanner_planner_log_';

const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
// JSON with sorted keys and undefined left out, so equal state always gives the same string
const stableJson = (value) => {
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : stableJson(v))).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
};
const settingsKey = (type, id) => `${type}:${id}`;

// One history per game, shared by every user of the composable on the page
const stacks = {};
const redos = {}; // undone changes, newest last: { item, state, base }
const dropped = {}; // games whose stack dropStale() threw away, until the next change
const logs = ref({});
const version = ref(0); // bumps on every change, so computeds that read the stack update

const loadLog = (gameId) => {
  if (!gameId || logs.value[gameId]) return;
  try {
    const raw = localStorage.getItem(LOG_KEY_PREFIX + gameId);
    const list = raw ? JSON.parse(raw) : [];
    logs.value = { ...logs.value, [gameId]: Array.isArray(list) ? list : [] };
  } catch (error) {
    logger.warn('planner log unreadable, starting a new one', error);
    logs.value = { ...logs.value, [gameId]: [] };
  }
};

/** Forget the in-memory undo stacks and the loaded logs (tests; the stored logs stay). */
export const resetPlannerHistory = () => {
  Object.keys(stacks).forEach((k) => { delete stacks[k]; });
  Object.keys(redos).forEach((k) => { delete redos[k]; });
  Object.keys(dropped).forEach((k) => { delete dropped[k]; });
  logs.value = {};
  version.value += 1;
};

const saveLog = (gameId) => {
  try {
    localStorage.setItem(LOG_KEY_PREFIX + gameId, JSON.stringify(logs.value[gameId] || []));
  } catch (error) {
    logger.warn('planner log not saved', error);
  }
};

export function usePlannerHistory() {
  const plannerStore = usePlannerStore();
  const inventoryStore = useInventoryStore();
  const gameStore = useGameStore();
  const gameId = () => gameStore.currentGameId;

  loadLog(gameId());
  watch(() => gameStore.currentGameId, (id) => { loadLog(id); version.value += 1; });

  const stackOf = () => (stacks[gameId()] ||= []);
  const redoOf = () => (redos[gameId()] ||= []);
  const logOf = () => logs.value[gameId()] || [];
  const nextSeq = () => Math.max(0, ...logOf().map((e) => e.seq || 0), ...stackOf().map((s) => s.seq || 0)) + 1;

  /** Everything a snapshot can put back, as one string (a stock of 0 counts as none). */
  const fingerprint = () => {
    const inventory = {};
    Object.entries(inventoryStore.inventory || {}).forEach(([id, n]) => { if (Number(n)) inventory[id] = Number(n); });
    return stableJson({ inventory, goals: plannerStore.goals, characters: plannerStore.characterSettings, weapons: plannerStore.weaponSettings });
  };

  /** The state before a change: inventory, goals, and the settings of the goals it touches. */
  const snapshot = (touch = []) => {
    const settings = {};
    touch.forEach(({ type, id }) => {
      const all = type === 'character' ? plannerStore.characterSettings : plannerStore.weaponSettings;
      settings[settingsKey(type, id)] = clone(all[id]);
    });
    return { inventory: { ...inventoryStore.inventory }, goals: clone(plannerStore.goals), settings };
  };

  const patchLog = (seq, patch) => {
    const id = gameId();
    logs.value = { ...logs.value, [id]: logOf().map((e) => (e.seq === seq ? { ...e, ...patch } : e)) };
    saveLog(id);
  };

  /**
   * Remember the state before a change. Call it, then apply the change.
   * @param {string} label  what the change is, as the toast and the log show it
   * @param {Object} opts
   * @param {string} [opts.materialId]  the one material it changed (the editor offers undo on that row)
   * @param {Object} [opts.deltas]      { materialId: change } of the stock
   * @param {Object} [opts.goalOp]      the goal change, for reverting the entry later
   * @param {Array}  [opts.touch]       [{ type, id }] goals whose settings it changes
   * @param {Object} [opts.before]      a snapshot taken earlier (an edit session records on close)
   * @param {boolean} [opts.warn]       a likely slip (an overwrite that dropped the stock a lot)
   */
  const record = (label, { materialId = null, deltas = {}, goalOp = null, touch = [], before = null, warn = false, revertOf = null } = {}) => {
    const id = gameId();
    const seq = nextSeq();
    const stack = stackOf();
    delete dropped[id];
    redoOf().length = 0; // a new change: what was undone before it can't be put on top of it
    // the change before this one ended where this one starts (two changes can be recorded in
    // one go, before the first one's fingerprint below was taken)
    const prev = stack[stack.length - 1];
    if (prev && prev.after == null && !before) prev.after = fingerprint();
    const item = { seq, label, materialId, warn, revertOf, state: before || snapshot(touch), after: null };
    stack.push(item);
    if (stack.length > MAX_UNDO) stack.shift();
    // callers apply the change right after record() (an edit session already has): take the
    // state it left once that code has run
    queueMicrotask(() => { if (item.after == null) item.after = fingerprint(); });
    const entry = { seq, time: new Date().toISOString(), label, materialId, deltas, goalOp, revertOf, reverted: false, undone: false, warn };
    logs.value = { ...logs.value, [id]: [entry, ...logOf()].slice(0, MAX_LOG) };
    saveLog(id);
    version.value += 1;
    return seq;
  };

  const restoreSettings = (settings) => {
    Object.entries(settings || {}).forEach(([key, value]) => {
      const [type, ...rest] = key.split(':');
      const id = rest.join(':');
      const field = type === 'character' ? 'characterSettings' : 'weaponSettings';
      const next = { ...plannerStore[field] };
      if (value === undefined) delete next[id];
      else next[id] = clone(value);
      plannerStore[field] = next;
    });
    if (Object.keys(settings || {}).length) plannerStore.saveSettings(plannerStore.currentGameId);
  };

  const restore = (state) => {
    inventoryStore.inventory = { ...state.inventory };
    inventoryStore.saveInventory(inventoryStore.currentGameId);
    plannerStore.goals = clone(state.goals);
    plannerStore.saveGoals(plannerStore.currentGameId);
    restoreSettings(state.settings);
  };

  /**
   * Drop the undo stack when the stores changed since its newest change without going through
   * here (another page edited the stock or the goals). Returns true when it did.
   */
  const dropStale = () => {
    const undone = redoOf();
    if (undone.length && undone[undone.length - 1].base !== fingerprint()) { undone.length = 0; version.value += 1; }
    const stack = stackOf();
    const last = stack[stack.length - 1];
    if (!last || last.after == null || last.after === fingerprint()) return false;
    stack.length = 0;
    dropped[gameId()] = true;
    version.value += 1;
    return true;
  };

  /**
   * Put back the state before the newest change. Returns that change, null when there is none,
   * or { stale: true } when the state changed elsewhere since and the stack was dropped (now or
   * on mount — ⌘Z then says why it does nothing).
   */
  const undo = () => {
    if (dropStale()) return { stale: true };
    const stack = stackOf();
    const top = stack.pop();
    if (!top) return dropped[gameId()] ? { stale: true } : null;
    const touched = Object.keys(top.state.settings || {}).map((key) => {
      const [type, ...rest] = key.split(':');
      return { type, id: rest.join(':') };
    });
    const state = snapshot(touched);
    restore(top.state);
    redoOf().push({ item: top, state, base: fingerprint() });
    patchLog(top.seq, { undone: true });
    if (top.revertOf) patchLog(top.revertOf, { reverted: false });
    version.value += 1;
    return top;
  };

  /**
   * Take back the newest undo: the change it removed is applied again, with its log entry.
   * Returns that change, null when nothing was undone, or { stale: true } when the state changed
   * since the undo.
   */
  const redo = () => {
    const undone = redoOf();
    if (!undone.length) return null;
    if (undone[undone.length - 1].base !== fingerprint()) { undone.length = 0; version.value += 1; return { stale: true }; }
    const { item, state } = undone.pop();
    restore(state);
    stackOf().push(item);
    patchLog(item.seq, { undone: false });
    if (item.revertOf) patchLog(item.revertOf, { reverted: true });
    version.value += 1;
    return item;
  };

  const top = () => {
    void version.value; // a dependency for the computeds that read it
    const stack = stackOf();
    return stack[stack.length - 1] || null;
  };
  const depth = () => {
    void version.value;
    return stackOf().length;
  };
  const redoDepth = () => {
    void version.value;
    return redoOf().length;
  };
  /** The change redo() would put back. */
  const redoTop = () => {
    void version.value;
    const undone = redoOf();
    return undone[undone.length - 1]?.item || null;
  };
  const log = () => {
    void version.value;
    return logOf();
  };

  /**
   * Revert one log entry: its stock difference applied backwards (a stock already spent below
   * it stops at 0 and is reported) and its goal change undone. Recorded itself, so ⌘Z takes
   * the revert back.
   * @param {number} seq
   * @param {(op) => { goals?: Array, settings?: Object }} undoGoalOp  page-specific goal undo
   * @returns {{ entry, clamped: string[] } | null}
   */
  const revert = (seq, undoGoalOp, labelOf) => {
    const entry = logOf().find((e) => e.seq === seq);
    if (!entry || entry.reverted || entry.undone || entry.revertOf) return null;
    const next = { ...inventoryStore.inventory };
    const deltas = {};
    const clamped = [];
    Object.entries(entry.deltas || {}).forEach(([id, d]) => {
      const cur = Number(next[id]) || 0;
      if (cur - d < 0) clamped.push(id);
      const value = Math.max(0, cur - d);
      if (value > 0) next[id] = value; else delete next[id];
      if (value !== cur) deltas[id] = value - cur;
    });
    const goalChange = entry.goalOp ? undoGoalOp(entry.goalOp) : null;
    const touch = goalChange?.touch || [];
    record(labelOf(entry), { materialId: entry.materialId, deltas, revertOf: seq, touch });
    inventoryStore.inventory = next;
    inventoryStore.saveInventory(inventoryStore.currentGameId);
    if (goalChange?.apply) goalChange.apply();
    patchLog(seq, { reverted: true });
    version.value += 1;
    return { entry, clamped };
  };

  return { record, undo, redo, dropStale, revert, top, depth, redoDepth, redoTop, log, snapshot, version };
}

export default usePlannerHistory;
