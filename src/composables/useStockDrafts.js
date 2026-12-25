import { computed, ref } from 'vue';
import { useGameStore } from '@/store/game';
import { useInventoryStore } from '@/store/inventory';
import { useLocale } from '@/composables/useLocale';
import { usePlannerHistory } from '@/composables/usePlannerHistory';
import { parseAdd } from '@/services/inventoryInput';
import logger from '@/utils/logger';
import { fillText } from '@/utils/fillText';

/**
 * Stock numbers typed but not saved yet, for the whole app.
 *
 * Nothing typed in an editor touches the stock: it is kept here, material by material, until
 * **Save** applies all of it at once — one change, one line in the log, one undo. A mistake before
 * that is fixed by typing the box again; Cancel throws everything typed away (and can be taken back
 * for a few seconds).
 *
 * One text per material, in the planner's syntax (`parseAdd`): `20` = received, added to the stock;
 * `=70` = the new total, written by the Planner's boxes on Total and by the Inventory's (the owned count). So both pages
 * show the same unsaved numbers.
 *
 * Kept per game on this device (`gameplanner_stock_drafts`, a DEVICE_KEYS entry): leaving the page,
 * switching games or reloading neither loses nor applies it.
 */
export const DRAFTS_KEY = 'gameplanner_stock_drafts';
const DISCARD_MS = 10000;

const read = () => {
  try {
    const all = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '{}');
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
};
const texts = ref(null); // { [gameId]: { [materialId]: text } }, loaded on first use
const discarded = ref(null); // { gameId, texts } right after Cancel
let discardTimer = null;
/** An editor is open: it holds the Save button itself, so the floating bar steps aside. */
const editing = ref(false);
/** The newest save { seq, ids }: the board closes its editor on it. */
const saved = ref({ seq: 0, ids: [], label: '' });
/** A material whose number can't be saved: the board opens its editor there. */
const fixAt = ref(null);

/** Forget what is in memory (tests; the stored drafts stay). */
export const resetStockDrafts = () => {
  texts.value = null;
  discarded.value = null;
  clearTimeout(discardTimer);
  editing.value = false;
  saved.value = { seq: 0, ids: [], label: '' };
  fixAt.value = null;
};

export function useStockDrafts() {
  const gameStore = useGameStore();
  const inventoryStore = useInventoryStore();
  const history = usePlannerHistory();
  const { tUI, tMaterial } = useLocale();
  if (!texts.value) texts.value = read();

  const fill = (key, vars) => fillText(tUI(key), vars);
  const fmt = (n) => Number(n).toLocaleString('en-US');
  const labelOf = (id) => {
    for (const category of Object.values(gameStore.getData('materials') || {})) {
      const material = Object.values(category || {}).find((x) => String(x?.game_id) === id);
      if (material) return tMaterial(id, material.label || id);
    }
    return id;
  };

  const write = (gameId, mine) => {
    const next = { ...texts.value };
    if (Object.keys(mine).length) next[gameId] = mine; else delete next[gameId];
    texts.value = next;
    try {
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(next));
    } catch (error) {
      logger.warn('stock drafts not saved', error);
    }
  };
  const mine = computed(() => texts.value?.[gameStore.currentGameId] || {});
  const stockOf = (id) => Number(inventoryStore.inventory[id]) || 0;

  /** { [id]: { text, from, to, how: 'add'|'set', err } } */
  const byId = computed(() => Object.fromEntries(Object.entries(mine.value).map(([id, text]) => {
    const p = parseAdd(text);
    const from = stockOf(id);
    if (p.err) return [id, { id, text, from, to: null, how: null, err: p.err }];
    const set = 'set' in p;
    return [id, { id, text, from, to: set ? p.set : from + (p.n || 0), how: set ? 'set' : 'add', err: null }];
  })));
  const errors = computed(() => Object.values(byId.value).filter((d) => d.err));
  const changes = computed(() => Object.values(byId.value).filter((d) => !d.err && d.to !== d.from));
  /** How many materials hold something Save would act on (or refuse). */
  const count = computed(() => changes.value.length + errors.value.length);
  /** The stock as it will be after Save. */
  const stockAfterSave = computed(() => {
    const next = { ...inventoryStore.inventory };
    changes.value.forEach((d) => { if (d.to > 0) next[d.id] = d.to; else delete next[d.id]; });
    return next;
  });
  const lost = computed(() => (discarded.value?.gameId === gameStore.currentGameId ? Object.keys(discarded.value.texts).length : 0));

  /** What a box holds now; blank = nothing typed for this material. */
  const put = (id, text) => {
    const next = { ...mine.value };
    if (String(text ?? '').replace(/[,\s]/g, '')) next[id] = String(text); else delete next[id];
    write(gameStore.currentGameId, next);
  };
  /** The box was left: a lone "=" or a total equal to the stock is nothing to save. */
  const tidy = (id) => {
    const d = byId.value[id];
    if (d && ((!d.err && d.to === d.from) || d.text.replace(/[,\s]/g, '') === '=')) put(id, '');
  };

  /**
   * Apply everything typed as one change. All or nothing: with a number that can't be saved, nothing
   * is, and the editor opens on it. Returns true when the stock changed.
   */
  const save = () => {
    if (errors.value.length) { fixAt.value = errors.value[0].id; return false; }
    const list = changes.value;
    if (!list.length) { write(gameStore.currentGameId, {}); return false; }
    const [d] = list;
    const label = list.length > 1
      ? fill('planner.log.saved', { n: list.length })
      : d.how === 'add'
        ? fill('planner.log.add', { name: labelOf(d.id), n: fmt(d.to - d.from), from: fmt(d.from), to: fmt(d.to) })
        : fill('planner.log.set', { name: labelOf(d.id), from: fmt(d.from), to: fmt(d.to) });
    history.record(label, {
      materialId: list.length === 1 ? d.id : null,
      deltas: Object.fromEntries(list.map((c) => [c.id, c.to - c.from])),
      // an overwrite that drops a stock by more than half is the typical slip: flagged
      warn: list.some((c) => c.how === 'set' && c.from >= 20 && c.to < c.from / 2),
    });
    const next = stockAfterSave.value;
    write(gameStore.currentGameId, {});
    inventoryStore.inventory = next;
    inventoryStore.saveInventory(inventoryStore.currentGameId);
    discarded.value = null;
    saved.value = { seq: saved.value.seq + 1, ids: list.map((c) => c.id), label };
    return true;
  };

  const cancel = () => {
    if (!Object.keys(mine.value).length) return;
    discarded.value = { gameId: gameStore.currentGameId, texts: mine.value };
    clearTimeout(discardTimer);
    discardTimer = setTimeout(() => { discarded.value = null; }, DISCARD_MS);
    write(gameStore.currentGameId, {});
  };
  /** Cancel pressed by mistake: what was typed comes back (what was typed since wins). */
  const restore = () => {
    if (!lost.value) return;
    const back = { ...discarded.value.texts, ...mine.value };
    discarded.value = null;
    write(gameStore.currentGameId, back);
  };

  return { byId, errors, changes, count, stockAfterSave, lost, put, tidy, save, cancel, restore, editing, saved, fixAt };
}

export default useStockDrafts;
