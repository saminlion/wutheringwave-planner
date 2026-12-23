<template>
  <div class="ui ui-page cat">
    <PageHead :title="tUI('character.title')">
      <span class="sub num">{{ narrowed ? fill('character.count_filtered', { shown: filteredCharacters.length, n: characters.length }) : fill('character.count', { n: characters.length }) }}</span>
      <span v-if="plannedCount" class="ui-badge planned-sum"><Icon name="check" :size="13" :stroke="2.5" />{{ fill('character.in_plan_count', { n: plannedCount }) }}</span>
      <template #actions>
        <input ref="searchEl" v-model="query" class="ui-search" type="search" :placeholder="searchHint(tUI('character.search'))" :aria-label="tUI('character.search_label')"
               @keydown.enter.prevent="openFirst" @keydown.esc="query = ''" />
      </template>
    </PageHead>

    <div class="cat-filters">
      <FilterChips v-if="filterOptions.elements?.length > 1" v-model="filters.element" name="element" :label="tUI('character.element')"
                   :options="filterOptions.elements" :dot="elementColor" />
      <FilterChips v-if="filterOptions.weaponTypes?.length > 1" v-model="filters.weapon" name="weapon" :label="tUI('character.weapon')"
                   :options="filterOptions.weaponTypes" />
      <FilterChips v-if="filterOptions.characterRarities?.length > 1" v-model="filters.rarity" name="rarity" :label="tUI('character.rarity')"
                   :options="filterOptions.characterRarities" star />
    </div>

    <div v-if="filteredCharacters.length" class="cat-grid">
      <CatalogCard v-for="character in filteredCharacters" :key="character.game_id" class="character-card"
                   :name="nameOf(character)" :icon="character.icon" :art="getGradientStyle(character)"
                   :planned="isPlanned(character)" :planned-label="tUI('character.in_plan')" @click="openDialog(character)" />
    </div>
    <div v-else class="ui-empty">
      <p>{{ tUI('character.no_match') }}</p>
      <button v-if="narrowed" type="button" class="ui-btn" @click="clear">{{ tUI('common.clear_filters') }}</button>
    </div>

    <component
      :is="CharacterDialogComponent"
      v-if="dialogVisible && selectedCharacter && CharacterDialogComponent"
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
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { toast } from 'vue3-toastify';
import { usePlannerStore } from '../store/planner';
import { useGameStore } from '@/store/game';
import { setGradientStyle } from '../services/utils';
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

const { tCharacter, tUI } = useLocale();
const fill = (key, vars = {}) => fillText(tUI(key), vars);

const plannerStore = usePlannerStore();
const gameStore = useGameStore();

// ゲーム専用ダイアログコンポーネント (動的ロード)
const CharacterDialogComponent = computed(() => gameStore.getComponent('CharacterDialog'));

// 현재 게임의 캐릭터 데이터 (반응형)
const characters = computed(() => {
  const data = gameStore.getData('characters');
  if (!data) return [];
  return Object.values(data).filter(entry => !entry._comment);
});

// 현재 게임의 필터 옵션 (반응형)
const filterOptions = computed(() => gameStore.filters || {
  elements: [{ value: 'all', label: 'All' }],
  weaponTypes: [{ value: 'all', label: 'All' }],
  characterRarities: [{ value: 'all', label: 'All' }],
});
const elementColor = (value) => (value === 'all' ? null : gameStore.currentGameConfig?.themeColors?.element?.[value] || null);

// 현재 게임의 폼 필드 (반응형)
const characterLevelItems = computed(() => gameStore.formFields?.characterLevelItems || []);
const characterActiveSkills = computed(() => gameStore.formFields?.characterActiveSkills || []);
const characterPassiveSkills = computed(() => gameStore.formFields?.characterPassiveSkills || {});

/**
 * A character matches a weapon-type filter if ANY of its slots matches.
 * Most games expose one slot (`weapon` or `weapon_type`); DNA characters equip a
 * melee and a ranged weapon at once, and a few can equip every type ('all').
 */
