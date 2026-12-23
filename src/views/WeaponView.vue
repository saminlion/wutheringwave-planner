<template>
  <div class="ui ui-page cat">
    <PageHead :title="tUI('weapon.title')">
      <span class="sub num">{{ narrowed ? fill('weapon.count_filtered', { shown: filteredweapons.length, n: weapons.length }) : fill('weapon.count', { n: weapons.length }) }}</span>
      <span v-if="plannedCount" class="ui-badge planned-sum"><Icon name="check" :size="13" :stroke="2.5" />{{ fill('weapon.in_plan_count', { n: plannedCount }) }}</span>
      <template #actions>
        <input ref="searchEl" v-model="query" class="ui-search" type="search" :placeholder="searchHint(tUI('weapon.search'))" :aria-label="tUI('weapon.search_label')"
               @keydown.enter.prevent="openFirst" @keydown.esc="query = ''" />
      </template>
    </PageHead>

    <div class="cat-filters">
      <FilterChips v-if="filterOptions.weaponTypes?.length > 1" v-model="filters.type" name="type" :label="tUI('weapon.type')"
                   :options="filterOptions.weaponTypes" />
      <FilterChips v-if="filterOptions.weaponRarities?.length > 1" v-model="filters.rarity" name="rarity" :label="tUI('weapon.rarity')"
                   :options="filterOptions.weaponRarities" star />
    </div>

    <div v-if="filteredweapons.length" class="cat-grid">
      <CatalogCard v-for="weapon in filteredweapons" :key="weapon.game_id" class="weapon-card"
                   :name="nameOf(weapon)" :icon="weapon.icon" :art="getGradientStyle(weapon)"
                   :planned="isPlanned(weapon)" :planned-label="tUI('weapon.in_plan')" @click="openDialog(weapon)" />
    </div>
    <div v-else class="ui-empty">
      <p>{{ tUI('weapon.no_match') }}</p>
      <button v-if="narrowed" type="button" class="ui-btn" @click="clear">{{ tUI('common.clear_filters') }}</button>
    </div>

    <WeaponDialog v-if="dialogVisible && selectedweapon" :visible="dialogVisible" :weapon="selectedweapon"
      :settings="currentSettings" :levelItems="weaponLevelItems"
      @close="closeDialog" @updateweapon="updateweapon" @completeTab="handleCompleteTab" />
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { toast } from 'vue3-toastify';
import { usePlannerStore } from '../store/planner';
import { useGameStore } from '@/store/game';
import { setGradientStyle } from '../services/utils';
import WeaponDialog from '../components/weapon/WeaponDialog.vue';
import { useLocale } from '@/composables/useLocale';
import { usePlannerModel } from '@/composables/usePlannerModel';
import { useTabComplete } from '@/composables/useTabComplete';
import { useBeforeGameSwitch } from '@/composables/useGameSwitch';
import { useDialogKeys } from '@/composables/useDialogKeys';
import PageHead from '@/components/common/PageHead.vue';
import Icon from '@/components/common/Icon.vue';
import FilterChips from '@/components/catalog/FilterChips.vue';
import CatalogCard from '@/components/catalog/CatalogCard.vue';
import { useCatalog } from '@/components/catalog/useCatalog';
import '@/components/catalog/catalog.css';
import logger from '@/utils/logger';
import { fillText } from '@/utils/fillText';
import { searchHint } from '@/utils/searchHint';

const { tWeapon, tUI } = useLocale();
const fill = (key, vars = {}) => fillText(tUI(key), vars);

const plannerStore = usePlannerStore();
const gameStore = useGameStore();

// 현재 게임의 무기 데이터 (반응형)
const weapons = computed(() => {
  const data = gameStore.getData('weapons');
  if (!data) return [];
  return Object.values(data).filter(entry => !entry._comment);
});

// 현재 게임의 필터 옵션 (반응형)
const filterOptions = computed(() => gameStore.filters || {
  weaponTypes: [{ value: 'all', label: 'All' }],
  weaponRarities: [{ value: 'all', label: 'All' }],
});

// 현재 게임의 폼 필드 (반응형)
const weaponLevelItems = computed(() => gameStore.formFields?.weaponLevelItems || []);

const passes = (weapon, filters) => (
  (filters.type === 'all' || weapon.type === filters.type) &&
  (filters.rarity === 'all' || weapon.rarity === parseInt(filters.rarity))
);

const nameOf = (weapon) => tWeapon(weapon.game_id, weapon.display_name);

const dialogVisible = ref(false);
const selectedweapon = ref(null);

const { query, filters, searchEl, shown: filteredweapons, narrowed, isPlanned, plannedCount, clear } = useCatalog({
  type: 'weapon',
  items: weapons,
  passes,
  filterKeys: ['type', 'rarity'],
  optionsOf: (key) => filterOptions.value[{ type: 'weaponTypes', rarity: 'weaponRarities' }[key]],
  nameOf,
  goals: () => plannerStore.goals,
  blocked: () => dialogVisible.value,
});

const getGradientStyle = (weapon) => {
  return setGradientStyle(weapon)
};

const currentSettings = computed(() =>
  selectedweapon.value ? plannerStore.weaponSettings[selectedweapon.value.game_id] : null
);

const openDialog = (weapon) => {
  m.flushEdit();
  searchEl.value?.blur();
  dialogVisible.value = true;

  selectedweapon.value = weapon;

  logger.debug('sele weapon:', selectedweapon.value);

  if (!plannerStore.weaponSettings[weapon.game_id]) {
    plannerStore.updateWeaponSettings(weapon.game_id, {
      currentLevel: '1',
      targetLevel: '1',
    });
  }
  // a goal already in the plan: this dialog session is one entry in the change log
  m.beginEdit(`weapon_${weapon.game_id}`);
};

// Enter in the search box opens the first match (only once something is typed)
// (not while a dialog is open: the box keeps the focus behind it, and Enter there would swap the
// dialog for another one)
const openFirst = () => {
  if (dialogVisible.value) return;
  if (query.value.trim() && filteredweapons.value.length) openDialog(filteredweapons.value[0]);
};

// Tab Complete pays the materials and is logged, as on the Planner page (it used to only set the
// level here, leaving the stock untouched)
const m = usePlannerModel();
const handleCompleteTab = useTabComplete(m, {
  target: () => (selectedweapon.value ? { type: 'weapon', id: selectedweapon.value.game_id } : null),
  onDone: (label) => toast.success(label, { position: 'bottom-center', autoClose: 2500 }),
});
const closeDialog = () => {
  dialogVisible.value = false;
  m.flushEdit();
};
// a game switch with the dialog open: its edits are logged in the game they were made in
useBeforeGameSwitch(() => { if (dialogVisible.value) closeDialog(); });
useDialogKeys(dialogVisible, closeDialog);

// 무기 업데이트
const updateweapon = () => {
  if (!selectedweapon.value) return;

  const weaponId = selectedweapon.value.game_id;

  // 설정값 업데이트
  plannerStore.updateWeaponSettings(weaponId, currentSettings.value);

  logger.debug('Updated Settings:', currentSettings.value);

  // 재료 계산 및 목표 업데이트
  const calculatedMaterials = plannerStore.calculateAllMaterials(weaponId, "weapon");

  plannerStore.addGoal({
    id: selectedweapon.value.game_id,
    type: 'weapon',
    materials: calculatedMaterials,
  });

  logger.debug('Updated Goals:', plannerStore.goals);
};
</script>
