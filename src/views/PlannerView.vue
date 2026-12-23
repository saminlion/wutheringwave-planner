<template>
  <div class="pl" :style="{ '--pl-top': `${topH}px`, '--pl-head': `${headH}px` }">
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
      <input ref="searchEl" v-model="ui.query" class="search" type="search" :placeholder="tUI('planner.search')" :aria-label="tUI('planner.search_label')"
             @keydown.enter.prevent="board?.openFirst()" @keydown.esc="ui.query = ''" />
      <label class="check"><input v-model="ui.shortOnly" type="checkbox" /> {{ tUI('planner.short_only') }}</label>
      <button class="log-btn" @click="ui.showLog = !ui.showLog"><Icon name="history" :size="15" /> {{ tUI('planner.log.title_short') }}<span v-if="logCount" class="muted"> {{ logCount }}</span></button>
    </section>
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
        <img :src="focusGoal.icon" class="face" :class="focusGoal.type" alt="" /><span class="fc-name">{{ focusGoal.name }}</span><Icon name="x" :size="16" class="x" />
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

    <div v-if="toastText" class="pl-toast" :class="{ warn: toastWarn, mini: toastMini }" role="status">
      <span v-if="!toastMini" class="toast-msg">{{ toastWarn ? tUI('planner.toast.big_drop') + ' · ' : '' }}{{ toastText }}</span>
      <button v-if="undoDepth" class="undo-btn" @click="doUndo"><Icon name="undo" :size="15" /> {{ tUI('planner.undo') }} <kbd>{{ undoKey }}</kbd><span v-if="undoDepth > 1" class="muted"> ({{ undoDepth }})</span></button>
      <button v-if="!toastMini" class="toast-log" @click="ui.showLog = true">{{ tUI('planner.log.title_short') }}</button>
    </div>

    <ChangeLog v-if="ui.showLog" @close="ui.showLog = false" />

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
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, provide, reactive, ref, watch, nextTick } from 'vue';
import { toast } from 'vue3-toastify';
import { usePlannerStore } from '@/store/planner';
import { useInventoryStore } from '@/store/inventory';
import { useGameStore } from '@/store/game';
import { useUserProfileStore } from '@/store/userProfile';
import { useLocale } from '@/composables/useLocale';
import { useConfirm } from '@/composables/useConfirm';
import { usePlannerModel } from '@/composables/usePlannerModel';
import { partNeedsOf } from '@/services/materialHelper/substitutes';
import { getCharacterField } from '@/services/characterHelper';
import { getWeaponField } from '@/services/weaponHelper';
import Icon from '@/components/common/Icon.vue';
import GoalRail from '@/components/planner/GoalRail.vue';
import MaterialBoard from '@/components/planner/MaterialBoard.vue';
import EstimatePanel from '@/components/planner/EstimatePanel.vue';
import ChangeLog from '@/components/planner/ChangeLog.vue';
import WeaponDialog from '@/components/weapon/WeaponDialog.vue';
import logger from '@/utils/logger';
import '@/components/planner/planner.css';

const plannerStore = usePlannerStore();
const inventoryStore = useInventoryStore();
const gameStore = useGameStore();
const userProfileStore = useUserProfileStore();
const { tUI } = useLocale();
const { confirmDialog } = useConfirm();

const m = usePlannerModel();
const { fill } = m;
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const undoKey = isMac ? '⌘Z' : 'Ctrl+Z';

// Page state shared by the rail and the material board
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

// ── notices and undo ──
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
const doUndo = () => {
  const h = m.history.undo();
  if (!h) return;
  if (h.stale) { say(tUI('planner.toast.undo_stale')); return; }
  say(fill('planner.toast.undone', { label: h.label }));
  board.value?.afterUndo(h);
};

const board = ref(null);
const rail = ref(null);
const searchEl = ref(null);
provide('planner', m);
provide('plannerUi', { ui, focusGoal, say, doUndo, undoKey, openEdit: (key) => openDialog(key) });

// ── sticky offsets: the app header above, this page's head ──
const headEl = ref(null);
const topH = ref(0);
const headH = ref(0);
let ro = null;
onMounted(() => {
  const header = document.querySelector('.app-shell > header');
  // the app header only covers the page where it is sticky (on a phone it scrolls away)
  const measure = () => {
    topH.value = header && getComputedStyle(header).position === 'sticky' ? Math.round(header.getBoundingClientRect().height) : 0;
    headH.value = Math.round(headEl.value?.getBoundingClientRect().height || 0);
  };
  measure();
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(measure);
    if (header) ro.observe(header);
    if (headEl.value) ro.observe(headEl.value);
  }
});
onBeforeUnmount(() => ro?.disconnect());

const scrolledPastSearch = ref(false);
const onPageScroll = () => { scrolledPastSearch.value = window.scrollY > 160; };
const toSearch = () => { window.scrollTo(0, 0); searchEl.value?.focus(); };

