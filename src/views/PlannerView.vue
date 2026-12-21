<template>
  <div>
    <h1>{{ tUI('planner.title') }}</h1>
    <div>
      <h2>{{ tUI('planner.goals') }}</h2>
      <div class="goals-container">
        <div class="goal-border" v-for="(goal, index) in goals" :key="`${goal.type}_${goal.id}`"
          :class="{ hidden: goal.isHidden, satisfied: !goal.isHidden && isGoalSatisfied(goal), dragging: draggedIndex === index, 'drag-over': dragOverIndex === index && draggedIndex !== index }"
          :style="setGradientStyle(getRawData(goal), true)"
          draggable="true"
          @dragstart="onDragStart($event, index)"
          @dragover="onDragOver($event, index)"
          @drop="onDrop($event, index)"
          @dragend="onDragEnd">
          <div class="priority-badge">{{ index + 1 }}</div>
          <div class="goal-card">
            <!-- Icon -->
            <div class="card-icon-wrapper">
              <img
                v-if="goal.type === 'character'"
                :src="getCharacterField(goal.id, 'icon')"
                alt="Character Icon"
                class="card-icon"
              />
              <img
                v-else
                :src="getWeaponField(goal.id, 'icon')"
                alt="Weapon Icon"
                class="card-icon"
              />
            </div>

            <!-- Name -->
            <h3 class="card-name">
              <template v-if="goal.type === 'character'">
                {{ tCharacter(goal.id, getCharacterField(goal.id, 'display_name')) }}
              </template>
              <template v-else>
                {{ tWeapon(goal.id, getWeaponField(goal.id, 'display_name')) }}
              </template>
            </h3>

            <!-- Action buttons -->
            <div class="card-actions">
              <button class="action-btn edit-btn" @click="openDialog(goal)" title="Edit">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10" />
                </svg>
              </button>
              <button class="action-btn hide-btn" @click="hideGoal(goal.id, goal.type)" title="Hide">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
                </svg>
              </button>
              <button class="action-btn delete-btn" @click="removeGoal(goal.id, goal.type)" title="Delete">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <FinalMaterialNeeds :materials="finalMaterialNeeds.materials" :craftingActions="finalMaterialNeeds.craftingActions"
      :tierStock="finalMaterialNeeds.tierStock" :boxPlan="boxPlan" :substitutePlan="substitutePlan" @updateInventory="handleInventoryUpdate" @openBoxes="handleOpenBoxes" />

    <component
      :is="CharacterDialogComponent"
      v-if="dialogVisible && dialogType === 'character' && selectedCharacter && CharacterDialogComponent"
      :visible="dialogVisible"
      :character="selectedCharacter"
      :settings="currentSettings"
      :levelItems="characterLevelItems"
      :activeSkills="characterActiveSkills"
      :passiveSkills="characterPassiveSkills"
      @close="dialogVisible = false"
      @updateCharacter="updateCharacter"
      @completeTab="handleCompleteTab"
    />

    <WeaponDialog v-if="dialogVisible && dialogType === 'weapon' && selectedWeapon" :visible="dialogVisible"
      :weapon="selectedWeapon" :settings="currentSettings" :levelItems="weaponLevelItems" @close="dialogVisible = false"
      @updateweapon="updateweapon" @completeTab="handleCompleteTab" />
  </div>
</template>

<script setup>
import { watch, computed, toRaw, onMounted, ref } from "vue";
import { usePlannerStore } from "@/store/planner";
import { useInventoryStore } from "@/store/inventory";
import { useGameStore } from "@/store/game";
import { useLocale } from '@/composables/useLocale';
import { useConfirm } from '@/composables/useConfirm';

// i18n翻訳関数を取得
const { tCharacter, tWeapon, tMaterial, tUI } = useLocale();
const { confirmDialog } = useConfirm();
import {
  findMaterial,
  getMaterialField,
  getMaterialFieldById,
  calculatePlayerExp,
  calculateMaterials,
} from "@/services/materialHelper/index";
import { getCharacterField } from "@/services/characterHelper";
import { setGradientStyle } from '@//services/utils';
import { useDebounceFn } from '@vueuse/core'
import { toast } from 'vue3-toastify';
import { planBoxOpening, createShortageEvaluator } from "@/services/materialHelper/boxPlan";
import { getSubstitutes, ownsSubstitute, allocateSubstitutes, partNeedsOf } from "@/services/materialHelper/substitutes";
import { spareTierStock } from "@/services/farmingStages";
import FinalMaterialNeeds from "../components/planner/FinalMaterialNeeds.vue";
import { getWeaponField } from "../services/weaponHelper";
import WeaponDialog from "../components/weapon/WeaponDialog.vue";
import logger from '@/utils/logger';

const plannerStore = usePlannerStore();
const inventoryStore = useInventoryStore();
const gameStore = useGameStore();

// ゲーム専用ダイアログコンポーネント (動的ロード)
const CharacterDialogComponent = computed(() => gameStore.getComponent('CharacterDialog'));

// 현재 게임의 폼 필드 (반응형)
const characterLevelItems = computed(() => gameStore.formFields?.characterLevelItems || []);
const characterActiveSkills = computed(() => gameStore.formFields?.characterActiveSkills || []);
const characterPassiveSkills = computed(() => gameStore.formFields?.characterPassiveSkills || []);
const weaponLevelItems = computed(() => gameStore.formFields?.weaponLevelItems || []);

// 현재 게임의 티어 재료 데이터
const tieredMaterials = computed(() => gameStore.getData('tiers') || {});

// 動的expカテゴリ検出: materials.jsonでvalueフィールドを持つカテゴリを自動検出
const expCategories = computed(() => {
  const materials = gameStore.getData('materials') || {};
  const result = {};

  // 全カテゴリをスキャンしてvalueフィールドを持つものをexp扱い
  Object.entries(materials).forEach(([categoryName, categoryData]) => {
    // カテゴリ内の最初のアイテムをチェック
    const firstItem = Object.values(categoryData || {})[0];
    if (firstItem && typeof firstItem.value === 'number') {
      // このカテゴリはexpカテゴリ
      result[categoryName] = Object.values(categoryData)
        .filter(m => m.game_id && m.value)
        .map(m => ({ id: m.game_id, value: m.value }))
        .sort((a, b) => b.value - a.value); // 大きい順
    }
  });

  return result;
});

// expカテゴリかどうかを判定
const isExpCategory = (categoryName) => {
  return categoryName in expCategories.value;
};

