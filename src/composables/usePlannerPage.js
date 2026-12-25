import { computed, onBeforeUnmount, onMounted, provide, reactive, ref, toRefs, watch } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { useViewState } from '@/composables/useViewState';

/**
 * What a page built on the planner model shares (the Planner and the Inventory): its view state,
 * the notice + undo / redo toast, ⌘Z / ⇧⌘Z, `/` for search and the change log. Provides `planner` (the model)
 * and `plannerUi` (this) to the board, the editor, the rail and the toast.
 *
 * @param {Object} m  usePlannerModel()
 * @param {Object} opts
 * @param {string} [opts.name]  the page's name: its view state is kept under it (useViewState)
 * @param {import('vue').Ref} [opts.board]   the MaterialBoard, told about an undo
 * @param {import('vue').Ref} [opts.search]  the page's search box, for `/`
 * @param {() => boolean} [opts.blocked]     a dialog owns the keyboard
 * @param {(key: string) => void} [opts.openEdit]  open a goal's growth dialog (Planner only)
 * @param {import('vue').Ref} [opts.head]    the page's sticky head: headStyle gives the rail,
 *   the board and the log their offsets under the app header and it
 */
export function usePlannerPage(m, { name = 'planner', board = ref(null), search = ref(null), blocked = () => false, openEdit = () => {}, head = ref(null) } = {}) {
  const { tUI } = useLocale();
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  const undoKey = isMac ? '⌘Z' : 'Ctrl+Z';
  const redoKey = isMac ? '⇧⌘Z' : 'Ctrl+Y';

  // how the page is shown: stays until changed
  const view = useViewState(name, { shortOnly: false, compact: false, breakdown: false, craftOpen: false, hiddenOpen: false });
  // what was being looked at, per game: still there after another page or a reload
  const place = useViewState(name, { query: '' }, { keep: 'tab', perGame: true });
  // the editor's switch: what its boxes take (`add` = received, `set` = the total), for every card
  const entry = useViewState(name, { editCol: 'add' }, { keep: 'tab' });
  const ui = reactive({
    ...toRefs(view),
    ...toRefs(entry),
    ...toRefs(place),
    // the goal whose materials are shown alone: a light selection, let go by a click elsewhere or
    // by leaving the page
    focusKey: null,
    sheet: false, // phone: the goal list sheet
    showLog: false,
  });
  const focusGoal = computed(() => m.goals.find((g) => g.key === ui.focusKey && g.exists) || null);
  watch(() => m.goals.map((g) => g.key).join(), () => { if (ui.focusKey && !focusGoal.value) ui.focusKey = null; });

  // A notice belongs to the state it describes (the seq of the newest change); the next change hides it.
  const notice = ref(null);
  const topSeq = () => m.history.top()?.seq ?? 0;
  const say = (text) => { notice.value = { text, seq: topSeq() }; showToast(); };
  const noticeLive = computed(() => !!notice.value && notice.value.seq === topSeq());
  const lastLabel = computed(() => m.history.top()?.label || '');
  const toastText = computed(() => (noticeLive.value ? notice.value.text : lastLabel.value));
  const toastWarn = computed(() => !noticeLive.value && !!m.history.top()?.warn);
  const undoDepth = computed(() => m.history.depth());
  const redoDepth = computed(() => m.history.redoDepth());
  const logCount = computed(() => m.history.log().length);
  // The toast tells what just happened and goes away; what it offers stays in the log and on the keys
  const toastOpen = ref(false);
  let toastTimer = null;
  const showToast = () => { toastOpen.value = true; restartToast(); };
  const holdToast = () => clearTimeout(toastTimer); // the cursor moves on it, or it has the focus: it stays
  const restartToast = () => { clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastOpen.value = false; }, 8000); };
  watch(topSeq, showToast);
  onBeforeUnmount(() => clearTimeout(toastTimer));
  // the last resort: a number typed wrong is typed again, and only what was saved is undone here
  const doUndo = () => {
    if (m.unsavedNote()) { say(m.unsavedNote()); return; }
    const h = m.history.undo();
    if (!h) return;
    if (h.stale) { say(tUI('planner.toast.undo_stale')); return; }
    say(m.fill('planner.toast.undone', { label: h.label }));
    board.value?.afterUndo(h);
  };
  /** An undo pressed by mistake: the change it took away comes back. */
  const doRedo = () => {
    if (m.unsavedNote()) { say(m.unsavedNote()); return; }
    const h = m.history.redo();
    if (!h) return;
    if (h.stale) { say(tUI('planner.toast.redo_stale')); return; }
    say(m.fill('planner.toast.redone', { label: h.label }));
    board.value?.afterUndo(h);
  };

  const onKey = (e) => {
    if (blocked()) return; // a growth dialog owns the keyboard
    const t = e.target;
    const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName);
    if (e.key === 'Escape' && ui.showLog) { ui.showLog = false; return; }
    if (e.key === '/' && !typing) { e.preventDefault(); search.value?.focus(); return; }
    const key = e.key.toLowerCase();
    const mod = e.metaKey || e.ctrlKey;
    const redoing = mod && ((e.shiftKey && key === 'z') || (e.ctrlKey && key === 'y'));
    if (redoing || (mod && key === 'z')) {
      if (typing) return; // the text of the box
      e.preventDefault();
      if (redoing) doRedo(); else doUndo();
    }
  };
  onMounted(() => window.addEventListener('keydown', onKey));
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey));

  // ── sticky offsets: the app header above (only where it is sticky — on a phone it scrolls away), the page head ──
  const topH = ref(0);
  const headH = ref(0);
  let ro = null;
  onMounted(() => {
    const header = document.querySelector('.app-shell > header');
    const measure = () => {
      topH.value = header && getComputedStyle(header).position === 'sticky' ? Math.round(header.getBoundingClientRect().height) : 0;
      headH.value = Math.round(head.value?.getBoundingClientRect().height || 0);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      if (header) ro.observe(header);
      if (head.value) ro.observe(head.value);
    }
  });
  onBeforeUnmount(() => ro?.disconnect());
  const headStyle = computed(() => ({ '--pl-top': `${topH.value}px`, '--pl-head': `${headH.value}px` }));

  // a plain object of refs: the components destructure it (`const { focusGoal } = inject(…)` → focusGoal.value)
  const page = { ui, focusGoal, say, doUndo, doRedo, undoKey, redoKey, openEdit, toastText, toastWarn, toastOpen, noticeLive, holdToast, restartToast, undoDepth, redoDepth, logCount };
  provide('planner', m);
  provide('plannerUi', page);
  return { ui, focusGoal, say, doUndo, undoKey, page, headStyle };
}

export default usePlannerPage;
