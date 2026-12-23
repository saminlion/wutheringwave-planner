import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

/**
 * What the Character and Weapon pages share: the name search (`/` focuses it, like the planner),
 * the list after filters + search, and which items already have a goal in the plan.
 *
 * - `items`   computed list of characters / weapons
 * - `passes`  (item) => boolean — the page's own filter logic (unchanged from the select version)
 * - `filters` ref of `{ key: 'all' | value }`
 * - `nameOf`  (item) => the name shown on the card (translated)
 * - `goals`   () => the planner's goals; hidden goals count as in the plan
 * - `blocked` () => true while a growth dialog owns the keyboard
 */
export function useCatalog({ type, items, passes, filters, nameOf, goals, blocked }) {
  const query = ref('');
  const searchEl = ref(null);

  const matchesQuery = (item) => {
    const q = query.value.trim().toLowerCase();
    if (!q) return true;
    return [nameOf(item), item.display_name].some((s) => String(s ?? '').toLowerCase().includes(q));
  };

  const shown = computed(() => items.value.filter((item) => passes(item) && matchesQuery(item)));
  const narrowed = computed(() => !!query.value.trim() || Object.values(filters.value).some((v) => v !== 'all'));

  const plannedIds = computed(() => new Set((goals() || []).filter((g) => g.type === type).map((g) => String(g.id))));
  const isPlanned = (item) => plannedIds.value.has(String(item.game_id));
  const plannedCount = computed(() => items.value.filter(isPlanned).length);

  const clear = () => {
    query.value = '';
    filters.value = Object.fromEntries(Object.keys(filters.value).map((k) => [k, 'all']));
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

  return { query, searchEl, shown, narrowed, isPlanned, plannedCount, clear };
}