// 特定expカテゴリの材料リスト取得
const getExpMaterials = (categoryName) => {
  return expCategories.value[categoryName] || [];
};

// calculatePlayerExp用のオブジェクト形式 { game_id: { exp_value } } (player_exp用、互換性維持)
const expMaterialTypeStructure = computed(() => {
  const result = {};
  const playerExpMats = expCategories.value['player_exp'] || [];
  playerExpMats.forEach(m => {
    result[m.id] = { exp_value: m.value };
  });
  return result;
});

const inventory = computed(() => inventoryStore.inventory);
const goals = computed(() => plannerStore.goals);
const checkGoals = computed(() => plannerStore.visibleGoals);

const dialogVisible = ref(false);
const dialogType = ref(null);
const selectedCharacter = ref(null);
const selectedWeapon = ref(null);

const currentSettings = ref(null);

// 媛?goal???④? ?곹깭瑜???ν븯??媛앹껜
const hiddenGoals = ref({});

const getRawData = (goal) => {
  // id??泥????먮━ 異붿텧
  // goal.typeを使用してキャラクター/武器を判別 (ゲーム共通)
  if (goal.type === 'character') {
    const character = getCharacterField(goal.id);
    if (!character) return null;
    return toRaw(character);
  } else {
    const weapon = getWeaponField(goal.id);
    if (!weapon) return null;
    return toRaw(weapon);
  }
};

// Queue for pending material updates (handles multiple rapid inputs)
const pendingUpdates = ref(new Map());

// Flush all pending updates after debounce
const flushPendingUpdates = useDebounceFn(() => {
  const updates = pendingUpdates.value;
  if (updates.size === 0) return;

  // Apply all pending updates. `set` overwrites the stock, `add` tops it up —
  // the dialog says which, so the same queue carries both.
  updates.forEach(({ quantity, mode }, id) => {
    if (mode === 'set') {
      inventoryStore.setMaterialQuantity(id, quantity);
    } else {
      inventoryStore.addMaterial(id, quantity);
    }
  });

  // Show single toast for batch update
  const count = updates.size;
  toast.success(`${count} item${count > 1 ? 's' : ''} updated successfully`, {
    position: 'bottom-center',
    autoClose: 2000,
    theme: 'dark',
  });

  // Clear pending updates
  pendingUpdates.value = new Map();

  // Recalculate after all updates applied
  updateFinalMaterialNeeds();
}, 1000);

const handleInventoryUpdate = ({ id, quantity, mode = 'add' }) => {
  // Queue the update (overwrites previous value for same id)
  pendingUpdates.value.set(id, { quantity, mode });
  // Trigger debounced flush
  flushPendingUpdates();
};

watch(
  () => inventory.value,
  () => {
    logger.debug("Inventory updated. Recalculating...");
    updateFinalMaterialNeeds();
  },
  { deep: true }
);

const updateFinalMaterialNeeds = () => {
  const totalNeeds = {};
  const ownedMaterials = { ...inventory.value };

  checkGoals.value.forEach((goal) => {
    // Skip goals whose character/weapon no longer exists in game data
    if (!getRawData(goal)) return;
    Object.entries(goal.materials || {}).forEach(([materialId, qty]) => {
      totalNeeds[materialId] = (totalNeeds[materialId] || 0) + qty;
    });
  });

  logger.debug("Total Needs from Goals:", totalNeeds);

  logger.debug("Owned Materials:", ownedMaterials);

  const {
    final_needs,
    synthesis_results,
    synthesized_per_game_id,
    decomposed_consumed_per_game_id = {},
    decomposed_gained_per_game_id = {},
    raw_needs
  } = calculateMaterials(
    ownedMaterials,
    tieredMaterials.value,
    totalNeeds
  );

  logger.debug("Synthesis Results:", synthesis_results);
  logger.debug("raw_needs:", raw_needs);

  const playerExpResults = calculatePlayerExp(
    totalNeeds.player_exp || 0,
    expMaterialTypeStructure.value,
    ownedMaterials
  );
  logger.debug("Player EXP Results:", playerExpResults);

  // Combine needs, synthesize, and owned materials
  const formattedResults = {};

  // Process all materials from totalNeeds (original needs from goals)
  Object.entries(totalNeeds).forEach(([materialId, needQty]) => {
    // expカテゴリとprocessedはスキップ (動的判定)
    if (isExpCategory(materialId) || materialId === 'processed') {
      return; // Skip, handled separately
    }

    // Skip materials not found in current game data (e.g. stale localStorage keys like 'perseverance')
    const category = getMaterialFieldById(materialId, 'Category');
    if (!category) return;

    const label = getMaterialFieldById(materialId, 'label') || materialId;
    const subcategory = getMaterialFieldById(materialId, 'SubCategory') || category;

    const owned = ownedMaterials[materialId] || 0;
    const synthesize = synthesized_per_game_id[materialId] || 0;
    const decomposedConsumed = decomposed_consumed_per_game_id[materialId] || 0;
    const decomposedGained = decomposed_gained_per_game_id[materialId] || 0;
    // For non-tiered materials (e.g. credit), backward() never reduces final_needs,
    // so compute shortage directly from inventory.
    const isTiered = subcategory in tieredMaterials.value;
    const shortage = isTiered
      ? (final_needs[materialId] || 0)
      : Math.max(0, needQty - owned - synthesize);

    formattedResults[materialId] = {
      need: needQty,
      shortage,
      synthesize,
      decomposedConsumed,
      decomposedGained,
      owned,
      label,
      category,
      subcategory,
    };
  });

  // 動的expカテゴリ追加 (FinalMaterialNeedsが個別アイテムを処理)
  Object.keys(expCategories.value).forEach((expCategoryName) => {
    if (totalNeeds[expCategoryName] && totalNeeds[expCategoryName] > 0) {
      formattedResults[expCategoryName] = {
        need: totalNeeds[expCategoryName],
        shortage: 0,
        synthesize: 0,
        decomposedConsumed: 0,
        decomposedGained: 0,
        owned: 0,
        label: expCategoryName.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()), // snake_case → Title Case
        category: expCategoryName,
        subcategory: expCategoryName,
      };
    }
  });

  logger.debug("Final Material Needs:", formattedResults);

  return { materials: formattedResults, player_exp: playerExpResults, totalResin: 0, totalDays: 0 };
};

