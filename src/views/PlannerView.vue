<template>
  <div class="pl" :style="headStyle">
    <section ref="headEl" class="pl-head">
      <h1>{{ tUI('planner.title') }}</h1>
      <button class="summary" :aria-expanded="ui.breakdown" :disabled="!m.calcGoals.length" @click="ui.breakdown = !ui.breakdown">
        <span class="scope">{{ fill('planner.summary.scope', { n: m.calcGoals.length }) }}</span>
        <template v-if="m.calcGoals.length">
          <b v-for="p in m.totalEta" :key="p.icon" class="eta" :title="p.title"><Icon :name="p.icon" :size="14" />{{ p.text }}</b>
          <b v-if="!m.totalEta.length" class="eta ok"><Icon name="checkCircle" :size="14" />{{ tUI('planner.summary.nothing_to_farm') }}</b>
          <Icon :name="ui.breakdown ? 'chevronUp' : 'chevronDown'" :size="14" class="caret" />
        </template>
      </button>
      <div class="spacer"></div>
      <input ref="searchEl" v-model="ui.query" class="search" type="search" :placeholder="searchHint(tUI('planner.search'))" :aria-label="tUI('planner.search_label')"
             @keydown.enter.prevent="board?.openFirst()" @keydown.esc="ui.query = ''" />
      <label class="check"><input v-model="ui.shortOnly" type="checkbox" /> {{ tUI('planner.short_only') }}</label>
      <button class="log-btn" @click="ui.showLog = !ui.showLog"><Icon name="history" :size="15" /> {{ tUI('planner.log.title_short') }}<span v-if="logCount" class="muted"> {{ logCount }}</span></button>
    </section>
    <TaskChecklist v-if="tasks?.length" :key="gameStore.currentGameId" :game-id="gameStore.currentGameId" :tasks="tasks" />
    <EstimatePanel v-show="ui.breakdown" />

    <!-- phone: the goal list opens as a sheet; the focused goal stays visible next to it -->
    <div class="sheet-row">
      <button class="sheet-btn" @click="ui.sheet = true">
        <span>{{ fill('planner.rail.title', { n: m.goals.length }) }}</span>
        <span class="muted">· {{ fill('planner.rail.ready_count', { n: m.readyCount }) }}</span>
        <Icon name="chevronDown" :size="16" class="caret" />
      </button>
      <button v-if="scrolledPastSearch" class="find-btn" :aria-label="tUI('planner.search_label')" @click="toSearch"><Icon name="search" :size="18" /></button>
      <button v-if="focusGoal" class="focus-chip" @click="ui.focusKey = null">
        <img :src="focusGoal.icon" :data-name="focusGoal.name" class="face" :class="focusGoal.type" alt="" /><span class="fc-name">{{ focusGoal.name }}</span><Icon name="x" :size="16" class="x" />
      </button>
    </div>

    <div v-if="!m.allGoals.length" class="empty">
      <p>{{ tUI('planner.no_goals') }}</p>
      <p class="muted">{{ tUI('planner.no_goals_hint') }}</p>
      <div class="empty-links">
        <router-link to="/character" class="add-link"><Icon name="plus" :size="15" /> {{ tUI('planner.add_character') }}</router-link>
        <router-link to="/weapon" class="add-link"><Icon name="plus" :size="15" /> {{ tUI('planner.add_weapon') }}</router-link>
      </div>
    </div>
    <div v-else class="layout">
      <GoalRail ref="rail" />
      <MaterialBoard ref="board" />
    </div>

    <UndoToast />
  </div>

  <!-- outside .pl: planner.css sizes tiles and resets buttons for the board, not for a dialog -->
  <component
    :is="CharacterDialogComponent"
    v-if="dialogVisible && dialogType === 'character' && selectedCharacter && CharacterDialogComponent"
    :visible="dialogVisible"
    :character="selectedCharacter"
    :settings="currentSettings"
    :levelItems="characterLevelItems"
    :activeSkills="characterActiveSkills"
    :passiveSkills="characterPassiveSkills"
    @close="closeDialog"
    @updateCharacter="updateCharacter"
    @completeTab="handleCompleteTab"
  />
  <WeaponDialog v-if="dialogVisible && dialogType === 'weapon' && selectedWeapon" :visible="dialogVisible"
    :weapon="selectedWeapon" :settings="currentSettings" :levelItems="weaponLevelItems" @close="closeDialog"
    @updateweapon="updateWeapon" @completeTab="handleCompleteTab" />
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, nextTick } from 'vue';
import { usePlannerStore } from '@/store/planner';
import { useGameStore } from '@/store/game';
import { useUserProfileStore } from '@/store/userProfile';
import { useLocale } from '@/composables/useLocale';
import { usePlannerModel } from '@/composables/usePlannerModel';
import { useTabComplete } from '@/composables/useTabComplete';
import { useBeforeGameSwitch } from '@/composables/useGameSwitch';
import { useDialogKeys } from '@/composables/useDialogKeys';
import { getCharacterField } from '@/services/characterHelper';
import { getWeaponField } from '@/services/weaponHelper';
import Icon from '@/components/common/Icon.vue';
import GoalRail from '@/components/planner/GoalRail.vue';
import MaterialBoard from '@/components/planner/MaterialBoard.vue';
import TaskChecklist from '@/components/planner/TaskChecklist.vue';
import EstimatePanel from '@/components/planner/EstimatePanel.vue';
import UndoToast from '@/components/planner/UndoToast.vue';
import { usePlannerPage } from '@/composables/usePlannerPage';
import WeaponDialog from '@/components/weapon/WeaponDialog.vue';
import '@/components/planner/planner.css';
import { searchHint } from '@/utils/searchHint';