const matchesWeaponFilter = (character, selected) => {
  if (selected === 'all') return true;
  const slots = [character.weapon, character.weapon_type, character.weapon_type_ranged];
  return slots.some(slot => slot === selected || slot === 'all');
};

const passes = (character, filters) => {
  const elementMatch = filters.element === 'all' || character.element === filters.element;
  const weaponMatch = matchesWeaponFilter(character, filters.weapon);
  const rarityMatch = filters.rarity === 'all' || character.rarity === parseInt(filters.rarity);
  return elementMatch && weaponMatch && rarityMatch;
};

const nameOf = (character) => tCharacter(character.game_id, character.display_name);

const dialogVisible = ref(false);
const selectedCharacter = ref(null);

const { query, filters, searchEl, shown: filteredCharacters, narrowed, isPlanned, plannedCount, clear } = useCatalog({
  type: 'character',
  items: characters,
  passes,
  filterKeys: ['element', 'weapon', 'rarity'],
  optionsOf: (key) => filterOptions.value[{ element: 'elements', weapon: 'weaponTypes', rarity: 'characterRarities' }[key]],
  nameOf,
  goals: () => plannerStore.goals,
  blocked: () => dialogVisible.value,
});

const getGradientStyle = (character) => {
  return setGradientStyle(character)
};

const currentSettings = computed(() =>
  selectedCharacter.value ? plannerStore.characterSettings[selectedCharacter.value.game_id] : null
);

// ゲーム別初期設定生成（configから取得）
const createInitialSettings = () => {
  const config = gameStore.currentGameConfig;
  if (config && typeof config.createCharacterInitialSettings === 'function') {
    return config.createCharacterInitialSettings();
  }
  // フォールバック: 基本構造
  return {
    currentLevel: '1',
    targetLevel: '1',
  };
};

// the planner's model: tab Complete and the change log work here as on the Planner page
const m = usePlannerModel();
const handleCompleteTab = useTabComplete(m, {
  target: () => (selectedCharacter.value ? { type: 'character', id: selectedCharacter.value.game_id } : null),
  onDone: (label) => toast.success(label, { position: 'bottom-center', autoClose: 2500 }),
});

const openDialog = (character) => {
  m.flushEdit();
  searchEl.value?.blur();
  dialogVisible.value = true;

  selectedCharacter.value = character;

  logger.debug('sele char:', selectedCharacter.value);

  if (!plannerStore.characterSettings[character.game_id]) {
    plannerStore.updateCharacterSettings(character.game_id, createInitialSettings());
  }
  // a goal already in the plan: this dialog session is one entry in the change log
  m.beginEdit(`character_${character.game_id}`);
};
const closeDialog = () => {
  dialogVisible.value = false;
  m.flushEdit();
};
// a game switch with the dialog open: its edits are logged in the game they were made in
useBeforeGameSwitch(() => { if (dialogVisible.value) closeDialog(); });
useDialogKeys(dialogVisible, closeDialog);

// Enter in the search box opens the first match (only once something is typed)
// (not while a dialog is open: the box keeps the focus behind it, and Enter there would swap the
// dialog for another one)
const openFirst = () => {
  if (dialogVisible.value) return;
  if (query.value.trim() && filteredCharacters.value.length) openDialog(filteredCharacters.value[0]);
};

// 캐릭터 업데이트
const updateCharacter = () => {
  if (!selectedCharacter.value) return;

  const characterId = selectedCharacter.value.game_id;

  // 설정값 업데이트
  plannerStore.updateCharacterSettings(characterId, currentSettings.value);

  logger.debug('Updated Settings:', currentSettings.value);

  // 재료 계산 및 목표 업데이트
  const calculatedMaterials = plannerStore.calculateAllMaterials(characterId, "character");

  plannerStore.addGoal({
    id: selectedCharacter.value.game_id,
    type: 'character',
    materials: calculatedMaterials,
  });

  logger.debug('Updated Goals:', plannerStore.goals);

};
</script>