const finalMaterialNeeds = computed(() => {
  const totalNeeds = {};
  const ownedMaterials = { ...inventory.value };

  checkGoals.value.forEach((goal) => {
    // Skip goals whose character/weapon no longer exists in game data
    if (!getRawData(goal)) return;
    Object.entries(goal.materials || {}).forEach(([materialId, qty]) => {
      totalNeeds[materialId] = (totalNeeds[materialId] || 0) + qty;
    });
  });

  logger.debug("Total Needs from Goals:", totalNeeds);

  logger.debug("Owned Materials:", ownedMaterials);

  const {
    final_needs,
    synthesis_results,
    synthesized_per_game_id,
    decomposed_consumed_per_game_id = {},
    decomposed_gained_per_game_id = {},
    raw_needs,
    final_inventory = {}
  } = calculateMaterials(
    ownedMaterials,
    tieredMaterials.value,
    totalNeeds
  );

  logger.debug("Synthesis Results:", synthesis_results);
  logger.debug("raw_needs:", raw_needs);

  // Tiered stock left after the plan, by game_id. A higher tier the plan could not finish
  // still uses the spare lower tiers below it, so the run estimate puts this towards the
  // shortage before counting runs (settleStock). Shortage numbers themselves are unchanged.
  const tierStock = spareTierStock(tieredMaterials.value, final_inventory);

  const playerExpResults = calculatePlayerExp(
    totalNeeds.player_exp || 0,
    expMaterialTypeStructure.value,
    ownedMaterials
  );
  logger.debug("Player EXP Results:", playerExpResults);

  // Lower-tier stock eaten by forward synthesis, keyed by the tier that was spent.
  // Without it `owned` looks like it still covers the requirement even after the
  // engine has already spent that stock on higher tiers.
  const synthesisConsumed = {};
  Object.values(synthesis_results || {}).forEach(({ from, used, usedExtra }) => {
    if (from != null && used > 0) {
      synthesisConsumed[from] = (synthesisConsumed[from] || 0) + used;
    }
    Object.entries(usedExtra || {}).forEach(([extraId, qty]) => {
      synthesisConsumed[extraId] = (synthesisConsumed[extraId] || 0) + qty;
    });
  });

  // Combine needs, synthesize, and owned materials
  const formattedResults = {};

  // Process all materials from totalNeeds (original needs from goals)
  Object.entries(totalNeeds).forEach(([materialId, needQty]) => {
    // expカテゴリとprocessedはスキップ (動的判定)
    if (isExpCategory(materialId) || materialId === 'processed') {
      return; // Skip, handled separately
    }

    // Skip materials not found in current game data (e.g. stale localStorage keys like 'perseverance')
    const category = getMaterialFieldById(materialId, 'Category');
    if (!category) return;

    const label = getMaterialFieldById(materialId, 'label') || materialId;
    const subcategory = getMaterialFieldById(materialId, 'SubCategory') || category;

    const owned = ownedMaterials[materialId] || 0;
    const synthesize = synthesized_per_game_id[materialId] || 0;
    const decomposedConsumed = decomposed_consumed_per_game_id[materialId] || 0;
    const decomposedGained = decomposed_gained_per_game_id[materialId] || 0;
    const isTiered = subcategory in tieredMaterials.value;
    const shortage = isTiered
      ? (final_needs[materialId] || 0)
      : Math.max(0, needQty - owned - synthesize);

    formattedResults[materialId] = {
      need: needQty,
      shortage,
      synthesize,
      synthesisConsumed: synthesisConsumed[materialId] || 0,
      decomposedConsumed,
      decomposedGained,
      owned,
      label,
      category,
      subcategory,
    };
  });

  // 動的expカテゴリ追加 (FinalMaterialNeedsが個別アイテムを処理)
  Object.keys(expCategories.value).forEach((expCategoryName) => {
    if (totalNeeds[expCategoryName] && totalNeeds[expCategoryName] > 0) {
      formattedResults[expCategoryName] = {
        need: totalNeeds[expCategoryName],
        shortage: 0,
        synthesize: 0,
        decomposedConsumed: 0,
        decomposedGained: 0,
        owned: 0,
        label: expCategoryName.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
        category: expCategoryName,
        subcategory: expCategoryName,
      };
    }
  });

  logger.debug("Final Material Needs:", formattedResults);

  // Build crafting action list from first principles (not raw engine output)
  const tieredMats = tieredMaterials.value;
  const ownedSnapshot = { ...inventory.value };
  const craftingActions = { synthesis: [], decomposition: [] };

  // Synthesis: use synthesis_results directly (engine already limits to actual excess)
  Object.entries(synthesis_results).forEach(([toId, data]) => {
    if (data.synthesized > 0) {
      craftingActions.synthesis.push({
        fromId: String(data.from),
        toId: String(toId),
        fromQty: data.used,
        toQty: data.synthesized,
      });
    }
  });

  // Decomposition: compute minimum needed per subcategory, from highest tier down
  for (const tiers of Object.values(tieredMats)) {
    const sortedTierKeys = Object.keys(tiers).map(Number).sort((a, b) => b - a);

    for (const tierKey of sortedTierKeys) {
      const highMat = tiers[tierKey];
      const lowMat = tiers[tierKey - 1];
      if (!lowMat) continue;

      const highId = String(highMat.game_id);
      const lowId = String(lowMat.game_id);
      const ratio = highMat.synthesizable?.count ?? 3;

      // How many of highId do we own (above what's directly needed)?
      const directNeed = totalNeeds[highId] || totalNeeds[Number(highId)] || 0;
      const owned = ownedSnapshot[highId] || ownedSnapshot[Number(highId)] || 0;
      const surplus = Math.max(0, owned - directNeed);
      if (surplus === 0) continue;

      // How much of lowId is still short (after owned + forward synthesis)?
      const lowNeed = totalNeeds[lowId] || totalNeeds[Number(lowId)] || 0;
      const lowOwned = ownedSnapshot[lowId] || ownedSnapshot[Number(lowId)] || 0;
      const lowSynthesized = synthesized_per_game_id[lowId] || synthesized_per_game_id[Number(lowId)] || 0;
      const lowShortage = Math.max(0, lowNeed - lowOwned - lowSynthesized);
      if (lowShortage === 0) continue;

      // Decompose only the minimum needed
      const decomposeQty = Math.min(surplus, Math.ceil(lowShortage / ratio));
      if (decomposeQty === 0) continue;

      craftingActions.decomposition.push({
        fromId: highId,
        toId: lowId,
        fromQty: decomposeQty,
        toQty: decomposeQty * ratio,
      });
    }
  }

  return { materials: formattedResults, craftingActions, tierStock, player_exp: playerExpResults, totalResin: 0, totalDays: 0 };

});

