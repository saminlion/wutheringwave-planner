import { computed, onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue';
import { useViewState } from '@/composables/useViewState';

/**
 * What the Character and Weapon pages share: the name search (`/` focuses it, like the planner),
 * the list after filters + search, and which items already have a goal in the plan.
 *
 * - `items`   computed list of characters / weapons
 * - `passes`  (item, filters) => boolean — the page's own filter logic (unchanged from the select version)
 * - `filterKeys` the page's filters; returned as `filters`, a ref of `{ key: 'all' | value }`. Like the
 *   search it is kept per game (useViewState): still set after another page or a reload
 * - `optionsOf` (key) => the options of a filter; a kept value the data no longer has goes back to all
 * - `nameOf`  (item) => the name shown on the card (translated)
 * - `goals`   () => the planner's goals; hidden goals count as in the plan
 * - `blocked` () => true while a growth dialog owns the keyboard
 */
export function useCatalog({ type, items, passes, filterKeys, optionsOf, nameOf, goals, blocked }) {
  const all = () => Object.fromEntries(filterKeys.map((k) => [k, 'all']));
  const view = useViewState(type, { query: '', filters: all() }, { keep: 'tab', perGame: true });
  const query = toRef(view, 'query');
  const filters = toRef(view, 'filters');
  watch(() => filterKeys.map((k) => (optionsOf(k) || []).map((o) => o.value).join()).join('|'), () => {
    const known = (k) => (optionsOf(k) || []).some((o) => String(o.value) === String(view.filters[k]));
    if (!filterKeys.every(known)) view.filters = Object.fromEntries(filterKeys.map((k) => [k, known(k) ? view.filters[k] : 'all']));
  }, { immediate: true });
  const searchEl = ref(null);

  const matchesQuery = (item) => {
    const q = query.value.trim().toLowerCase();
    if (!q) return true;
    return [nameOf(item), item.display_name].some((s) => String(s ?? '').toLowerCase().includes(q));
  };

  const shown = computed(() => items.value.filter((item) => passes(item, filters.value) && matchesQuery(item)));
  const narrowed = computed(() => !!query.value.trim() || Object.values(filters.value).some((v) => v !== 'all'));

  const plannedIds = computed(() => new Set((goals() || []).filter((g) => g.type === type).map((g) => String(g.id))));
  const isPlanned = (item) => plannedIds.value.has(String(item.game_id));
  const plannedCount = computed(() => items.value.filter(isPlanned).length);

  const clear = () => {
    query.value = '';
    filters.value = all();
  };

  const onKey = (e) => {
    if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || blocked()) return;
    const t = e.target;
    if (t && (t.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName))) return;
    e.preventDefault();
    searchEl.value?.focus();
  };
  onMounted(() => window.addEventListener('keydown', onKey));
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey));

  return { query, filters, searchEl, shown, narrowed, isPlanned, plannedCount, clear };
}