const plannerStore = usePlannerStore();
const gameStore = useGameStore();
const tasks = computed(() => gameStore.getData('tasks'));
const userProfileStore = useUserProfileStore();
const { tUI } = useLocale();

const m = usePlannerModel();
const { fill } = m;

const board = ref(null);
const rail = ref(null);
const searchEl = ref(null);
const headEl = ref(null);
// view state, the undo toast, ⌘Z and `/`, the sticky offsets (shared with the Inventory page)
const { ui, focusGoal, say, page, headStyle } = usePlannerPage(m, {
  board,
  search: searchEl,
  head: headEl,
  blocked: () => dialogVisible.value,
  openEdit: (key) => openDialog(key),
});
const logCount = page.logCount;

// A goal picked in the rail is let go by a click on nothing: the page's empty space, its title, the
// Planner link of the header. A click that closes the editor or a menu does only that.
const NOT_BLANK = '.goal, .fam, .focus-bar, .plan-panel, .est-panel, .pl-editor, .pl-log, .pl-toast, .done-menu, .dm-scrim, .ui-scrim, .Toastify, button, a, input, select, label, summary';
let busy = false;
const onDown = () => { busy = !!document.querySelector('.pl .pl-editor, .pl .done-menu, .pl .pl-log'); };
const onBlank = (e) => {
  if (!ui.focusKey || busy || dialogVisible.value || !e.target.closest) return;
  const here = e.target.closest('nav a.router-link-exact-active');
  if (!here && (e.target.closest(NOT_BLANK) || window.getSelection?.()?.toString())) return;
  ui.focusKey = null;
};
// capture: before anything the click changes takes its target out of the page
onMounted(() => { document.addEventListener('pointerdown', onDown, true); document.addEventListener('click', onBlank, true); });
onBeforeUnmount(() => { document.removeEventListener('pointerdown', onDown, true); document.removeEventListener('click', onBlank, true); });

const scrolledPastSearch = ref(false);
const onPageScroll = () => { scrolledPastSearch.value = window.scrollY > 160; };
const toSearch = () => { window.scrollTo(0, 0); searchEl.value?.focus(); };

onMounted(() => window.addEventListener('scroll', onPageScroll, { passive: true }));
onBeforeUnmount(() => window.removeEventListener('scroll', onPageScroll));

// ── the game's own growth dialog (level, skills, passives… + MAX) ──
const CharacterDialogComponent = computed(() => gameStore.getComponent('CharacterDialog'));
const characterLevelItems = computed(() => gameStore.formFields?.characterLevelItems || []);
const characterActiveSkills = computed(() => gameStore.formFields?.characterActiveSkills || []);
const characterPassiveSkills = computed(() => gameStore.formFields?.characterPassiveSkills || []);
const weaponLevelItems = computed(() => gameStore.formFields?.weaponLevelItems || []);
const dialogVisible = ref(false);
const dialogType = ref(null);
const selectedCharacter = ref(null);
const selectedWeapon = ref(null);
const currentSettings = ref(null);

const openDialog = (key) => {
  const goal = m.allGoals.find((g) => g.key === key);
  if (!goal) return;
  if (goal.type === 'character') {
    dialogType.value = 'character';
    selectedWeapon.value = null;
    selectedCharacter.value = getCharacterField(goal.id);
    currentSettings.value = selectedCharacter.value ? plannerStore.characterSettings[selectedCharacter.value.game_id] : null;
  } else {
    dialogType.value = 'weapon';
    selectedCharacter.value = null;
    selectedWeapon.value = getWeaponField(goal.id);
    currentSettings.value = selectedWeapon.value ? plannerStore.weaponSettings[selectedWeapon.value.game_id] : null;
  }
  if (!currentSettings.value) return;
  m.beginEdit(key);
  dialogVisible.value = true;
};
const closeDialog = () => {
  dialogVisible.value = false;
  m.flushEdit();
  nextTick(() => rail.value?.focusList());
};
// a game switch with the dialog open: its edits are logged in the game they were made in
useBeforeGameSwitch(() => { if (dialogVisible.value) closeDialog(); });
useDialogKeys(dialogVisible, closeDialog);
const updateCharacter = () => {
  if (!selectedCharacter.value) return;
  const id = selectedCharacter.value.game_id;
  plannerStore.updateCharacterSettings(id, currentSettings.value);
  plannerStore.addGoal({ id, type: 'character', materials: plannerStore.calculateAllMaterials(id, 'character') });
};
const updateWeapon = () => {
  if (!selectedWeapon.value) return;
  const id = selectedWeapon.value.game_id;
  plannerStore.updateWeaponSettings(id, currentSettings.value);
  plannerStore.addGoal({ id, type: 'weapon', materials: plannerStore.calculateAllMaterials(id, 'weapon') });
};

// Complete one tab (level or skills) from inside the dialog — shared with Character / Weapon
const handleCompleteTab = useTabComplete(m, {
  target: () => {
    const subject = dialogType.value === 'character' ? selectedCharacter.value : selectedWeapon.value;
    return subject ? { type: dialogType.value, id: subject.game_id } : null;
  },
  // the dialog keeps editing the store's settings object
  onSettings: (settings) => { currentSettings.value = settings; },
});

// Goals are recomputed in plannerStore.hydrate() too; this covers arriving here from another page
onMounted(() => {
  userProfileStore.hydrate();
  plannerStore.recalculateGoals();
  // stock or goals changed on another page since the last change here: ⌘Z would wipe that
  m.history.dropStale();
});
</script>