// Material needs of every visible goal, summed. Shared by the box plan below.
const visibleGoalNeeds = computed(() => {
  const totalNeeds = {};
  checkGoals.value.forEach((goal) => {
    if (!getRawData(goal)) return;
    Object.entries(goal.materials || {}).forEach(([materialId, qty]) => {
      totalNeeds[materialId] = (totalNeeds[materialId] || 0) + qty;
    });
  });
  return totalNeeds;
});

// The shortage numbers Final Material Needs shows, for any hypothetical inventory.
const shortageEvaluator = computed(() => createShortageEvaluator({
  totalNeeds: visibleGoalNeeds.value,
  tieredMaterials: tieredMaterials.value,
  expCategories: expCategories.value,
  calculate: calculateMaterials,
  subCategoryOf: (id) => getMaterialFieldById(id, 'SubCategory') || getMaterialFieldById(id, 'Category'),
}));

// Boxes (boxes.json) the player owns are not counted as materials: the shortage stays
// a shortage, and this plan says which boxes to open to cover it.
const boxPlan = computed(() => {
  const boxes = Object.values(gameStore.getData('boxes') || {}).filter((box) => box?.type !== 'substitute');
  const hasOwnedBox = boxes.some((box) => (inventory.value[box.game_id] || 0) > 0);
  if (!hasOwnedBox) return { steps: [], before: {}, after: {}, covered: {}, resolved: [] };

  return planBoxOpening({ inventory: inventory.value, boxes, evaluate: shortageEvaluator.value });
});

// Substitutes (boxes.json `type: 'substitute'`) are spent by the game on whatever is still
// short, so they count towards completion — see services/materialHelper/substitutes.js.
const substitutes = computed(() => getSubstitutes(gameStore.getData('boxes')));
const EMPTY_SUBSTITUTE_PLAN = { uses: [], used: {}, covered: {}, remaining: {}, resolved: [] };
const hasOwnedSubstitute = computed(() => ownsSubstitute(substitutes.value, inventory.value));

// A goal's materials split by upgrade part, for substitutes limited to some parts.
// Only computed while a substitute is owned.
const goalParts = (goal) => (hasOwnedSubstitute.value
  ? plannerStore.calculateMaterialParts(goal.id, goal.type)
  : {});

// What the substitutes cover of the shortage left after the box plan (boxes are specific,
// so they are spent before anything that stands in for many materials).
const substitutePlan = computed(() => {
  if (!hasOwnedSubstitute.value) return EMPTY_SUBSTITUTE_PLAN;
  const shortages = boxPlan.value.steps.length > 0
    ? boxPlan.value.after
    : shortageEvaluator.value(inventory.value);
  const partNeeds = partNeedsOf(...checkGoals.value.filter((goal) => getRawData(goal)).map(goalParts));
  return allocateSubstitutes(shortages, substitutes.value, inventory.value, partNeeds);
});

const substituteName = (id) => tMaterial(id, getMaterialFieldById(id, 'label') || String(id));

// Confirm-dialog lines for the substitutes a completion spends.
const substituteLines = (uses) => uses.map((use) =>
  `\n• ${substituteName(use.substituteId)} ×${use.count} → ${substituteName(use.materialId)} ×${use.covers}`).join('');

// "Open" on a plan step: the boxes leave the inventory, what they give arrives.
const handleOpenBoxes = (step) => {
  const owned = inventory.value[step.boxId] || 0;
  if (!step || step.count <= 0 || owned < step.count) {
    toast.error('Not enough boxes in inventory');
    return;
  }
  inventoryStore.batchUpdateMaterials([
    { materialId: step.boxId, quantity: step.count, operation: 'remove' },
    ...Object.entries(step.gains).map(([materialId, quantity]) => ({ materialId, quantity, operation: 'add' })),
  ]);
  toast.success(`${tMaterial(step.boxId, getMaterialFieldById(step.boxId, 'label') || step.boxId)} ×${step.count} opened`, {
    position: 'bottom-center',
    autoClose: 2000,
    theme: 'dark',
  });
};

const openDialog = (goal) => {
  logger.debug("Open dialog for goal:", goal);

  // goal.typeを使用してキャラクター/武器を判別 (ゲーム共通)
  if (goal.type === "character") {
    dialogType.value = "character";
    selectedWeapon.value = null;
    selectedCharacter.value = getCharacterField(goal.id);

    currentSettings.value = selectedCharacter.value ? plannerStore.characterSettings[selectedCharacter.value.game_id] : null
  }

  else {
    dialogType.value = "weapon";
    selectedCharacter.value = null;
    selectedWeapon.value = getWeaponField(goal.id);

    currentSettings.value = selectedWeapon.value ? plannerStore.weaponSettings[selectedWeapon.value.game_id] : null
  }

  logger.debug('Selected Character:', selectedCharacter.value, 'or Selected Weapon:', selectedWeapon.value);
  logger.debug('Current Setting:', currentSettings.value);
  logger.debug('Dialog Visible:', dialogVisible.value);

  dialogVisible.value = true;
};

