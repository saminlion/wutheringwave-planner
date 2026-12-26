<template>
  <!-- Every material of the game as tiles with what is owned — nothing about the plan (that is the
       Planner's). A click opens the editor, whose boxes hold the owned counts: type over one, Enter
       goes on to the next; Save applies them all. Every change is undoable and in the change log. -->
  <div class="pl inventory" :style="headStyle">
    <section ref="headEl" class="pl-head">
      <h1>{{ tUI('inventory.title') }}</h1>
      <span class="summary inv-summary">
        <span class="scope">{{ fill('inventory.summary.owned', { n: ownedKinds, total: totalKinds }) }}</span>
      </span>
      <span class="inv-hint">{{ tUI('inventory.hint') }}</span>
      <div class="spacer"></div>
      <input ref="searchEl" v-model="ui.query" class="search" type="search" :placeholder="searchHint(tUI('inventory.search'))" :aria-label="tUI('inventory.search_label')"
             @keydown.enter.prevent="board?.openFirst()" @keydown.esc="ui.query = ''" />
      <template v-if="hasVersions">
        <button class="log-btn fold-all" @click="setAllOpen(true)"><Icon name="chevronDown" :size="15" /> {{ tUI('inventory.expandAll') }}</button>
        <button class="log-btn fold-all" @click="setAllOpen(false)"><Icon name="chevronUp" :size="15" /> {{ tUI('inventory.collapseAll') }}</button>
      </template>
      <button class="log-btn" @click="ui.showLog = !ui.showLog"><Icon name="history" :size="15" /> {{ tUI('planner.log.title_short') }}<span v-if="page.logCount.value" class="muted"> {{ page.logCount.value }}</span></button>
    </section>

    <MaterialBoard ref="board" mode="inventory" :sections="sections" @fold="toggleFold" />
    <UndoToast />
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useInventoryStore } from '@/store/inventory';
import { usePlannerStore } from '@/store/planner';
import { useGameStore } from '@/store/game';
import { useLocale } from '@/composables/useLocale';
import { usePlannerModel } from '@/composables/usePlannerModel';
import { usePlannerPage } from '@/composables/usePlannerPage';
import { loadFromStorage, saveToStorage } from '@/utils/storage';
import { groupInventory, foldKey, isOpenByDefault, inventorySections } from '@/services/inventoryGroups';
import Icon from '@/components/common/Icon.vue';
import MaterialBoard from '@/components/planner/MaterialBoard.vue';
import UndoToast from '@/components/planner/UndoToast.vue';
import '@/components/planner/planner.css';
import { searchHint } from '@/utils/searchHint';

const { tUI } = useLocale();
const inventoryStore = useInventoryStore();
const plannerStore = usePlannerStore();
const gameStore = useGameStore();

const m = usePlannerModel();
const { fill } = m;
const board = ref(null);
const searchEl = ref(null);
const headEl = ref(null);
const { ui, page, headStyle } = usePlannerPage(m, { name: 'inventory', board, search: searchEl, head: headEl });

const materials = computed(() => Object.values(m.db).flatMap((category) => Object.values(category || {})).filter((mat) => mat?.game_id != null));
const groups = computed(() => groupInventory(materials.value));
/** Some category has versioned materials → expand / collapse all. */
const hasVersions = computed(() => groups.value.some((g) => g.versions.length));

/* Fold state per game: { [gameId]: { 'category::version': open } }. A view preference like
   timeline_prefs, so it is a device key and not cloud-synced. A fold the user never toggled
   follows isOpenByDefault (its category's newest version open), so a new patch shows up open. */
const FOLD_KEY = 'inventory_groups';
const foldState = ref(loadFromStorage(FOLD_KEY, null) || {});
const gameFolds = () => foldState.value[gameStore.currentGameId] || {};
const isOpen = (group, version) => {
  const saved = gameFolds()[foldKey(group.category, version)];
  return typeof saved === 'boolean' ? saved : isOpenByDefault(group, version);
};
const saveFolds = (folds) => {
  foldState.value = { ...foldState.value, [gameStore.currentGameId]: folds };
  saveToStorage(FOLD_KEY, foldState.value);
};
const toggleFold = (key) => {
  const [category, ...rest] = key.split('::');
  const group = groups.value.find((g) => g.category === category);
  if (!group) return;
  saveFolds({ ...gameFolds(), [key]: !isOpen(group, rest.join('::')) });
};
const setAllOpen = (open) => {
  const folds = {};
  groups.value.forEach((g) => g.versions.forEach((f) => { folds[foldKey(g.category, f.version)] = open; }));
  saveFolds(folds);
};

const versionLabel = (version) => fill('inventory.version', { version });
const sections = computed(() => inventorySections(groups.value, {
  label: m.label,
  catName: m.catName,
  sectionName: (cat) => m.sectionName(cat, m.db[cat]),
  isExp: m.isExp,
  versionLabel,
  isOpen,
}));

const totalKinds = computed(() => materials.value.length);
const ownedKinds = computed(() => materials.value.filter((mat) => (m.inventory[String(mat.game_id)] || 0) > 0).length);

onMounted(() => {
  inventoryStore.hydrate(gameStore.currentGameId);
  plannerStore.recalculateGoals();
  // stock or goals changed on another page since the last change: ⌘Z would wipe that
  m.history.dropStale();
});
</script>

<style>
.pl.inventory .inv-summary { padding: 0; background: none; border: 0; font-size: 13px; cursor: default; }
.pl.inventory .inv-hint { font-size: 13px; color: var(--ui-muted); }
/* the hint is the first to go, before the buttons wrap onto a second line */
@media (min-width: 701px) and (max-width: 1100px) { .pl.inventory .inv-hint { display: none; } }
@media (max-width: 700px) {
  .pl.inventory .pl-head { position: static; }
  .pl.inventory .pl-head .search { flex: 1 1 100%; width: 100%; height: 44px; }
  .pl.inventory .inv-summary { flex: none; width: auto; }
  .pl.inventory .pl-head .spacer { display: none; }
  /* each as wide as its words need: in equal thirds "Collapse all" took two lines */
  .pl.inventory .log-btn { flex: 1 1 auto; justify-content: center; height: 44px; white-space: nowrap; }
}
</style>
