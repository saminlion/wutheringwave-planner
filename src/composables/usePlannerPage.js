import { computed, onBeforeUnmount, onMounted, provide, reactive, ref, watch } from 'vue';
import { useLocale } from '@/composables/useLocale';

/**
 * What a page built on the planner model shares (the Planner and the Inventory): its view state,
 * the notice + undo toast, ⌘Z, `/` for search and the change log. Provides `planner` (the model)
 * and `plannerUi` (this) to the board, the editor, the rail and the toast.
 *
 * @param {Object} m  usePlannerModel()
 * @param {Object} opts
 * @param {import('vue').Ref} [opts.board]   the MaterialBoard, told about an undo
 * @param {import('vue').Ref} [opts.search]  the page's search box, for `/`
 * @param {() => boolean} [opts.blocked]     a dialog owns the keyboard
 * @param {(key: string) => void} [opts.openEdit]  open a goal's growth dialog (Planner only)
 * @param {import('vue').Ref} [opts.head]    the page's sticky head: headStyle gives the rail,
 *   the board and the log their offsets under the app header and it
 */
export function usePlannerPage(m, { board = ref(null), search = ref(null), blocked = () => false, openEdit = () => {}, head = ref(null) } = {}) {
  const { tUI } = useLocale();
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  const undoKey = isMac ? '⌘Z' : 'Ctrl+Z';

  const ui = reactive({
    focusKey: null, // the goal whose materials are shown alone
    query: '',
    shortOnly: false,
    compact: false,
    sheet: false, // phone: the goal list sheet
    breakdown: false,
    showLog: false,
  });
  const focusGoal = computed(() => m.goals.find((g) => g.key === ui.focusKey && g.exists) || null);
  watch(() => m.goals.map((g) => g.key).join(), () => { if (ui.focusKey && !focusGoal.value) ui.focusKey = null; });

  // A notice belongs to the state it describes (the seq of the newest change); the next change hides it.
  const notice = ref(null);
  const topSeq = () => m.history.top()?.seq ?? 0;
  const say = (text) => { notice.value = { text, seq: topSeq() }; };
  const noticeLive = computed(() => !!notice.value && notice.value.seq === topSeq());
  const lastLabel = computed(() => m.history.top()?.label || '');
  const toastText = computed(() => (noticeLive.value ? notice.value.text : lastLabel.value));
  const toastWarn = computed(() => !noticeLive.value && !!m.history.top()?.warn);
  const undoDepth = computed(() => m.history.depth());
  const logCount = computed(() => m.history.log().length);
  const toastMini = ref(false);
  let miniTimer = null;
  watch(topSeq, () => { toastMini.value = false; clearTimeout(miniTimer); miniTimer = setTimeout(() => { toastMini.value = true; }, 8000); });
  onBeforeUnmount(() => clearTimeout(miniTimer));
  const doUndo = () => {
    const h = m.history.undo();
    if (!h) return;
    if (h.stale) { say(tUI('planner.toast.undo_stale')); return; }
    say(m.fill('planner.toast.undone', { label: h.label }));
    board.value?.afterUndo(h);
  };

  const onKey = (e) => {
    if (blocked()) return; // a growth dialog owns the keyboard
    const t = e.target;
    const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName);
    if (e.key === 'Escape' && ui.showLog) { ui.showLog = false; return; }
    if (e.key === '/' && !typing) { e.preventDefault(); search.value?.focus(); return; }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      // a box with an unsaved edit undoes its own text
      if (t.matches?.('.pl-editor input.ed-add') && t.value.trim()) return;
      if (t.matches?.('.pl-editor input.ed-total')) return;
      if (typing && !t.matches?.('.pl-editor input')) return;
      e.preventDefault();
      doUndo();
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
  const page = { ui, focusGoal, say, doUndo, undoKey, openEdit, toastText, toastWarn, toastMini, undoDepth, logCount };
  provide('planner', m);
  provide('plannerUi', page);
  return { ui, focusGoal, say, doUndo, undoKey, page, headStyle };
}

export default usePlannerPage;