// Per-goal satisfaction check (synthesis-aware, sequential inventory allocation)
const goalSatisfactionStatus = computed(() => {
  const status = {};
  if (!tieredMaterials.value) return status;

  let remaining = { ...inventory.value };

  for (const goal of checkGoals.value) {
    if (!getRawData(goal) || !goal.materials) continue;

    const key = `${goal.type}_${goal.id}`;
    const tieredShortages = {};
    const shortages = {}; // material id → still missing (substitutes may cover these)
    let satisfied = true;

    for (const [matId, qty] of Object.entries(goal.materials)) {
      if (matId === 'processed') continue;
      if (isExpCategory(matId)) {
        const expItems = getExpMaterials(matId);
        const totalOwned = expItems.reduce((sum, item) => sum + ((remaining[item.id] || 0) * item.value), 0);
        if (totalOwned < qty) satisfied = false;
        continue;
      }
      const subcat = getMaterialFieldById(matId, 'SubCategory') || getMaterialFieldById(matId, 'Category') || '';
      if (subcat in tieredMaterials.value) {
        tieredShortages[matId] = qty;
      } else {
        const owned = remaining[matId] || 0;
        if (owned < qty) shortages[matId] = qty - owned;
      }
    }

    if (Object.keys(tieredShortages).length > 0) {
      const result = calculateMaterials({ ...remaining }, tieredMaterials.value, tieredShortages);
      for (const [matId, qty] of Object.entries(result.final_needs)) {
        if (qty > 0) shortages[matId] = (shortages[matId] || 0) + qty;
      }
      remaining = { ...result.final_inventory };
      for (const [matId, qty] of Object.entries(tieredShortages)) {
        remaining[matId] = Math.max(0, (remaining[matId] || 0) - qty);
      }
    }

    // Always deduct to reserve materials for this priority level,
    // preventing lower-priority goals from consuming them when this goal is unsatisfied.
    for (const [matId, qty] of Object.entries(goal.materials)) {
      if (matId === 'processed') continue;
      if (isExpCategory(matId)) {
        let toDeduct = qty;
        const expItems = getExpMaterials(matId);
        for (const item of expItems) {
          const owned = remaining[item.id] || 0;
          const use = Math.min(owned, Math.ceil(toDeduct / item.value));
          remaining[item.id] = Math.max(0, owned - use);
          toDeduct -= use * item.value;
          if (toDeduct <= 0) break;
        }
        continue;
      }
      const subcat = getMaterialFieldById(matId, 'SubCategory') || getMaterialFieldById(matId, 'Category') || '';
      if (!(subcat in tieredMaterials.value)) {
        remaining[matId] = Math.max(0, (remaining[matId] || 0) - qty);
      }
    }

    // What is still short, the game fills from substitutes; this goal reserves them.
    if (Object.keys(shortages).length > 0) {
      const covered = allocateSubstitutes(shortages, substitutes.value, remaining, partNeedsOf(goalParts(goal)));
      if (Object.keys(covered.remaining).length > 0) satisfied = false;
      for (const [subId, count] of Object.entries(covered.used)) {
        remaining[subId] = Math.max(0, (remaining[subId] || 0) - count);
      }
    }

    status[key] = satisfied;
  }

  return status;
});

const isGoalSatisfied = (goal) => goalSatisfactionStatus.value[`${goal.type}_${goal.id}`] === true;

// Drag & drop reordering
const draggedIndex = ref(null);
const dragOverIndex = ref(null);

const onDragStart = (event, index) => {
  draggedIndex.value = index;
  event.dataTransfer.effectAllowed = 'move';
};

const onDragOver = (event, index) => {
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  dragOverIndex.value = index;
};

const onDrop = (event, index) => {
  event.preventDefault();
  if (draggedIndex.value !== null && draggedIndex.value !== index) {
    plannerStore.moveGoalToIndex(draggedIndex.value, index);
  }
  draggedIndex.value = null;
  dragOverIndex.value = null;
};

const onDragEnd = () => {
  draggedIndex.value = null;
  dragOverIndex.value = null;
};

// Remove goal
const removeGoal = (id, type) => {
  plannerStore.removeGoal(id, type);
};

// Hide goal (toggle)
const hideGoal = (id, type) => {
  const goal = goals.value.find(g => g.id === id && g.type === type);
  if (!goal) return;

  if (!goal.isHidden) {
    plannerStore.hideGoal(id, type);
  } else {
    plannerStore.revealGoal(id, type);
  }
  // finalMaterialNeeds は checkGoals(visibleGoals) に依存する computed のため、
  // hide/reveal で自動再計算される (強制 remount は不要)
};

const updateCharacter = () => {
  if (!selectedCharacter.value) return;

  const characterId = selectedCharacter.value.game_id;

  // Update settings
  plannerStore.updateCharacterSettings(characterId, currentSettings.value);

  logger.debug('Updated Settings:', currentSettings.value);

  // ?щ즺 怨꾩궛 諛?紐⑺몴 ?낅뜲?댄듃
  const calculatedMaterials = plannerStore.calculateAllMaterials(characterId, "character");

  plannerStore.addGoal({
    id: selectedCharacter.value.game_id,
    type: 'character',
    materials: calculatedMaterials,
  });

  logger.debug('Updated Goals:', plannerStore.goals);
  // finalMaterialNeeds は plannerStore.goals 依存の computed のため自動更新される
};

// Update weapon
const updateweapon = () => {
  if (!selectedWeapon.value) return;

  const weaponId = selectedWeapon.value.game_id;

  // Update settings
  plannerStore.updateWeaponSettings(weaponId, currentSettings.value);

  logger.debug('Updated Settings:', currentSettings.value);

  // ?щ즺 怨꾩궛 諛?紐⑺몴 ?낅뜲?댄듃
  const calculatedMaterials = plannerStore.calculateAllMaterials(weaponId, "weapon");

  plannerStore.addGoal({
    id: selectedWeapon.value.game_id,
    type: 'weapon',
    materials: calculatedMaterials,
  });

  logger.debug('Updated Goals:', plannerStore.goals);
  // finalMaterialNeeds は plannerStore.goals 依存の computed のため自動更新される
};

/**
 * Validate if materials can be satisfied with current inventory and synthesis.
 * Returns validation result with shortages and synthesis plan.
 */