const onKey = (e) => {
  if (dialogVisible.value) return; // the growth dialog owns the keyboard
  const t = e.target;
  const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName);
  if (e.key === 'Escape' && ui.showLog) { ui.showLog = false; return; }
  if (e.key === '/' && !typing) { e.preventDefault(); searchEl.value?.focus(); return; }
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
    // a box with an unsaved edit undoes its own text
    if (t.matches?.('.pl-editor input.ed-add') && t.value.trim()) return;
    if (t.matches?.('.pl-editor input.ed-total')) return;
    if (typing && !t.matches?.('.pl-editor input')) return;
    e.preventDefault();
    doUndo();
  }
};
onMounted(() => {
  window.addEventListener('keydown', onKey);
  window.addEventListener('scroll', onPageScroll, { passive: true });
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('scroll', onPageScroll);
});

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

// Part breakdown of one dialog tab, for substitutes limited to some upgrade parts
const tabPartNeeds = (type, tabType, materials, id) => {
  if (!m.hasOwnedSubstitute) return {};
  if (tabType === 'level') return partNeedsOf({ [`${type}.level`]: materials });
  const parts = { ...plannerStore.calculateMaterialParts(id, type) };
  delete parts[`${type}.level`];
  const split = partNeedsOf(parts);
  const matches = Object.entries(materials).every(([mid, qty]) => Object.values(split[String(mid)] || {}).reduce((s, n) => s + n, 0) === qty);
  return matches ? split : partNeedsOf({ [`${type}.skill`]: materials });
};

const stepLines = (validation) => [
  ...validation.craftSteps.map((s) => `\n• ${s.type === 'decomposition' ? tUI('final.crafting_decomp') : tUI('final.crafting_synth')} ${m.label(s.fromId)} ×${s.fromQty} → ${m.label(s.toId)} ×${s.toQty}`),
  ...validation.substitutesUsed.map((u) => `\n• ${m.label(u.substituteId)} ×${u.count} → ${m.label(u.materialId)} ×${u.covers}`),
].join('');

// Complete one tab (level or skills) from inside the dialog
const handleCompleteTab = async ({ tabType, materials, settingsUpdate }) => {
  const type = dialogType.value;
  const id = type === 'character' ? selectedCharacter.value?.game_id : selectedWeapon.value?.game_id;
  if (!id) return;
  const goal = m.allGoals.find((g) => g.key === `${type}_${id}`);
  const filtered = Object.fromEntries(Object.entries(materials || {}).filter(([k, v]) => k !== 'processed' && v > 0));
  if (!Object.keys(filtered).length) {
    toast.info(tUI('planner.tab.nothing'), { position: 'bottom-center', autoClose: 2000 });
    return;
  }
  const validation = m.validate(filtered, inventoryStore.inventory, tabPartNeeds(type, tabType, filtered, id));
  if (!validation.canComplete) {
    const lines = validation.shortages.map((s) => `  • ${s.materialName}: ${fill('planner.tab.need_more', { n: s.needed })}`).join('\n');
    toast.error(`${tUI('planner.tab.insufficient')}\n\n${lines}`, { position: 'top-center', autoClose: 5000 });
    return;
  }
  const tabLabel = tabType === 'level' ? tUI('planner.tab.level') : tUI('planner.tab.skills');
  const name = goal?.name || id;
  let message = fill('planner.tab.confirm', { tab: tabLabel, name });
  const steps = stepLines(validation);
  if (steps) message += `\n\n${tUI('planner.tab.crafting')}${steps}`;
  message += `\n\n${tUI('planner.tab.deducts')}`;
  if (!(await confirmDialog(message))) return;

  // the dialog's own edits so far are their own entry, then this one
  m.flushEdit(true);
  const after = m.paidStock(filtered, inventoryStore.inventory, validation);
  const deltas = m.diff(inventoryStore.inventory, after);
  const settings = type === 'character' ? plannerStore.characterSettings[id] : plannerStore.weaponSettings[id];
  const updated = { ...settings, ...settingsUpdate };
  const copy = (v) => JSON.parse(JSON.stringify(v));
  m.history.record(fill('planner.log.tab_complete', { tab: tabLabel, name }), {
    deltas,
    goalOp: { kind: 'tab', key: `${type}_${id}`, type, id, settings: copy(settings), after: copy(updated), materials: goal ? copy(goal.materials) : {}, isHidden: false },
    touch: [{ type, id }],
  });
  inventoryStore.inventory = after;
  inventoryStore.saveInventory(inventoryStore.currentGameId);
  if (type === 'character') plannerStore.updateCharacterSettings(id, updated);
  else plannerStore.updateWeaponSettings(id, updated);
  // the dialog keeps editing the store's settings object
  currentSettings.value = type === 'character' ? plannerStore.characterSettings[id] : plannerStore.weaponSettings[id];
  plannerStore.addGoal({ id, type, materials: plannerStore.calculateAllMaterials(id, type) });
  // the dialog's later edits are a new entry; this Complete is logged already
  m.restartEdit();
  logger.info(`${tabType} completed for ${type} ${id}`);
};

// Goals are recomputed in plannerStore.hydrate() too; this covers arriving here from another page
onMounted(() => {
  userProfileStore.hydrate();
  plannerStore.recalculateGoals();
  // stock or goals changed on another page since the last change here: ⌘Z would wipe that
  m.history.dropStale();
});
</script>