const validateMaterialsWithSynthesis = (requiredMaterials, currentInventory, tieredMaterialsData, partNeeds = {}) => {
  const inventoryCopy = { ...currentInventory };
  const synthesisNeeded = [];
  const shortages = [];

  // Process each required material
  for (const [materialId, requiredQty] of Object.entries(requiredMaterials)) {
    if (materialId === 'processed') continue;

    // 動的expカテゴリ判定 - 特別な計算ロジック使用
    if (isExpCategory(materialId)) {
      const expMats = getExpMaterials(materialId);
      const totalExpAvailable = expMats.reduce((sum, m) => {
        return sum + (currentInventory[m.id] || 0) * m.value;
      }, 0);

      if (totalExpAvailable < requiredQty) {
        shortages.push({
          materialId,
          materialName: materialId.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
          needed: requiredQty - totalExpAvailable,
        });
      }
      continue;
    }

    const available = inventoryCopy[materialId] || 0;

    if (available >= requiredQty) {
      // Sufficient materials available directly
      continue;
    }

    // Check if this material can be synthesized from lower tiers
    const shortage = requiredQty - available;
    const subcategory = getMaterialFieldById(materialId, 'SubCategory');

    if (!subcategory || !tieredMaterialsData[subcategory]) {
      // Cannot synthesize, mark as shortage
      shortages.push({
        materialId,
        materialName: getMaterialFieldById(materialId, 'label') || materialId,
        needed: shortage,
      });
      continue;
    }

    // Find the tier of this material
    const materialTierData = tieredMaterialsData[subcategory];
    let currentTier = null;
    for (const [tier, data] of Object.entries(materialTierData)) {
      if (data.game_id === parseInt(materialId)) {
        currentTier = parseInt(tier);
        break;
      }
    }

    if (!currentTier || currentTier === 1) {
      // Tier 1 materials cannot be synthesized from lower tiers
      shortages.push({
        materialId,
        materialName: getMaterialFieldById(materialId, 'label') || materialId,
        needed: shortage,
      });
      continue;
    }

    // Try to synthesize from lower tiers
    let remainingShortage = shortage;
    const synthesisSteps = [];

    // Check each lower tier
    for (let tier = currentTier - 1; tier >= 1; tier--) {
      if (remainingShortage <= 0) break;

      const lowerTierMaterial = materialTierData[tier];
      if (!lowerTierMaterial) continue;

      const lowerTierGameId = lowerTierMaterial.game_id;
      const lowerTierAvailable = inventoryCopy[lowerTierGameId] || 0;
      const synthesisRatio = lowerTierMaterial.synthesizable?.count || 3;

      // Calculate how many we can synthesize from this tier
      const neededFromThisTier = remainingShortage * Math.pow(synthesisRatio, currentTier - tier);
      const canSynthesize = Math.floor(lowerTierAvailable / synthesisRatio);

      if (canSynthesize > 0) {
        const willSynthesize = Math.min(canSynthesize, Math.ceil(neededFromThisTier / Math.pow(synthesisRatio, currentTier - tier - 1)));

        synthesisSteps.push({
          fromMaterialId: lowerTierGameId,
          toMaterialId: materialId,
          fromTier: tier,
          toTier: currentTier,
          quantity: willSynthesize,
          ratio: synthesisRatio,
        });

        inventoryCopy[lowerTierGameId] -= willSynthesize * synthesisRatio;
        const synthesizedAmount = Math.floor(willSynthesize / Math.pow(synthesisRatio, currentTier - tier - 1));
        remainingShortage -= synthesizedAmount;
      }
    }

    if (remainingShortage > 0) {
      // Still short after attempting synthesis
      shortages.push({
        materialId,
        materialName: getMaterialFieldById(materialId, 'label') || materialId,
        needed: remainingShortage,
      });
    }

    if (synthesisSteps.length > 0) {
      synthesisNeeded.push({
        materialId,
        materialName: getMaterialFieldById(materialId, 'label') || materialId,
        steps: synthesisSteps,
      });
    }
  }

  // The game fills what is still missing from substitutes.
  const covered = allocateSubstitutes(
    Object.fromEntries(shortages.map((s) => [String(s.materialId), s.needed])),
    substitutes.value,
    currentInventory,
    partNeeds,
  );
  const leftShortages = shortages
    .filter((s) => covered.remaining[String(s.materialId)] > 0)
    .map((s) => ({ ...s, needed: covered.remaining[String(s.materialId)] }));

  return {
    canComplete: leftShortages.length === 0,
    shortages: leftShortages,
    synthesisNeeded,
    substitutesUsed: covered.uses,
  };
};

/**
 * Perform material synthesis based on synthesis plan.
 */
const performSynthesis = (synthesisNeeded) => {
  const operations = [];

  for (const { materialId, materialName, steps } of synthesisNeeded) {
    for (const step of steps) {
      const { fromMaterialId, toMaterialId, quantity, ratio } = step;

      // Queue deduction of lower tier materials
      const usedQty = quantity * ratio;
      operations.push({ materialId: fromMaterialId, quantity: usedQty, operation: 'remove' });

      // Queue addition of higher tier materials
      operations.push({ materialId: toMaterialId, quantity, operation: 'add' });

      logger.info(`Synthesized ${quantity}x ${getMaterialFieldById(toMaterialId, 'label')} from ${usedQty}x ${getMaterialFieldById(fromMaterialId, 'label')}`);
    }
  }

  // Apply all synthesis operations in one batch
  inventoryStore.batchUpdateMaterials(operations);
};

// Complete goal: Update current levels to target and deduct materials from inventory
const completeGoal = async (id, type) => {
  const goal = goals.value.find(g => g.id === id && g.type === type);
  if (!goal) {
    toast.error('Goal not found');
    return;
  }

  const entityName = type === 'character'
    ? getCharacterField(id, 'display_name')
    : getWeaponField(id, 'display_name');

  try {
    // Get current settings
    const settings = type === 'character'
      ? plannerStore.characterSettings[id]
      : plannerStore.weaponSettings[id];

    if (!settings) {
      toast.error('Settings not found for this goal');
      return;
    }

    // Validate materials with synthesis check
    const validation = validateMaterialsWithSynthesis(
      goal.materials || {},
      inventory.value,
      tieredMaterials.value,
      partNeedsOf(goalParts(goal)),
    );

    if (!validation.canComplete) {
      // Show detailed shortage message
      const shortageDetails = validation.shortages
        .map(s => `  • ${s.materialName}: Need ${s.needed} more`)
        .join('\n');

      toast.error(`Insufficient materials!\n\n${shortageDetails}`, {
        position: 'top-center',
        autoClose: 5000,
      });

      logger.warn('Cannot complete goal due to material shortage:', validation.shortages);
      return;
    }

    // Show confirmation with synthesis info if needed
    let confirmMessage = `Complete goal for ${entityName}?\n\nThis will:\n- Update current level/skills to target\n- Deduct required materials from inventory`;

    if (validation.synthesisNeeded.length > 0) {
      confirmMessage += '\n\nAuto-synthesis will be performed:';
      validation.synthesisNeeded.forEach(syn => {
        confirmMessage += `\n• ${syn.materialName} (from lower tier materials)`;
      });
    }

    if (validation.substitutesUsed.length > 0) {
      confirmMessage += '\n\nSubstitutes will be spent:' + substituteLines(validation.substitutesUsed);
    }

    confirmMessage += '\n- Hide this goal from planner\n\nContinue?';

    if (!(await confirmDialog(confirmMessage))) {
      return;
    }

    // Perform synthesis if needed
    if (validation.synthesisNeeded.length > 0) {
      logger.info('Performing auto-synthesis before goal completion');
      performSynthesis(validation.synthesisNeeded);
      toast.info('Materials synthesized automatically', {
        position: 'bottom-center',
        autoClose: 2000,
      });
    }

    // Prepare updated settings (don't save yet - will be saved in background)
    let updatedSettings;

    if (type === 'character') {
      updatedSettings = {
        ...settings,
        currentLevel: settings.targetLevel
      };

      // Handle WutheringWaves skill structure (activeSkills, passiveSkills)
      if (settings.activeSkills) {
        updatedSettings.activeSkills = {};
        Object.keys(settings.activeSkills).forEach(key => {
          if (key.endsWith('_current_level')) {
            const targetKey = key.replace('_current_level', '_target_level');
            updatedSettings.activeSkills[key] = settings.activeSkills[targetKey];
          } else {
            updatedSettings.activeSkills[key] = settings.activeSkills[key];
          }
        });
      }

      if (settings.passiveSkills) {
        updatedSettings.passiveSkills = {};
        Object.keys(settings.passiveSkills).forEach(key => {
          if (key.endsWith('_current_level')) {
            const targetKey = key.replace('_current_level', '_target_level');
            updatedSettings.passiveSkills[key] = settings.passiveSkills[targetKey];
          } else {
            updatedSettings.passiveSkills[key] = settings.passiveSkills[key];
          }
        });
      }

      // Handle Endfield skill structure (skills, special, baseSkill, attributes)
      if (settings.skills) {
        updatedSettings.skills = {};
        Object.keys(settings.skills).forEach(skillKey => {
          const skill = settings.skills[skillKey];
          updatedSettings.skills[skillKey] = {
            current_level: skill.target_level,
            target_level: skill.target_level,
            current_mastery: skill.target_mastery,
            target_mastery: skill.target_mastery,
          };
        });
      }

      if (settings.special) {
        updatedSettings.special = {};
        Object.keys(settings.special).forEach(skillKey => {
          const skill = settings.special[skillKey];
          updatedSettings.special[skillKey] = {
            current_level: skill.target_level,
            target_level: skill.target_level,
          };
        });
      }

      if (settings.baseSkill) {
        updatedSettings.baseSkill = {};
        Object.keys(settings.baseSkill).forEach(skillKey => {
          const skill = settings.baseSkill[skillKey];
          updatedSettings.baseSkill[skillKey] = {
            current_level: skill.target_level,
            target_level: skill.target_level,
          };
        });
      }

      if (settings.attributes) {
        updatedSettings.attributes = { ...settings.attributes };
      }
    } else {
      // Weapon only has levels
      updatedSettings = {
        ...settings,
        currentLevel: settings.targetLevel
      };
    }

    // Deduct materials from inventory (batch for performance)
    const materialsToRemove = [];

    Object.entries(goal.materials || {}).forEach(([materialId, quantity]) => {
      if (materialId === 'processed') return; // Skip processed marker

      // 動的expカテゴリ処理: 個別のアイテムから差し引く
      if (isExpCategory(materialId)) {
        let remainingExp = quantity;
        const expMats = getExpMaterials(materialId); // 既にvalue降順でソート済み

        for (const item of expMats) {
          const available = inventory.value[item.id] || 0;
          const needed = Math.ceil(remainingExp / item.value);
          const toUse = Math.min(available, needed);

          if (toUse > 0) {
            materialsToRemove.push({ materialId: item.id, quantity: toUse });
            remainingExp -= toUse * item.value;
            logger.debug(`Queued deduction: ${toUse}x ${getMaterialFieldById(item.id, 'label')} (${toUse * item.value} exp)`);
          }

          if (remainingExp <= 0) break;
        }

        if (remainingExp > 0) {
          logger.warn(`Could not deduct all ${materialId}: ${remainingExp} exp remaining`);
        }
        return;
      }

      // Normal materials (what is not owned is covered by substitutes, removed below)
      materialsToRemove.push({ materialId, quantity });
      logger.debug(`Queued deduction: ${quantity} of ${materialId}`);
    });

    for (const { substituteId, count } of validation.substitutesUsed) {
      materialsToRemove.push({ materialId: substituteId, quantity: count });
    }

    // Show success message immediately (before expensive I/O operations)
    toast.success(`Goal completed for ${entityName}!`, {
      position: 'bottom-center',
      autoClose: 3000,
      theme: 'dark',
    });

    // Move all expensive operations (localStorage writes, logging, recalculation) to background
    // This prevents blocking the UI thread and allows immediate user feedback
    setTimeout(() => {
      // Save updated settings (localStorage write - expensive!)
      if (type === 'character') {
        plannerStore.updateCharacterSettings(id, updatedSettings);
      } else {
        plannerStore.updateWeaponSettings(id, updatedSettings);
      }

      // Apply material deductions (localStorage write - expensive!)
      inventoryStore.batchRemoveMaterials(materialsToRemove);

      // Hide the goal (localStorage write - expensive!)
      plannerStore.hideGoal(id, type);

      // Log completion (console I/O - blocks rendering)
      logger.info(`Goal completed for ${type} ${id}`);

      // Recalculate materials (expensive computation)
      const calculatedMaterials = plannerStore.calculateAllMaterials(id, type);
      plannerStore.addGoal({
        id: id,
        type: type,
        materials: calculatedMaterials,
      });

      // finalMaterialNeeds は computed のため addGoal で自動再計算される
    }, 0);
  } catch (error) {
    logger.error('Error completing goal:', error);
    toast.error('Failed to complete goal. Check console for details.');
  }
};

// Part breakdown of one dialog tab: `level` is the level part; `skills` is every other part
// of the saved settings, or `<type>.skill` as a whole when those don't add up to the tab.
const tabPartNeeds = (type, tabType, materials, id) => {
  if (!hasOwnedSubstitute.value) return {};
  if (tabType === 'level') return partNeedsOf({ [`${type}.level`]: materials });
  const parts = { ...plannerStore.calculateMaterialParts(id, type) };
  delete parts[`${type}.level`];
  const split = partNeedsOf(parts);
  const matches = Object.entries(materials).every(([mid, qty]) =>
    Object.values(split[String(mid)] || {}).reduce((sum, n) => sum + n, 0) === qty);
  return matches ? split : partNeedsOf({ [`${type}.skill`]: materials });
};

// Complete a single tab (level or skills) from within the dialog
const handleCompleteTab = async ({ tabType, materials, settingsUpdate }) => {
  const type = dialogType.value;
  const id = type === 'character'
    ? selectedCharacter.value?.game_id
    : selectedWeapon.value?.game_id;

  if (!id) return;

  const entityName = type === 'character'
    ? getCharacterField(id, 'display_name')
    : getWeaponField(id, 'display_name');

  const filteredMaterials = {};
  Object.entries(materials || {}).forEach(([k, v]) => {
    if (k !== 'processed' && v > 0) filteredMaterials[k] = v;
  });

  if (Object.keys(filteredMaterials).length === 0) {
    toast.info('No materials needed', { position: 'bottom-center', autoClose: 2000 });
    return;
  }

  const validation = validateMaterialsWithSynthesis(
    filteredMaterials, inventory.value, tieredMaterials.value, tabPartNeeds(type, tabType, filteredMaterials, id),
  );

  if (!validation.canComplete) {
    const shortageDetails = validation.shortages
      .map(s => `  • ${s.materialName}: Need ${s.needed} more`)
      .join('\n');
    toast.error(`Insufficient materials!\n\n${shortageDetails}`, {
      position: 'top-center',
      autoClose: 5000,
    });
    return;
  }

  let confirmMessage = `Complete ${tabType} for ${entityName}?`;
  if (validation.synthesisNeeded.length > 0) {
    confirmMessage += '\n\nAuto-synthesis will be performed:';
    validation.synthesisNeeded.forEach(syn => {
      confirmMessage += `\n• ${syn.materialName} (from lower tier)`;
    });
  }
  if (validation.substitutesUsed.length > 0) {
    confirmMessage += '\n\nSubstitutes will be spent:' + substituteLines(validation.substitutesUsed);
  }
  confirmMessage += '\n\nThis will deduct materials from inventory.';

  if (!(await confirmDialog(confirmMessage))) return;

  if (validation.synthesisNeeded.length > 0) {
    performSynthesis(validation.synthesisNeeded);
    toast.info('Materials synthesized automatically', { position: 'bottom-center', autoClose: 2000 });
  }

  const materialsToRemove = [];
  Object.entries(filteredMaterials).forEach(([materialId, quantity]) => {
    if (isExpCategory(materialId)) {
      let remainingExp = quantity;
      const expMats = getExpMaterials(materialId);
      for (const item of expMats) {
        const available = inventory.value[item.id] || 0;
        const toUse = Math.min(available, Math.ceil(remainingExp / item.value));
        if (toUse > 0) {
          materialsToRemove.push({ materialId: item.id, quantity: toUse });
          remainingExp -= toUse * item.value;
        }
        if (remainingExp <= 0) break;
      }
    } else {
      materialsToRemove.push({ materialId, quantity });
    }
  });
  for (const { substituteId, count } of validation.substitutesUsed) {
    materialsToRemove.push({ materialId: substituteId, quantity: count });
  }

  const tabLabel = tabType === 'level' ? 'Level' : 'Skills';
  toast.success(`${tabLabel} completed for ${entityName}!`, {
    position: 'bottom-center',
    autoClose: 3000,
    theme: 'dark',
  });

  setTimeout(() => {
    const currentSett = type === 'character'
      ? plannerStore.characterSettings[id]
      : plannerStore.weaponSettings[id];

    const updatedSettings = { ...currentSett, ...settingsUpdate };

    if (type === 'character') {
      plannerStore.updateCharacterSettings(id, updatedSettings);
    } else {
      plannerStore.updateWeaponSettings(id, updatedSettings);
    }

    inventoryStore.batchRemoveMaterials(materialsToRemove);

    const calculatedMaterials = plannerStore.calculateAllMaterials(id, type);
    plannerStore.addGoal({ id, type, materials: calculatedMaterials });
    // finalMaterialNeeds は computed のため addGoal で自動再計算される
  }, 0);
};

// Goals are also recomputed in plannerStore.hydrate(); this covers arriving here from another page
onMounted(() => {
  logger.debug('goals', goals);
  plannerStore.recalculateGoals();
});
</script>

<style>
.goals-container {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 12px;
}

.goal-border {
  border-radius: 12px;
  padding: 4px;
  background-clip: border-box;
  position: relative;
  aspect-ratio: 1 / 1;
  /* hide/reveal・satisfied 切り替え時のレイアウトジャンプを避け、滑らかにフェードさせる */
  transition: opacity 0.2s ease, filter 0.2s ease;
}

.goal-border.hidden {
  filter: grayscale(100%) !important;
  opacity: 0.6 !important;
}

.goal-border.satisfied {
  opacity: 0.45;
}

.goal-border.satisfied::after {
  content: '✓';
  position: absolute;
  top: 8px;
  right: 8px;
  color: var(--color-success, #4caf50);
  font-size: 18px;
  font-weight: bold;
  z-index: 2;
  text-shadow: 0 0 4px rgba(0,0,0,0.6);
}

.priority-badge {
  position: absolute;
  top: 6px;
  left: 6px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  min-width: 18px;
  height: 18px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2;
  padding: 0 4px;
}

.goal-border[draggable="true"] {
  cursor: grab;
}

.goal-border[draggable="true"]:active {
  cursor: grabbing;
}

.goal-border.dragging {
  opacity: 0.3;
  transform: scale(0.97);
}

.goal-border.drag-over {
  outline: 2px dashed var(--color-info, #60a5fa);
  outline-offset: 2px;
}

.goal-card {
  background-color: var(--bg-surface);
  border-radius: 8px;
  padding: 12px;
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.1);
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
}

.card-icon-wrapper {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
}

.card-icon {
  width: 100px;
  height: 100px;
  border-radius: 12px;
  object-fit: cover;
}

.card-name {
  font-size: 12px;
  font-weight: 600;
  text-align: center;
  margin: 8px 0;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  flex: 0 0 auto;
  max-height: 30px;
}

.card-actions {
  display: flex;
  gap: 6px;
  flex: 0 0 auto;
}

.action-btn {
  background: rgba(0, 0, 0, 0.1);
  border: none;
  border-radius: 6px;
  padding: 6px;
  cursor: pointer;
  transition: background 0.2s, transform 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
}

.action-btn svg {
  width: 16px;
  height: 16px;
  color: var(--text);
}

.action-btn:hover {
  background: rgba(0, 0, 0, 0.2);
  transform: scale(1.1);
}

.action-btn.edit-btn:hover svg {
  color: var(--color-info);
}

.action-btn.hide-btn:hover svg {
  color: var(--text-muted);
}

.action-btn.complete-btn:hover svg {
  color: var(--color-success);
}

.action-btn.delete-btn:hover svg {
  color: var(--color-danger);
}
</style>
