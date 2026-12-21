<template>
    <div class="final-material-needs">
        <h2>{{ tUI('final.title') }}</h2>

        <!-- Crafting Plan Section -->
        <div class="crafting-plan" v-if="hasCraftingActions">
            <h3 class="crafting-plan-title">{{ tUI('final.crafting_plan') }}</h3>
            <div class="crafting-plan-body">
                <!-- Synthesis actions -->
                <div class="crafting-group" v-if="craftingActions.synthesis.length > 0">
                    <span class="crafting-group-label crafting-synth-label">{{ tUI('final.crafting_synth') }}</span>
                    <div class="crafting-actions-row">
                        <div class="crafting-action" v-for="(action, i) in craftingActions.synthesis" :key="'s'+i">
                            <img v-if="getMaterialIcon(action.fromId)" :src="getMaterialIcon(action.fromId)" class="crafting-icon" />
                            <span class="crafting-qty">×{{ action.fromQty }}</span>
                            <span class="crafting-arrow">→</span>
                            <img v-if="getMaterialIcon(action.toId)" :src="getMaterialIcon(action.toId)" class="crafting-icon" />
                            <span class="crafting-qty crafting-qty-result">×{{ action.toQty }}</span>
                        </div>
                    </div>
                </div>
                <!-- Decomposition actions (only for games that support it) -->
                <div class="crafting-group" v-if="supportsDecomposition && craftingActions.decomposition.length > 0">
                    <span class="crafting-group-label crafting-decomp-label">{{ tUI('final.crafting_decomp') }}</span>
                    <div class="crafting-actions-row">
                        <div class="crafting-action" v-for="(action, i) in craftingActions.decomposition" :key="'d'+i">
                            <img v-if="getMaterialIcon(action.fromId)" :src="getMaterialIcon(action.fromId)" class="crafting-icon" />
                            <span class="crafting-qty">×{{ action.fromQty }}</span>
                            <span class="crafting-arrow">→</span>
                            <img v-if="getMaterialIcon(action.toId)" :src="getMaterialIcon(action.toId)" class="crafting-icon" />
                            <span class="crafting-qty crafting-qty-result">×{{ action.toQty }}</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- Box Opening Plan: owned boxes are not counted as materials. The shortage
             below stays as it is; this says which boxes to open to cover it. -->
        <div class="box-plan" v-if="boxSteps.length > 0">
            <h3 class="box-plan-title"><i class="fas fa-box-open"></i> {{ tUI('final.box_plan') }}</h3>
            <p class="box-plan-summary">{{ boxPlanSummary }}</p>
            <div class="box-plan-steps">
                <div class="box-step" v-for="step in boxSteps" :key="step.boxId + ':' + (step.choice ?? '')">
                    <div class="box-step-source" :title="materialName(step.boxId)">
                        <img v-if="getMaterialIcon(step.boxId)" :src="getMaterialIcon(step.boxId)" class="crafting-icon" />
                        <span class="box-step-name">{{ materialName(step.boxId) }}</span>
                        <span class="crafting-qty">×{{ step.count }}</span>
                    </div>
                    <span class="crafting-arrow">→</span>
                    <span v-if="step.type === 'select'" class="box-step-pick">{{ tUI('final.box_pick') }}</span>
                    <div class="box-step-gains">
                        <span class="box-gain" v-for="(qty, gid) in step.gains" :key="gid" :title="materialName(gid)">
                            <img v-if="getMaterialIcon(gid)" :src="getMaterialIcon(gid)" class="crafting-icon" />
                            <span class="crafting-qty crafting-qty-result">×{{ qty.toLocaleString() }}</span>
                        </span>
                    </div>
                    <button type="button" class="box-open-btn" @click="emit('openBoxes', step)">
                        {{ tUI('final.box_open') }}
                    </button>
                </div>
            </div>
        </div>

        <!-- Substitutes: the game spends them on whatever is still short, so there is
             nothing to press — this only says what they will cover. -->
        <div class="box-plan substitute-plan" v-if="substituteUses.length > 0">
            <h3 class="box-plan-title"><i class="fas fa-exchange-alt"></i> {{ tUI('final.substitute_plan') }}</h3>
            <p class="box-plan-summary">{{ substitutePlanSummary }}</p>
            <div class="box-plan-steps">
                <div class="box-step" v-for="use in substituteUses" :key="use.substituteId + ':' + use.materialId">
                    <div class="box-step-source" :title="materialName(use.substituteId)">
                        <img v-if="getMaterialIcon(use.substituteId)" :src="getMaterialIcon(use.substituteId)" class="crafting-icon" />
                        <span class="box-step-name">{{ materialName(use.substituteId) }}</span>
                        <span class="crafting-qty">×{{ use.count }}</span>
                    </div>
                    <span class="crafting-arrow">→</span>
                    <div class="box-step-gains">
                        <span class="box-gain" :title="materialName(use.materialId)">
                            <img v-if="getMaterialIcon(use.materialId)" :src="getMaterialIcon(use.materialId)" class="crafting-icon" />
                            <span class="crafting-qty crafting-qty-result">×{{ use.covers.toLocaleString() }}</span>
                        </span>
                    </div>
                </div>
            </div>
        </div>

        <!-- Total Material Calculation Section -->
        <!-- Hidden for games with no stamina resource: both figures are denominated
             in stamina, so there is nothing meaningful to show. Per-category run
             counts below remain valid. -->
        <div class="summary-container" v-if="hasStamina">
            <div class="summary-card">
                <h3><i class="fas fa-fire"></i> {{ tUI('final.total_required') }} {{ staminaName }}</h3>
                <p>{{ totalValues.totalResin }}</p>
            </div>
            <!-- Weekly bosses are capped per week (per-game stamina.weeklyLimit), so they are
                 counted in weeks next to the stamina days instead of being folded into them -->
            <div class="summary-card">
                <h3><i class="fas fa-clock"></i> {{ tUI('final.estimated_days') }}</h3>
                <p class="estimated-total">
                    <span class="total-days">{{ totalValues.totalDays }} {{ tUI('final.days') }}</span>
                    <span v-if="totalValues.totalWeeks > 0" class="total-weeks"> / {{ totalValues.totalWeeks }} {{ totalValues.totalWeeks === 1 ? tUI('final.week') : tUI('final.weeks') }}</span>
                </p>
            </div>
        </div>

        <div class="final-container">
            <div class="category-card" v-for="(category, categoryName) in categorizedMaterials" :key="categoryName"
                v-show="categoryHasRequiredMaterials(category)">
                <h2 class="category-title">{{ translateCategoryName(category.name) }}</h2>

                <div class="subcategory-list">

                    <div class="subcategory-card" v-for="(subCategory, subCategoryName) in category.subCategories"
                        :key="subCategoryName"
                        v-show="hasRequiredMaterials(category, subCategory)">

                        <h3 v-if="category.name !== subCategory.name">{{ translateCategoryName(subCategory.name) }}</h3>

                                                <div class="estimate-container" v-if="(estimate = getEstimates(category, subCategory))">
                            <!-- Endfield Forgery: ティア別表示 -->
                            <template v-if="estimate.isTierSeparated">
                                <div class="tier-estimate tier2-estimate" v-if="estimate.tier2.need > 0">
                                    <p class="tier-label">{{ tUI('final.tier') }}2 ({{ estimate.tier2.need }})</p>
                                    <p>{{ tUI('final.runs') }}: {{ estimate.tier2.runs }} ({{ estimate.tier2.resin }} {{ staminaName }})</p>
                                </div>
                                <div class="tier-estimate tier3-estimate" v-if="estimate.tier3.need > 0">
                                    <p class="tier-label">{{ tUI('final.tier') }}3 ({{ estimate.tier3.need }})</p>
                                    <p>{{ tUI('final.runs') }}: {{ estimate.tier3.runs }} ({{ estimate.tier3.resin }} {{ staminaName }})</p>
                                </div>
                                <div class="tier-total">
                                    <p><strong>{{ tUI('final.total') }}: {{ estimate.run }} {{ tUI('final.runs') }}, {{ estimate.resin }} {{ staminaName }}</strong></p>
                                    <p>{{ tUI('final.estimated_days') }}: <span class="font-semibold">{{ estimate.date }}</span></p>
                                </div>
                            </template>
                            <!-- Endfield Player EXP: Choice別表示 -->
                            <template v-else-if="estimate.isChoiceSeparated">
                                <div class="tier-estimate early-estimate" v-if="estimate.early.need > 0">
                                    <p class="tier-label">Combat Record (Lv.1-60) - {{ estimate.early.need.toLocaleString() }} EXP</p>
                                    <p>{{ tUI('final.runs') }}: {{ estimate.early.runs }} ({{ estimate.early.resin }} {{ staminaName }})</p>
                                </div>
                                <div class="tier-estimate late-estimate" v-if="estimate.late.need > 0">
                                    <p class="tier-label">Cognitive Carrier (Lv.61-90) - {{ estimate.late.need.toLocaleString() }} EXP</p>
                                    <!-- below the dungeon level that drops it: no run count, only a notice -->
                                    <p v-if="estimate.late.requiresLevel" class="estimate-note">
                                        {{ tUI('final.exp_requires_dungeon_level').replace('{level}', estimate.late.requiresLevel) }}
                                    </p>
                                    <p v-else>{{ tUI('final.runs') }}: {{ estimate.late.runs }} ({{ estimate.late.resin }} {{ staminaName }})</p>
                                </div>
                                <div class="tier-total" v-if="estimate.run > 0 || !estimate.late.requiresLevel">
                                    <p><strong>{{ tUI('final.total') }}: {{ estimate.run }} {{ tUI('final.runs') }}, {{ estimate.resin }} {{ staminaName }}</strong></p>
                                    <p>{{ tUI('final.estimated_days') }}: <span class="font-semibold">{{ estimate.date }}</span></p>
                                </div>
                            </template>
                            <!-- 通常表示 (WW / Endfield non-forgery) -->
                            <template v-else>
                                <!-- No farming route at all (e.g. DNA's event-only
                                     Twilight Tread, WW's open-world gathering). Run
                                     counts would read as 0 and look like "nothing
                                     needed", so say it outright — and say *why* only
                                     when the rate declares a source. -->
                                <p v-if="estimate.unobtainable" class="estimate-unobtainable">
                                    {{ unobtainableLabel(estimate) }}
                                </p>
                                <!-- blocked: the picked stage can't reach a needed tier — the note says so -->
                                <template v-else-if="!estimate.blocked">
                                    <p>{{ tUI('final.estimated_runs') }}: {{ estimate.run }}</p>
                                    <p v-if="hasStamina">{{ tUI('final.estimated_stamina') }} {{ staminaName }}: {{ estimate.resin }}</p>
                                    <template v-if="hasStamina">
                                        <p v-if="!isWeeklyBoss(category.name, subCategory.name)">
                                            {{ tUI('final.estimated_time') }}:
                                            <span class="font-semibold">{{ estimate.date }} {{ tUI('final.days') }}</span>
                                        </p>
                                        <p v-else>
                                            {{ tUI('final.estimated_date') }}:
                                            <span class="font-semibold">{{ estimate.date }} {{ estimate.date === 1 ? tUI('final.week') : tUI('final.weeks') }}</span>
                                        </p>
                                    </template>
                                </template>
                                <p v-if="estimate.note" class="estimate-note">{{ estimate.note }}</p>
                            </template>
                        </div>

                        <ul class="materials-grid">
                            <!-- player_exp ?먮뒗 weapon_exp 泥섎━ -->
                                                        <!-- EXPカテゴリ: クリックでダイアログ表示 -->
                            <template v-if="isExpCategory(category.name)">
                                <li
                                    class="material-card clickable"
                                    :class="{ 'box-resolvable': isCoverResolved(category.name) }"
                                    v-show="totalExpNeed(category) > 0"
                                    @click="openExpDialog(category, subCategory)"
                                >
                                    <div class="material-info">
                                        <img v-if="getMaterialIcon(category.name)" :src="getMaterialIcon(category.name)"
                                            alt="material icon" class="material-icon" />
                                        <div class="material-quantity-container">
                                            <!-- 不足EXP量のみ表示 -->
                                            <span class="need-number">
                                                {{ totalExpNeed(category).toLocaleString() }}
                                            </span>
                                            <div class="conversion-info" v-if="boxCoverOf(category.name) > 0">
                                                <span class="conv-badge conv-box" :title="boxBadgeTitle(category.name)">
                                                    <i class="fas fa-box-open"></i> {{ boxBadgeText(category.name) }}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </li>
                            </template>

                            <!-- common?대굹 forgery 移댄뀒怨좊━媛 ?꾨땶 寃쎌슦 -->
                            <template v-else-if="category.name !== 'common' && category.name !== 'forgery'">
                                <!-- common/forgery以外: クリックでダイアログ表示、Complete非表示 -->
                                <li
                                    class="material-card clickable"
                                    :class="{ 'box-resolvable': isCoverResolved(task.id) }"
                                    v-for="task in sortedTasks(subCategory.task)"
                                    :key="task.id"
                                    v-show="!isTaskComplete(task)"
                                    @click="openItemDialog(task, category, subCategory.id)"
                                >
                                    <div class="material-info">
                                        <img v-if="getMaterialIcon(task.id)" :src="getMaterialIcon(task.id)"
                                            alt="material icon" class="material-icon" />
                                        <div class="material-quantity-container">
                                            <!-- 不足量のみ表示 -->
                                            <span class="need-number">
                                                {{ calculateActualNeed(task).toLocaleString() }}
                                            </span>
                                            <div class="conversion-info" v-if="hasConversionInfo(task)">
                                                <span class="conv-badge conv-synth" v-if="task.synthesize > 0" :title="'Synthesized from lower tier'">
                                                    <i class="fas fa-cogs"></i> +{{ task.synthesize }}
                                                </span>
                                                <span class="conv-badge conv-decomp-out" v-if="supportsDecomposition && task.decomposedConsumed > 0" :title="'Decomposed into lower tier'">
                                                    <i class="fas fa-arrow-down"></i> -{{ task.decomposedConsumed }}
                                                </span>
                                                <span class="conv-badge conv-decomp-in" v-if="supportsDecomposition && task.decomposedGained > 0" :title="'Received from higher tier decomposition'">
                                                    <i class="fas fa-arrow-up"></i> +{{ task.decomposedGained }}
                                                </span>
                                                <span class="conv-badge conv-box" v-if="boxCoverOf(task.id) > 0" :title="boxBadgeTitle(task.id)">
                                                    <i class="fas fa-box-open"></i> {{ boxBadgeText(task.id) }}
                                                </span>
                                                <span class="conv-badge conv-sub" v-if="substituteCoverOf(task.id) > 0" :title="substituteBadgeTitle(task.id)">
                                                    <i class="fas fa-exchange-alt"></i> {{ substituteBadgeText(task.id) }}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </li>
                            </template>

                            <!-- common/forgeryカテゴリ: Tiered表示対応 -->
                            <template v-else>
                                <li
                                    class="material-card clickable"
                                    :class="{ 'box-resolvable': isCoverResolved(task.id) }"
                                    v-for="task in sortedTasks(subCategory.task)"
                                    :key="task.id"
                                    v-show="!isTaskComplete(task)"
                                    @click="openItemDialog(task, category, subCategory.id)"
                                >
                                    <div class="material-info">
                                        <img v-if="getMaterialIcon(task.id)" :src="getMaterialIcon(task.id)"
                                            alt="material icon" class="material-icon" />
                                        <div class="material-quantity-container">
                                            <!-- 不足量のみ表示 -->
                                            <span class="need-number">
                                                {{ calculateActualNeed(task).toLocaleString() }}
                                            </span>
                                            <div class="conversion-info" v-if="hasConversionInfo(task)">
                                                <span class="conv-badge conv-synth" v-if="task.synthesize > 0" :title="'Synthesized from lower tier'">
                                                    <i class="fas fa-cogs"></i> +{{ task.synthesize }}
                                                </span>
                                                <span class="conv-badge conv-decomp-out" v-if="supportsDecomposition && task.decomposedConsumed > 0" :title="'Decomposed into lower tier'">
                                                    <i class="fas fa-arrow-down"></i> -{{ task.decomposedConsumed }}
                                                </span>
                                                <span class="conv-badge conv-decomp-in" v-if="supportsDecomposition && task.decomposedGained > 0" :title="'Received from higher tier decomposition'">
                                                    <i class="fas fa-arrow-up"></i> +{{ task.decomposedGained }}
                                                </span>
                                                <span class="conv-badge conv-box" v-if="boxCoverOf(task.id) > 0" :title="boxBadgeTitle(task.id)">
                                                    <i class="fas fa-box-open"></i> {{ boxBadgeText(task.id) }}
                                                </span>
                                                <span class="conv-badge conv-sub" v-if="substituteCoverOf(task.id) > 0" :title="substituteBadgeTitle(task.id)">
                                                    <i class="fas fa-exchange-alt"></i> {{ substituteBadgeText(task.id) }}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </li>
                            </template>
                        </ul>

                    </div><!--subcategory-card End-->
                </div><!--subcategory-list End-->
            </div><!--category-card End-->
        </div><!--final-container End-->

        <!-- ItemDialog: 詳細表示用ダイアログ -->
        <ItemDialog
            :visible="dialogVisible"
            :item="selectedItem"
            :relatedItems="selectedRelatedItems"
            :getMaterialQuantity="getMaterialQuantity"
            :supportsDecomposition="supportsDecomposition"
            @close="closeDialog"
            @updateInventory="handleDialogUpdateInventory"
        />
    </div> <!--final-material-needs End-->
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch } from "vue";
import { storeToRefs } from 'pinia';
import {
    findMaterial,
    calculatePlayerExp,
    getMaterialField,
    getMaterialFieldById
} from "@/services/materialHelper/index";
import { useInventoryStore } from "@/store/inventory";
import { useGameStore } from "@/store/game";
import { useUserProfileStore } from "@/store/userProfile";
import { useLocale } from '@/composables/useLocale';
import logger from '@/utils/logger';
import { resolveStagedRates, runsForTiers, settleStock } from '@/services/farmingStages';
import { isWeeklyBoss, weeklyLimitOf, weeksForRuns } from '@/services/weeklyBoss';
import ItemDialog from './ItemDialog.vue';

// i18n翻訳関数を取得
const { tUI, tMaterial } = useLocale();

// カテゴリ名の翻訳ヘルパー関数
const translateCategoryName = (categoryName) => {
    const translated = tUI(`category.${categoryName}`);
    // 翻訳キーが見つからない場合は元の名前を返す
    return translated !== `category.${categoryName}` ? translated : categoryName;
};

const inventoryStore = useInventoryStore();
const { inventory } = storeToRefs(inventoryStore);  // Reactive inventory reference
const gameStore = useGameStore();
const userProfileStore = useUserProfileStore();

// ゲームConfig取得
const gameConfig = computed(() => {
    return gameStore.currentGame?.config || {};
});

const supportsDecomposition = computed(() => gameConfig.value?.materials?.synthesis?.supportsDecomposition ?? false);
const tieredSubCategories = computed(() => gameConfig.value?.materials?.tiers || gameStore.getData('tiers') || {});
const isTieredTask = (task) => task && task.subCategory != null && (task.subCategory in tieredSubCategories.value);

// Games with no stamina resource set config.stamina = null. Everything measured
// in stamina (daily limit, estimated days) is hidden for them; run counts stay.
const hasStamina = computed(() => Boolean(gameConfig.value?.stamina));

const useDynamicFarmingRates = computed(() => {
    return gameConfig.value.uiHandlers?.useDynamicFarmingRates || false;
});

// Dungeon level for games whose rates come from config.getDungeonRates (Endfield).
// Picked in Settings (FarmingStageSetting), stored in userProfile.dungeonLevels.
const selectedDungeonLevel = computed(() => userProfileStore.dungeonLevels?.forgery_skill ?? 5);

// スタミナ名（ゲーム固有翻訳）
const staminaName = computed(() => {
    const translated = tUI('stamina.name');
    // 翻訳が見つからない場合はconfig.stamina.nameを使用
    if (translated === 'stamina.name') {
        return gameConfig.value?.stamina?.name || 'Stamina';
    }
    return translated;
});

// カテゴリ別ダンジョンデータ取得 (configにgetDungeonDataBySubCategoryがある場合)
const getDungeonDataForCategory = (subCategory, level = selectedDungeonLevel.value) => {
    const config = gameConfig.value;
    if (!config?.getDungeonDataBySubCategory) return null;
    return config.getDungeonDataBySubCategory(subCategory, level);
};

// 動的expカテゴリマッピング: materials.jsonでvalueフィールドを持つカテゴリを自動検出
const expCategoryMaterials = computed(() => {
    const materials = gameStore.getData('materials') || {};
    const result = {};

    // 全カテゴリをスキャンしてvalue > 0のフィールドを持つものをexp扱い
    // (value: 0 は実際のEXPではないため除外 — 例: MSDのforgeryアイテム)
    Object.entries(materials).forEach(([categoryName, categoryData]) => {
        const firstItem = Object.values(categoryData || {})[0];
        if (firstItem && typeof firstItem.value === 'number' && firstItem.value > 0) {
            // このカテゴリはexpカテゴリ
            const mapping = {};
            Object.values(categoryData).forEach(material => {
                if (material.game_id && material.value) {
                    mapping[material.game_id] = material.value;
                }
            });
            result[categoryName] = mapping;
        }
    });

    return result;
});

// カテゴリがexpカテゴリかどうかを判定
const isExpCategory = (categoryName) => {
    return categoryName in expCategoryMaterials.value;
};

// カテゴリに応じたexp材料を取得 (動的)
const getExpMaterialForCategory = (categoryName) => {
    return expCategoryMaterials.value[categoryName] || {};
};

// Get stamina config from current game (uses custom dailyStamina from userProfile if set)
const getStaminaConfig = () => {
    const gameCfg = gameStore.currentGame?.config;
    const config = gameCfg?.stamina || {
        dailyLimit: 240,
        // Stamina-less games publish farmingRates at the config root — effort is
        // counted in runs, so the rates still exist even with no stamina block.
        farmingRates: gameCfg?.farmingRates || {},
    };
    return {
        ...config,
        dailyLimit: userProfileStore.dailyStamina,
    };
};

const runCache = ref({}); // Cache for runs
// Staged tier plan per subcategory (stage, synthesised / unreachable tiers) for the estimate note
const stagePlanCache = ref({});
const dateCache = ref({}); // Cache for dates
const resinCache = ref({}); // Cache for resin

const categorizedMaterials = ref({});

// ItemDialog用の状態
const dialogVisible = ref(false);
const selectedItem = ref({});
const selectedRelatedItems = ref([]);

// アイテムが完了状態かどうか判定
const isTaskComplete = (task) => {
    if (!task.need || task.need <= 0) return false;
    // Tiered materials: shortage (final_needs) already accounts for cross-tier synthesis,
    // so it is the source of truth for both decomposition and synthesis-only games.
    if (isTieredTask(task) && task.shortage !== undefined) {
        return task.shortage <= 0;
    }
    const owned = getMaterialQuantity(task.id);
    const synthesize = task.synthesize || 0;
    return (owned + synthesize) >= task.need;
};

// 実際の不足量を計算
const calculateActualNeed = (task) => {
    if (isTieredTask(task) && task.shortage !== undefined) {
        return Math.max(0, task.shortage);
    }
    return Math.max(0, task.need - getMaterialQuantity(task.id) - (task.synthesize || 0));
};

// カードに合成・分解情報を表示するか判定
const hasConversionInfo = (task) => {
    if (!task) return false;
    if (task.synthesize > 0) return true;
    if (boxCoverOf(task.id) > 0 || substituteCoverOf(task.id) > 0) return true;
    if (supportsDecomposition.value && (task.decomposedConsumed > 0 || task.decomposedGained > 0)) return true;
    return false;
};

// タスクをtier順にソート
const sortedTasks = (tasks) => {
    return [...tasks].sort((a, b) => (a.tier || 0) - (b.tier || 0));
};

// サブカテゴリに必要な材料があるかどうか判定
const hasRequiredMaterials = (category, subCategory) => {
    // EXPカテゴリの場合
    if (isExpCategory(category.name)) {
        return totalExpNeed(category) > 0;
    }
    // 通常カテゴリの場合: 1つでも未完了のタスクがあればtrue
    return subCategory.task.some(task => !isTaskComplete(task));
};

// カテゴリに必要な材料があるかどうか判定 (全サブカテゴリをチェック)
const categoryHasRequiredMaterials = (category) => {
    return category.subCategories.some(subCategory => hasRequiredMaterials(category, subCategory));
};

// 同じCategory+SubCategoryの全ティアを静的materials DBから構築する
// (subCategory.taskは「最終必要量に残ったティア」のみを含むため、
//  上位ティア単独クリック時にラインナップが欠ける問題への対策)
const buildFullTierLineup = (category, subCategory) => {
    const materialsDb = gameStore.getData('materials') || {};
    const categoryData = materialsDb[category.name];
    if (!categoryData) return null;

    // 必要量データ(need/synthesize等)はsubCategory.taskから引く
    const taskById = {};
    subCategory.task.forEach(t => { taskById[t.id] = t; });

    // 同一SubCategoryに属するDB材料を全て収集
    const dbItems = Object.values(categoryData).filter(
        m => m && m.SubCategory === subCategory.id && m.game_id != null
    );
    if (!dbItems.length) return null;

    return dbItems.map(m => {
        const existing = taskById[m.game_id] || {};
        const item = {
            id: m.game_id,
            name: existing.name ?? m.label ?? m.game_id,
            need: existing.need ?? 0,
            owned: getMaterialQuantity(m.game_id),
            synthesize: existing.synthesize ?? 0,
            synthesisConsumed: existing.synthesisConsumed ?? 0,
            decomposedConsumed: existing.decomposedConsumed ?? 0,
            decomposedGained: existing.decomposedGained ?? 0,
            tier: m.tier ?? existing.tier ?? null,
            shortage: existing.shortage ?? 0,
            subCategory: subCategory.id,
            icon: getMaterialIcon(m.game_id),
        };
        // The dialog must not re-derive the shortage from need/owned: owned is the
        // pre-synthesis stock, part of which the engine already spent on higher tiers.
        return { ...item, actualNeed: calculateActualNeed(item) };
    });
};

// ItemDialogを開く
const openItemDialog = (task, category, subCategoryId) => {
    // IDで正確なsubcategoryを検索 (Vue reactiveクロージャの参照問題を回避)
    const subCategory = category.subCategories.find(sc => sc.id === subCategoryId);
    if (!subCategory) return;

    // ティアラインナップは静的DBの全ティアから構築 (必要量に残ったティアのみのsubCategory.taskではなく)
    // → 上位ティア単独クリック時も全ティアが表示され、クリックしたティアに依存しなくなる
    const fullLineup = buildFullTierLineup(category, subCategory);
    const lineupItems = (fullLineup && fullLineup.length) ? fullLineup : subCategory.task;

    // ティアがあるラインナップかどうか判定
    // 複数の異なるティアがある場合のみ、同じsubcategoryのアイテムを全て表示
    const tiers = lineupItems.map(t => t.tier).filter(t => t !== undefined && t !== null);
    const uniqueTiers = new Set(tiers);
    const isTieredLineup = tiers.length > 1 && uniqueTiers.size > 1;

    if (isTieredLineup) {
        // ティア付きラインナップ: SubCategory名をタイトルに
        selectedItem.value = {
            ...task,
            name: subCategory.name, // SubCategory名をタイトルに使用
            owned: getMaterialQuantity(task.id),
            actualNeed: calculateActualNeed(task),
            icon: getMaterialIcon(task.id),
            boxCovered: boxCoverOf(task.id),
            substituteCovered: substituteCoverOf(task.id),
        };
        // 全ティアを表示
        selectedRelatedItems.value = lineupItems.map(t => ({
            ...t,
            owned: getMaterialQuantity(t.id),
            actualNeed: t.actualNeed ?? calculateActualNeed(t),
            icon: getMaterialIcon(t.id),
            boxCovered: boxCoverOf(t.id),
            substituteCovered: substituteCoverOf(t.id),
        }));
    } else {
        // 独立アイテム: 単体で表示
        selectedItem.value = {
            ...task,
            owned: getMaterialQuantity(task.id),
            actualNeed: calculateActualNeed(task),
            icon: getMaterialIcon(task.id),
            boxCovered: boxCoverOf(task.id),
            substituteCovered: substituteCoverOf(task.id),
        };
        selectedRelatedItems.value = [];
    }

    dialogVisible.value = true;
};

// EXPカテゴリ用ダイアログを開く
const openExpDialog = (category, subCategory) => {
    const materials = gameStore.getData('materials') || {};
    const expCategory = materials[category.name] || {};

    // EXP材料をリスト化（value昇順でソート: 低い方が上）
    const expItems = Object.values(expCategory)
        .filter(item => item.game_id)
        .sort((a, b) => (a.value || 0) - (b.value || 0))
        .map(item => ({
            id: item.game_id,
            name: item.label || item.game_id,
            need: subCategory.task[0]?.need || 0, // EXPは総量で管理
            owned: getMaterialQuantity(item.game_id),
            icon: item.icon,
            tier: item.tier || 1,
            expValue: item.value || 0,
        }));

    // 最初のアイテムをselectedItemに
    if (expItems.length > 0) {
        selectedItem.value = {
            ...expItems[0],
            name: category.name, // カテゴリ名をタイトルに
        };
        selectedRelatedItems.value = expItems;
    }

    dialogVisible.value = true;
};

// ダイアログを閉じる
const closeDialog = () => {
    dialogVisible.value = false;
    selectedItem.value = {};
    selectedRelatedItems.value = [];
};

// ダイアログからのインベントリ更新
const handleDialogUpdateInventory = (data) => {
    emit("updateInventory", data);

    // Mirror what the store is about to do: `add` stacks on the displayed stock,
    // `set` replaces it. Getting this wrong would show a number the store disagrees with.
    const applyOwned = (owned) =>
        data.mode === 'set' ? data.quantity : (owned || 0) + data.quantity;

    if (selectedItem.value.id === data.id) {
        selectedItem.value.owned = applyOwned(selectedItem.value.owned);
    }
    // relatedItemsも更新
    selectedRelatedItems.value = selectedRelatedItems.value.map(item => {
        if (item.id === data.id) {
            return { ...item, owned: applyOwned(item.owned) };
        }
        return item;
    });
    // 保存後はダイアログを閉じる
    closeDialog();
};

const resetCaches = () => {
    runCache.value = {};  // Clear cache
    stagePlanCache.value = {};
    resinCache.value = {};
    dateCache.value = {};
};

const getEstimates = (category, subCategory) => {
    const data = {
        name: category.name,
        subcategory: subCategory.id,
        subCategories: {[subCategory.id]: subCategory}
    };

    // config.uiHandlers.useTierSeparatedEstimatesでティア分離表示判定
    const useTierSeparated = gameConfig.value.uiHandlers?.useTierSeparatedEstimates?.(category) || false;
    if (useTierSeparated) {
        return getTierSeparatedForgeryEstimates(subCategory);
    }

    // config.uiHandlers.useChoiceSeparatedEstimatesでChoice分離表示判定 (player_exp)
    const useChoiceSeparated = gameConfig.value.uiHandlers?.useChoiceSeparatedEstimates?.(category) || false;
    if (useChoiceSeparated) {
        // early と late は同じダンジョン: 合算 estimate はどちらか一方のカードに出す
        if (!carriesSharedEstimate(category)) return null;
        return getChoiceSeparatedExpEstimates(category, subCategory);
    }

    const rate = GetRateValueForCategory(data);
    const run = esimatedRun.value(data);
    return {
        run,
        resin: esimatedResin.value(data),
        date: esimatedDate.value(data),
        isTierSeparated: false,
        unobtainable: rate.declaredUnobtainable,
        unobtainableSource: rate.unobtainableSource,
        note: stageNote(stagePlanCache.value[data.subcategory]),
        blocked: stagePlanCache.value[data.subcategory]?.blockedTier != null,
    };
};

// What the picked farming stage means for this estimate: which tiers it can only reach by
// synthesis, or which tier it can't reach at all (pick another stage in Settings).
const stageNote = (plan) => {
    if (!plan || plan.stage == null) return null;
    const fill = (key, values) => Object.entries(values)
        .reduce((text, [k, v]) => text.replaceAll(`{${k}}`, v), tUI(key));
    if (plan.blockedTier != null) {
        return fill('final.stage_blocked', { stage: plan.stage, tier: plan.blockedTier });
    }
    if (plan.synthesizedTiers.length > 0) {
        return fill('final.stage_synthesis_only', {
            stage: plan.stage, tiers: plan.synthesizedTiers.map((t) => `T${t}`).join(', '),
        });
    }
    return fill('final.stage_used', { stage: plan.stage });
};

// Why a material has no farming route differs per game and per category — open
// world gathering, shop, quest, event-only. The rate declares it via `source`;
// without one we only claim there is no farming route, never a reason.
const unobtainableLabel = (estimate) => {
    const source = estimate?.unobtainableSource;
    if (!source) return tUI('final.unobtainable');
    const key = `final.unobtainable.${source}`;
    const label = tUI(key);
    // tUI echoes the key back when the translation is missing
    return label === key ? tUI('final.unobtainable') : label;
};

// ティア分離Estimated計算 (configでhasTierChoiceをサポートするゲーム用)
const getTierSeparatedForgeryEstimates = (subCategory) => {
    const dungeonData = getDungeonDataForCategory(subCategory.id);
    if (!dungeonData) {
        // SubCategoryがない場合、proto_skillをフォールバックとして使用
        const fallbackData = getDungeonDataForCategory('proto_skill');
        if (!fallbackData) {
            return { run: 0, resin: 0, date: 0, isTierSeparated: false };
        }
    }

    const data = dungeonData || getDungeonDataForCategory('proto_skill');
    const { stamina, tier2: tier2Drops, tier3: tier3Drops, hasTierChoice } = data;

    // task에서 tier별 필요량 추출: the shortage the cards show, with the plan's spare lower
    // tiers put towards it — the same numbers as the main estimate. (need − task.owned only
    // works without tier synthesis: once a chain is synthesised, task.owned is the stock
    // *after* the plan. Endfield, the one user of this path, has no chains today.)
    const tierShortage = tierShortageOf(subCategory.task, subCategory.id);
    const tier2Need = tierShortage[2] || 0;
    const tier3Need = tierShortage[3] || 0;

    // Lv.3 미만: tier3 선택 불가, tier2만 파밍
    if (!hasTierChoice) {
        const totalRuns = tier2Drops > 0 ? Math.ceil((tier2Need + tier3Need * 3) / tier2Drops) : 0;
        const totalResin = totalRuns * stamina;
        const dailyLimit = getStaminaConfig().dailyLimit;
        const totalDays = Math.ceil(totalResin / dailyLimit);

        return {
            run: totalRuns,
            resin: totalResin,
            date: totalDays,
            isTierSeparated: false,
            note: 'Lv.3+ required for tier selection',
        };
    }

    // Lv.3 이상: tier2와 tier3 분리 계산
    const tier2Runs = tier2Drops > 0 ? Math.ceil(tier2Need / tier2Drops) : 0;
    const tier3Runs = tier3Drops > 0 ? Math.ceil(tier3Need / tier3Drops) : 0;
    const totalRuns = tier2Runs + tier3Runs;
    const tier2Resin = tier2Runs * stamina;
    const tier3Resin = tier3Runs * stamina;
    const totalResin = tier2Resin + tier3Resin;
    const totalDays = Math.ceil(totalResin / getStaminaConfig().dailyLimit);

    return {
        run: totalRuns,
        resin: totalResin,
        date: totalDays,
        isTierSeparated: true,
        // Spare T2 credited to a T3 shortage can leave a fraction; runs use it as is,
        // the label shows whole materials
        tier2: {
            need: Math.ceil(tier2Need - 1e-9),
            runs: tier2Runs,
            resin: tier2Resin,
            drops: tier2Drops,
        },
        tier3: {
            need: Math.ceil(tier3Need - 1e-9),
            runs: tier3Runs,
            resin: tier3Resin,
            drops: tier3Drops,
        },
        stamina: stamina,
    };
};

// Endfield's early and late EXP share one dungeon, so a single card carries the combined
// estimate: the early one, or the late one once early needs nothing more — the early card is
// hidden then, and the late estimate would otherwise show nowhere and miss the day total.
const carriesSharedEstimate = (category) => {
    if (category.name !== 'player_exp_late') return true;
    const early = categorizedMaterials.value.find((c) => c.name === 'player_exp_early');
    return !early || !categoryHasRequiredMaterials(early);
};

// Choice分離Estimated計算 (player_exp_early/late用)
const getChoiceSeparatedExpEstimates = (category, subCategory) => {
    // Find both player_exp_early and player_exp_late categories
    let earlyCategory = null;
    let lateCategory = null;
    let earlyNeed = 0;
    let lateNeed = 0;

    // EXP still to farm per category: its need less what the owned items of that category are
    // worth, as in the main EXP estimate. (An EXP entry's task.owned is always 0, so need −
    // task.owned counted every owned item as missing.) Early and late items are level-bound,
    // so each covers only its own category's need.
    const ownedExpOf = (categoryName) => Object.entries(getExpMaterialForCategory(categoryName))
        .reduce((sum, [id, exp]) => sum + getMaterialQuantity(id) * exp, 0);
    const needOf = (cat) => cat.subCategories.reduce(
        (sum, sub) => sum + sub.task.reduce((s, task) => s + (task.need || 0), 0), 0);

    categorizedMaterials.value.forEach((cat) => {
        if (cat.name === 'player_exp_early') {
            earlyCategory = cat;
            earlyNeed = Math.max(0, needOf(cat) - ownedExpOf(cat.name));
        } else if (cat.name === 'player_exp_late') {
            lateCategory = cat;
            lateNeed = Math.max(0, needOf(cat) - ownedExpOf(cat.name));
        }
    });

    // Get dungeon data
    const dungeonData = getDungeonDataForCategory('player_exp');
    if (!dungeonData) {
        return { run: 0, resin: 0, date: 0, isChoiceSeparated: false };
    }

    const { stamina, early: earlyDrops, late: lateDrops, hasExpChoice } = dungeonData;

    // Lv.3 미만: 던전이 early(Combat Record)만 드롭. Combat Record는 Lv.1-60 전용이라 late
    // 필요량은 이 레벨에서 파밍할 수 없음 → late는 횟수 대신 "던전 Lv.N부터" 안내, 합계는 early만.
    // (예전엔 early + late 합을 early 드롭으로 나눠서 late까지 파밍되는 것처럼 계산했음)
    if (!hasExpChoice) {
        const earlyRuns = earlyDrops > 0 ? Math.ceil(earlyNeed / earlyDrops) : 0;
        const earlyResin = earlyRuns * stamina;
        const earlyDays = Math.ceil(earlyResin / getStaminaConfig().dailyLimit);

        if (lateNeed <= 0) {
            return { run: earlyRuns, resin: earlyResin, date: earlyDays, isChoiceSeparated: false };
        }
        const lateFrom = Object.values(gameConfig.value?.sharedDungeonCategories || {})
            .find((dungeon) => dungeon.categories?.includes('player_exp_late'))?.choiceAvailableFrom ?? 3;
        return {
            run: earlyRuns,
            resin: earlyResin,
            date: earlyDays,
            isChoiceSeparated: true,
            early: { need: earlyNeed, runs: earlyRuns, resin: earlyResin, drops: earlyDrops },
            late: { need: lateNeed, runs: null, resin: 0, drops: 0, requiresLevel: lateFrom },
            stamina: stamina,
        };
    }

    // Lv.3 이상: early와 late 분리 계산
    const earlyRuns = earlyDrops > 0 ? Math.ceil(earlyNeed / earlyDrops) : 0;
    const lateRuns = lateDrops > 0 ? Math.ceil(lateNeed / lateDrops) : 0;
    const totalRuns = earlyRuns + lateRuns;
    const earlyResin = earlyRuns * stamina;
    const lateResin = lateRuns * stamina;
    const totalResin = earlyResin + lateResin;
    const totalDays = Math.ceil(totalResin / getStaminaConfig().dailyLimit);

    return {
        run: totalRuns,
        resin: totalResin,
        date: totalDays,
        isChoiceSeparated: true,
        early: {
            need: earlyNeed,
            runs: earlyRuns,
            resin: earlyResin,
            drops: earlyDrops,
        },
        late: {
            need: lateNeed,
            runs: lateRuns,
            resin: lateResin,
            drops: lateDrops,
        },
        stamina: stamina,
    };
};

const totalValues = reactive({
    totalResin: 0,
    totalDays: 0,
    totalWeeks: 0,
});

const props = defineProps({
    materials: Object,
    craftingActions: {
        type: Object,
        default: () => ({ synthesis: [], decomposition: [] }),
    },
    // planBoxOpening() result — see src/services/materialHelper/boxPlan.js
    boxPlan: {
        type: Object,
        default: () => ({ steps: [], before: {}, after: {}, covered: {}, resolved: [] }),
    },
    // allocateSubstitutes() result — see src/services/materialHelper/substitutes.js
    substitutePlan: {
        type: Object,
        default: () => ({ uses: [], used: {}, covered: {}, remaining: {}, resolved: [] }),
    },
    // Tiered stock left after the plan, { game_id: qty } (PlannerView). Only the run
    // estimate uses it: spare lower tiers still go into a higher tier the plan could not
    // finish, so they are put towards that shortage before runs are counted.
    tierStock: {
        type: Object,
        default: () => ({}),
    },
});

// The plan's spare stock per tier of a tiered subcategory: { tier: qty }.
const tierStockOf = (subCategoryId) => {
    const stock = {};
    Object.entries(tieredSubCategories.value?.[subCategoryId] || {}).forEach(([tier, entry]) => {
        const qty = Number(props.tierStock?.[entry?.game_id]) || 0;
        if (qty > 0) stock[tier] = qty;
    });
    return stock;
};

// Missing count per tier still to farm: each task's shortage (as the cards show it), less
// the spare lower-tier stock that synthesises up into it (settleStock).
const tierShortageOf = (tasks, subCategoryId) => {
    const shortage = {};
    (tasks || []).forEach((task) => {
        const missing = (task.shortage !== undefined)
            ? Math.max(0, task.shortage)
            : Math.max(0, task.need - getMaterialQuantity(task.id) - (task.synthesize || 0));
        if (missing > 0 && task.tier != null) {
            shortage[task.tier] = (shortage[task.tier] || 0) + missing;
        }
    });
    const ratio = gameConfig.value?.materials?.synthesis?.ratio || 3;
    return settleStock(shortage, tierStockOf(subCategoryId), ratio);
};

const boxSteps = computed(() => props.boxPlan?.steps || []);
const boxResolvedSet = computed(() => new Set((props.boxPlan?.resolved || []).map(String)));

// How much of this material's shortage the box plan covers (0 when boxes don't help)
const boxCoverOf = (id) => props.boxPlan?.covered?.[String(id)] || 0;
const isBoxResolved = (id) => boxResolvedSet.value.has(String(id));
const boxBadgeText = (id) => (isBoxResolved(id) ? '✓' : `-${boxCoverOf(id).toLocaleString()}`);
const boxBadgeTitle = (id) => (isBoxResolved(id)
    ? tUI('final.box_resolves')
    : tUI('final.box_covers').replace('{n}', boxCoverOf(id).toLocaleString()));

const substituteUses = computed(() => props.substitutePlan?.uses || []);
const substituteResolvedSet = computed(() => new Set((props.substitutePlan?.resolved || []).map(String)));

// How much of this material's shortage owned substitutes cover (after the box plan)
const substituteCoverOf = (id) => props.substitutePlan?.covered?.[String(id)] || 0;
const isSubstituteResolved = (id) => substituteResolvedSet.value.has(String(id));
const substituteBadgeText = (id) => (isSubstituteResolved(id) ? '✓' : `-${substituteCoverOf(id).toLocaleString()}`);
const substituteBadgeTitle = (id) => (isSubstituteResolved(id)
    ? tUI('final.substitute_resolves')
    : tUI('final.substitute_covers').replace('{n}', substituteCoverOf(id).toLocaleString()));

// Dashed border: boxes and/or substitutes cover what is left of the shortage
const isCoverResolved = (id) => isBoxResolved(id) || isSubstituteResolved(id);

const substitutePlanSummary = computed(() => {
    const resolved = props.substitutePlan?.resolved?.length || 0;
    const remaining = Object.keys(props.substitutePlan?.remaining || {}).length;
    const text = remaining === 0
        ? tUI('final.substitute_summary_all')
        : tUI('final.substitute_summary');
    return text.replace('{resolved}', resolved).replace('{remaining}', remaining);
});

const materialName = (id) => {
    if (isExpCategory(id)) return translateCategoryName(id);
    return tMaterial(id, getMaterialFieldById(id, 'label') || String(id));
};

const boxPlanSummary = computed(() => {
    const resolved = props.boxPlan?.resolved?.length || 0;
    const remaining = Object.keys(props.boxPlan?.after || {}).length;
    const text = remaining === 0
        ? tUI('final.box_summary_all')
        : tUI('final.box_summary');
    return text.replace('{resolved}', resolved).replace('{remaining}', remaining);
});

const hasCraftingActions = computed(() => {
    const s = props.craftingActions?.synthesis?.length > 0;
    const d = supportsDecomposition.value && props.craftingActions?.decomposition?.length > 0;
    return s || d;
});

const emit = defineEmits(["updateInventory", "openBoxes"]);

// A stage/level picked in Settings changes every estimate
watch(
    () => userProfileStore.dungeonLevels,
    () => {
        resetCaches();
        updateTotalValues();
    },
    { deep: true }
);

watch(
    () => props.materials,
    (newMaterials) => {
        // materials変更時は常にキャッシュをリセット (インベントリ変更・ゲーム切り替え両方に対応)
        resetCaches();
        groupMaterialsByCategoryAndSubCategory(newMaterials);
        updateTotalValues();
    },
    { deep: true }
);

// Spare stock feeds the run estimate only, so a change of it alone just re-estimates
watch(
    () => props.tierStock,
    () => {
        resetCaches();
        updateTotalValues();
    },
    { deep: true }
);

const getMaterialQuantity = (id) => {
    // 숫자/문자열 키 불일치 문제 해결: 둘 다 시도
    const stringKey = String(id);
    const qty = inventory.value[id] ?? inventory.value[stringKey] ?? 0;
    return qty;
};

const totalExpNeed = (category) => {
    if (!category.subCategories) return 0;

    // カテゴリに応じたexp材料を取得
    const expMaterial = getExpMaterialForCategory(category.name);
    let missingTotalExp = 0;

    for (const [subcategoryName, subcategoryData] of Object.entries(category.subCategories)) {
        let missingCalExp = 0, currentTotalExp = 0;

        subcategoryData.task.forEach((task) => {
            missingCalExp = task.need;

            Object.entries(expMaterial).forEach(([id, exp]) => {
                currentTotalExp += (inventory.value[id] || 0) * exp;
            });
        });

        missingTotalExp += Math.max(0, missingCalExp - currentTotalExp);
    }

    return missingTotalExp;
};

// カテゴリの全体必要EXP量を取得 (インベントリに関係なく)
const getTotalExpRequired = (category) => {
    if (!category.subCategories) return 0;

    let totalRequired = 0;
    for (const [subcategoryName, subcategoryData] of Object.entries(category.subCategories)) {
        subcategoryData.task.forEach((task) => {
            totalRequired += task.need || 0;
        });
    }
    return totalRequired;
};

const getMaterialIcon = (materialId) => {
    // 動的expカテゴリの場合、材料データベースから最高ティアを探す
    if (isExpCategory(materialId)) {
        const materials = gameStore.getData('materials') || {};
        const expCategory = materials[materialId];
        if (expCategory) {
            // 最高ティアのアイコンを取得 (value降順で最初のもの)
            const items = Object.values(expCategory).filter(item => item.icon);
            const highestItem = items.reduce((max, item) =>
                (item.value || 0) > (max?.value || 0) ? item : max, null);
            if (highestItem) {
                return highestItem.icon;
            }
        }
        return null;
    }

    return getMaterialFieldById(materialId, 'icon');
};

// Group material data by category and subcategory
const groupMaterialsByCategoryAndSubCategory = (data) => {

    // 理쒖쥌 JSON ?곗씠?곕? ??ν븷 媛앹껜
    const groupedMaterialsMap = {};

        // Extract materials object
    const materials = data?.materials || data || {};

    for (const [materialId, details] of Object.entries(materials)) {
        if (materialId === 'processed') {
            continue;
        }
        logger.debug('Details:', details);

        // Data extraction protection
        let subCategory, category, name, owned, synthesize, need, shortage, synthesisConsumed, decomposedConsumed, decomposedGained;

        // player_exp ?먮뒗 weapon_exp???밸퀎 泥섎━
        if (isExpCategory(materialId)) {
            subCategory = materialId;
            category = materialId;
                        name = materialId; // Name additional
            owned = details.owned || 0;
            synthesize = details.synthesize || 0;
            need = details.need || 0;
            shortage = details.shortage ?? 0;
            synthesisConsumed = details.synthesisConsumed || 0;
            decomposedConsumed = details.decomposedConsumed || 0;
            decomposedGained = details.decomposedGained || 0;
        }

        // ?쇰컲 ?щ즺 泥섎━
        else {
                        // Extract required data
            subCategory = getMaterialFieldById(materialId, 'SubCategory');
            category = getMaterialFieldById(materialId, 'Category');
                        name = getMaterialFieldById(materialId, "label"); // Name additional
            owned = details.owned || 0;
            synthesize = details.synthesize || 0;
            need = details.need || 0;
            shortage = details.shortage ?? 0;
            synthesisConsumed = details.synthesisConsumed || 0;
            decomposedConsumed = details.decomposedConsumed || 0;
            decomposedGained = details.decomposedGained || 0;
        }

                // Initialize category
        if (!groupedMaterialsMap[category]) {
            groupedMaterialsMap[category] = {
                id: category,
                name: category,
                subCategories: {},
            };
        }

                // Initialize subcategory
        if (!groupedMaterialsMap[category].subCategories[subCategory]) {
            groupedMaterialsMap[category].subCategories[subCategory] = {
                id: subCategory,
                name: subCategory,
                task: [],
            };
        }

                // Add task data
        // tierフィールド取得 (common/forgeryのEstimated計算用)
        const tier = getMaterialFieldById(materialId, 'tier');

        groupedMaterialsMap[category].subCategories[subCategory].task.push({
            id: materialId,
            name: name,
            need: need,
            owned: owned,
            synthesize: synthesize,
            synthesisConsumed: synthesisConsumed,
            decomposedConsumed: decomposedConsumed,
            decomposedGained: decomposedGained,
            tier: tier,  // common/forgery用のtier情報
            shortage: shortage,
            subCategory: subCategory,
        });
    }

    // 媛앹껜瑜?諛곗뿴濡?蹂??
    const groupedMaterials = Object.values(groupedMaterialsMap).map((category) => ({
        id: category.id,
        name: category.name,
        subCategories: Object.values(category.subCategories),
    }));

    categorizedMaterials.value = groupedMaterials;
};

// Execute calculation function and update values
const updateTotalValues = () => {
    const { totalResin, totalDays, totalWeeks } = CalculateTotalResinAndDate();
    totalValues.totalResin = totalResin;
    totalValues.totalDays = totalDays;
    totalValues.totalWeeks = totalWeeks;
};

// Calculate drops and stamina values per category (game-agnostic)
const GetRateValueForCategory = (data) => {
    // `unobtainable` gates the run/stamina maths — a zero drop rate can't be
    // divided by, whatever the reason. `declaredUnobtainable` is narrower: the
    // rate explicitly says there is no farming route, so the UI can say so
    // instead of implying the rate merely hasn't been measured yet.
    let drops = 0, resin = 0, unobtainable = false, declaredUnobtainable = false, categoryName = "";
    let unobtainableSource = null, tierDrops = null, stage = null;
    const staminaConfig = getStaminaConfig();
    let farmingRates = staminaConfig.farmingRates || {};

    // 動的farmingRates対応ゲームの場合、ダンジョンレベルに応じたレートを取得
    if (useDynamicFarmingRates.value) {
        const config = gameConfig.value;
        if (config?.getDungeonRates) {
            farmingRates = config.getDungeonRates(selectedDungeonLevel.value);
        }
    }
    // Contents with difficulty stages (sheet `stage` column): use the stage picked in Settings
    farmingRates = resolveStagedRates(farmingRates, userProfileStore.dungeonLevels);

    categorizedMaterials.value.forEach((material) => {
        if (material.name === data.name) {
            const rate = farmingRates[material.name];
            if (rate) {
                // tier2ベースでdrops設定 (tier分離はgetTierSeparatedForgeryEstimatesで処理)
                drops = rate.drops || rate.tier2 || 0;
                resin = rate.stamina || 0;
                declaredUnobtainable = Boolean(rate.unobtainable);
                unobtainable = declaredUnobtainable || drops <= 0;
                unobtainableSource = rate.source || null;
                tierDrops = rate.tiers || null;   // staged rates keep drops per tier
                stage = rate.stage ?? null;
            } else {
                unobtainable = true;
            }
            categoryName = material.name;
        }
    });


    return { drops, resin, unobtainable, declaredUnobtainable, unobtainableSource, categoryName, tierDrops, stage };
};

const esimatedRun = computed(() => (data) => {
    return CalculateEstimatedRun(data);
});

// Calculate runs
const CalculateEstimatedRun = (data) => {
    // `in`, not truthiness: "" (no route / unreachable tier) and 0 are cached results too —
    // recomputing them on every render rewrites stagePlanCache and loops the renderer
    if (data.subcategory in runCache.value) return runCache.value[data.subcategory];

    const { drops, unobtainable, categoryName, tierDrops, stage } = GetRateValueForCategory(data);
    let blocked = false;

    let runs = 0;


        // Iterate subCategories
    Object.entries(data.subCategories).forEach(([subcategoryName, subcategoryData]) => {
        if (!unobtainable) {

            // tiered 라인업 일반 판정: forgery_skill/forgery_ascension 처럼 Category 이름이
            // "forgery"/"common"이 아니어도, subcategory가 게임 tiers 데이터에 있으면 tier 가중(3:1) 계산 적용.
            const isTieredSubCategory = subcategoryName in tieredSubCategories.value;
            if (isTieredSubCategory || categoryName === "forgery" || categoryName === "common") {
                // Per-tier shortage with the plan's spare lower tiers already put towards it
                const shortage = tierShortageOf(subcategoryData.task, subcategoryName);

                if (tierDrops) {
                    // Staged rate: the stage's drops per tier. Synthesis only goes up, so a
                    // low stage covers upper tiers by synthesis alone and a high-tier drop
                    // never covers a low-tier need (runsForTiers).
                    const ratio = gameConfig.value?.materials?.synthesis?.ratio || 3;
                    const plan = runsForTiers(shortage, tierDrops, ratio);
                    stagePlanCache.value[data.subcategory] = { ...plan, stage };
                    if (plan.runs == null) blocked = true;
                    else runs = Math.max(0, plan.runs - 1e-7); // binary search lands just above the exact value
                    return;
                }

                // Pooled rate: everything in T2-equivalents
                const missing = [0, 0, 0, 0];
                Object.entries(shortage).forEach(([tier, qty]) => {
                    const t = Number(tier);
                    if (t === 1) {
                        // T1 = 1/3 T2-equivalent (for games where forgery starts at tier 1)
                        missing[0] += qty / 3;
                    } else if (t >= 2 && t <= 5) {
                        missing[t - 2] += qty;
                    }
                });

                const missingTotal = missing.reduce(
                    (p, c, i) => p + c * Math.pow(3, i),
                    0
                );

                runs = drops > 0 ? missingTotal / drops : 0;
            }
            else if (isExpCategory(categoryName)) {
                // 動的expカテゴリ処理
                let missingCalExp, currentTotalExp = 0;
                // カテゴリに応じたexp材料を取得
                const expMaterial = getExpMaterialForCategory(categoryName);

                subcategoryData.task.forEach((task) => {

                    missingCalExp = task.need;

                    Object.entries(expMaterial).forEach(([id, exp]) => {

                        const exp_value = (inventory.value[id] || 0) * exp;

                        currentTotalExp += exp_value;
                    });

                });

                const missingTotalExp = Math.max(0, (missingCalExp - currentTotalExp)); // 遺議깊븳 珥?寃쏀뿕移?怨꾩궛


                // Step 3: ?꾩슂??????怨꾩궛
                if (drops <= 0) {
                    logger.error("Invalid drops value:", drops);
                    runs = 0;
                } else {
                    runs = Math.ceil(missingTotalExp / drops);
                }
            }

            else {
                let currentNeed = 0;

                for (let i = 0; i < subcategoryData.task.length; i++) {
                    const task = subcategoryData.task[i];

                    const acutalNeed = task.need - getMaterialQuantity(task.id);

                    if (acutalNeed > 0) {
                        currentNeed += acutalNeed;
                    }
                }

                runs = Math.ceil(currentNeed / drops);

            }
        }

    });

    if (stage != null && !stagePlanCache.value[data.subcategory]) {
        stagePlanCache.value[data.subcategory] = { stage, runs, blockedTier: null, synthesizedTiers: [] };
    }

    const calculatedRuns = (unobtainable || blocked) ? "" : Math.ceil(runs);

    runCache.value[data.subcategory] = calculatedRuns;


    return calculatedRuns;
};

const esimatedResin = computed(() => (subCategory) => {
    return CalculateEstimatedResin(subCategory);
});

// Calculate resin
const CalculateEstimatedResin = (data) => {
    if (resinCache.value[data.subcategory]) return resinCache.value[data.subcategory];

    const { resin, unobtainable } = GetRateValueForCategory(data);
    if (unobtainable) return "0";

    const totalResin = CalculateEstimatedRun(data) * resin;
    resinCache.value[data.subcategory] = totalResin || "0";

    return resinCache.value[data.subcategory];
};

const esimatedDate = computed(() => (subCategory) => {
    return CalculateEstimatedDate(subCategory);
});

// Estimated Days Required 怨꾩궛
const CalculateEstimatedDate = (data) => {
    if (dateCache.value[data.subcategory]) return dateCache.value[data.subcategory];

    const { resin, unobtainable } = GetRateValueForCategory(data);
    if (unobtainable) return "0";

    const runs = CalculateEstimatedRun(data);
    const staminaConfig = getStaminaConfig();
    // Weekly bosses: weeks at the game's weekly clear cap, not stamina days
    const date = isWeeklyBoss(data.name, data.subcategory)
        ? weeksForRuns(runs, weeklyLimitOf(staminaConfig))
        : Math.ceil((runs * resin) / staminaConfig.dailyLimit);

    dateCache.value[data.subcategory] = date;
    return date;
};

// Calculate total.
// totalResin = every stamina cost, weekly bosses included (that stamina is really spent).
// totalDays = stamina days of everything *except* weekly bosses, which are capped per week
// rather than by stamina; their clears are counted separately as totalWeeks
// (sum of runs ÷ the game's shared weekly cap).
const CalculateTotalResinAndDate = () => {
    const staminaConfig = getStaminaConfig();
    const dailyLimit = staminaConfig.dailyLimit || 240;
    let totalResin = 0;
    let dayResin = 0;
    let weeklyRuns = 0;

        // Iterate categorizedMaterials
    categorizedMaterials.value.forEach((category) => {
        // player_exp_late is in early's combined estimate — unless early needs nothing more,
        // then late carries it (it used to be dropped from the total in that case)
        if (!carriesSharedEstimate(category)) return;

        // For choice-separated categories (e.g. player_exp_early), use getChoiceSeparatedExpEstimates
        // which combines both early and late needs into a single resin total
        const useChoiceSeparated = gameConfig.value.uiHandlers?.useChoiceSeparatedEstimates?.(category) || false;
        if (useChoiceSeparated) {
            // 完了済みカテゴリはスキップ
            if (!categoryHasRequiredMaterials(category)) return;
            const firstSubCategory = category.subCategories[0];
            if (firstSubCategory) {
                const estimates = getChoiceSeparatedExpEstimates(category, firstSubCategory);
                if (estimates && !isNaN(estimates.resin)) {
                    totalResin += estimates.resin;
                    dayResin += estimates.resin;
                }
            }
            return;
        }

        category.subCategories.forEach((subCategory) => {
            // 完了済みサブカテゴリはスキップ (表示と一致させる)
            if (!hasRequiredMaterials(category, subCategory)) return;

            const data = {
                name: category.name,
                subcategory: subCategory.id,
                subCategories: { [subCategory.id]: subCategory }
            };
            const resin = parseInt(CalculateEstimatedResin(data), 10);
            if (!isNaN(resin)) totalResin += resin; // Prevent NaN

            if (isWeeklyBoss(category.name, subCategory.id)) {
                weeklyRuns += Number(CalculateEstimatedRun(data)) || 0; // "" = no route
            } else if (!isNaN(resin)) {
                dayResin += resin;
            }
        });
    });

    const totalDays = Math.ceil(dayResin / dailyLimit);
    const totalWeeks = weeksForRuns(weeklyRuns, weeklyLimitOf(staminaConfig));

    return { totalResin, totalDays, totalWeeks };
};


onMounted(() => {
    // ユーザープロファイル (던전 레벨設定) をロード
    userProfileStore.hydrate();

    if (!props.materials || !Object.keys(props.materials).length) {
        // 初期ロード時はmaterialsが空の場合がある（watchで後から処理される）
        logger.debug("Materials data not ready yet, waiting for watch to update");
        return;
    }

    // Group by category
    //groupMaterialsByCategoryAndSubCategory(Object.values(props.materials));
    groupMaterialsByCategoryAndSubCategory(props.materials);

        // Execute totals
    updateTotalValues(props.materials);
});

</script>

<style scoped>
.summary-container {
    display: flex;
    justify-content: space-around;
    margin-bottom: 20px;
}

.summary-card {
    background-color: var(--color-info-bg);
    border-radius: 12px;
    padding: 16px;
    text-align: center;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}

.summary-card h3 {
    font-size: 16px;
    margin-bottom: 8px;
    color: var(--text);
}

.summary-card p {
    font-size: 24px;
    font-weight: bold;
    color: var(--text);
}

.category-card {
    margin-bottom: 24px;
    /* 移댄뀒怨좊━ 媛꾧꺽 */
    padding: 16px;
    /* ?대? ?щ갚 */
    background-color: var(--bg-subtle);
    border-radius: 8px;
    /* ?κ렐 紐⑥꽌由?*/
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.1);
    /* 洹몃┝??*/
}

.category-title {
    font-size: 18px;
    font-weight: bold;
    color: var(--text);
    margin-bottom: 12px;
    /* 移댄뀒怨좊━ ??댄? ?꾨옒 媛꾧꺽 */
}

.subcategory-list {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    /* 移대뱶 媛?媛꾧꺽 */
    margin-top: 12px;
}

.subcategory-card {
    flex: 1 1 calc(33.33% - 16px);
    /* 3媛쒖쓽 移대뱶媛 ???됱뿉 ?섏뿴 */
    background-color: var(--bg-surface);
    border-radius: 8px;
    padding: 12px;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}


.materials-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
    /* 移대뱶 ?ш린 諛?洹좊벑????諛곗튂 */
    gap: 16px;
    /* 移대뱶 媛?媛꾧꺽 */
    margin-top: 12px;
    list-style: none;
    padding: 0;
    justify-content: center;
    align-items: start;
    /* 移대뱶???곷떒 ?뺣젹 */
}

.material-card {
    display: flex;
    flex-shrink: 0;
    /* 移대뱶 ?ш린媛 以꾩뼱?ㅼ? ?딅룄濡??ㅼ젙 */
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    background-color: var(--bg-surface-hover);
    border-radius: 12px;
    border: 1px solid var(--border);
    /* ?κ렐 紐⑥꽌由?*/
    padding: 12px;
    /* 移대뱶 ?대? ?щ갚 */
    width: auto;
    /* 移대뱶 ?덈퉬 */
    height: auto;
    /* 移대뱶 ?믪씠 ?먮룞 議곗젙 */
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
    /* 洹몃┝??Additional */
}

.material-icon {
    width: 60px;
    /* ?꾩씠肄??ш린 */
    height: 60px;
    margin-bottom: 8px;
    /* ?꾩씠肄섍낵 ?띿뒪??媛꾧꺽 */
}

.material-info {
    text-align: center;
    font-size: 14px;
    color: var(--text);
    font-weight: bold;
    line-height: 1.5;
    /* ?띿뒪??媛꾧꺽 */
}

.material-quantity {
    color: var(--color-success);
    /* ?띿뒪??媛뺤“ ?됱긽 */
    font-size: 16px;
    /* ?띿뒪???ш린 */
    font-weight: bold;
    margin-top: 4px;
    /* ?띿뒪??媛꾧꺽 */
}

.badge {
    display: inline-block;
    padding: 4px 8px;
    font-size: 12px;
    font-weight: bold;
    border-radius: 8px;
    margin: 2px;
    text-align: center;
}

.badge-need {
    background-color: var(--color-danger);
    color: white;
}

.badge-synthesize {
    background-color: var(--color-warning);
    color: white;
}

.badge-owned {
    background-color: var(--color-success);
    color: white;
}

.badge-complete {
    background-color: var(--color-success);
    color: white;
}

.badge-owned-green {
    background-color: var(--color-success);
    color: white;
}

.badge-owned-red {
    background-color: var(--color-danger);
    color: white;
}

.material-quantity-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    margin-top: 8px;
}

.material-quantity-input {
    width: 60px;
    padding: 4px;
    text-align: center;
    border: 1px solid var(--border);
    border-radius: 4px;
    background-color: var(--input-bg);
    color: var(--text);
    margin-top: 4px;
}

.material-set {
    font-size: 14px;
    color: var(--color-danger);
    /* 媛뺤“ ?됱긽 */
    font-weight: bold;
    text-align: center;
    margin-bottom: 8px;
    /* ?띿뒪??媛꾧꺽 */
    display: block;
    /* 以꾨컮轅?媛뺤젣 */
}

.final-container {
    background-color: var(--bg-subtle);
    padding: 20px;
    /* ?щ갚 */
    border-radius: 8px;
    /* ?κ렐 紐⑥꽌由?*/
}

.estimate-container p {
    font-size: 14px;
    /* ?고듃 ?ш린 */
    color: var(--text-muted);
    margin: 4px 0;
    /* ?띿뒪??媛꾧꺽 */
}

/* 티어별 Estimate 스타일 */
.tier-estimate {
    padding: 8px;
    margin: 4px 0;
    border-radius: 6px;
    background-color: var(--bg-subtle);
}

.tier2-estimate {
    border-left: 3px solid var(--color-info);
}

.tier3-estimate {
    border-left: 3px solid var(--primary);
}

.tier-label {
    font-weight: bold;
    color: var(--text);
    margin-bottom: 2px;
}

.tier-total {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px dashed var(--border);
}

.tier-total p {
    color: var(--text);
}

.estimate-note {
    font-size: 12px;
    color: var(--color-warning);
    font-style: italic;
    margin-top: 4px;
}

.estimate-unobtainable {
    font-size: 12px;
    color: var(--color-warning);
    font-weight: 600;
}

/* クリック可能なカードスタイル */
.material-card.clickable {
    cursor: pointer;
    transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.material-card.clickable:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
}

.material-card.clickable:active {
    transform: translateY(0);
}

/* 不足量表示用スタイル */
.need-number {
    font-size: 18px;
    font-weight: bold;
    color: var(--color-danger);
}

/* 合成・分解情報バッジ */
.conversion-info {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 4px;
    margin-top: 6px;
}

.conv-badge {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 11px;
    font-weight: 600;
    padding: 2px 6px;
    border-radius: 10px;
    line-height: 1;
}

.conv-badge i {
    font-size: 10px;
}

.conv-badge.conv-synth {
    background-color: var(--color-warning-bg);
    color: var(--color-warning-text);
}

.conv-badge.conv-decomp-out {
    background-color: var(--color-warning-bg);
    color: var(--color-warning-text);
}

.conv-badge.conv-decomp-in {
    background-color: var(--color-success-bg);
    color: var(--color-success-text);
}

/* Crafting Plan */
.crafting-plan {
    margin-bottom: 24px;
    padding: 20px 24px;
    background-color: var(--input-bg);
    border-radius: 12px;
    border: 1px solid var(--border);
}

.crafting-plan-title {
    font-size: 16px;
    font-weight: 700;
    color: var(--text);
    margin: 0 0 16px 0;
}

.crafting-plan-body {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.crafting-group {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
}

.crafting-group-label {
    font-size: 13px;
    font-weight: 700;
    padding: 5px 12px;
    border-radius: 8px;
    white-space: nowrap;
    flex-shrink: 0;
    min-width: 56px;
    text-align: center;
}

.crafting-synth-label {
    background-color: var(--color-warning-text);
    color: var(--color-warning-bg);
}

.crafting-decomp-label {
    background-color: var(--color-info);
    color: white;
}

.crafting-actions-row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
}

.crafting-action {
    display: flex;
    align-items: center;
    gap: 6px;
    background-color: var(--bg-subtle);
    border-radius: 10px;
    padding: 8px 12px;
    border: 1px solid var(--border);
}

.crafting-icon {
    width: 36px;
    height: 36px;
    border-radius: 6px;
    object-fit: cover;
}

.crafting-qty {
    font-size: 15px;
    font-weight: 700;
    color: var(--text-muted);
}

.crafting-qty-result {
    color: var(--color-success);
    font-size: 16px;
}

.crafting-arrow {
    font-size: 18px;
    color: var(--text-muted);
    padding: 0 2px;
}
/* Box Opening Plan */
.box-plan {
    margin-bottom: 24px;
    padding: 20px 24px;
    background-color: var(--input-bg);
    border-radius: 12px;
    border: 1px solid var(--color-info);
}

.box-plan-title {
    font-size: 16px;
    font-weight: 700;
    color: var(--text);
    margin: 0 0 6px 0;
}

.box-plan-summary {
    font-size: 13px;
    color: var(--text-muted);
    margin: 0 0 14px 0;
}

.box-plan-steps {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.box-step {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    background-color: var(--bg-subtle);
    border-radius: 10px;
    padding: 8px 12px;
    border: 1px solid var(--border);
}

.box-step-source,
.box-step-gains,
.box-gain {
    display: flex;
    align-items: center;
    gap: 6px;
}

.box-step-gains {
    flex-wrap: wrap;
    gap: 10px;
    flex: 1;
}

.box-step-name {
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
}

.box-step-pick {
    font-size: 12px;
    font-weight: 700;
    padding: 3px 8px;
    border-radius: 6px;
    background-color: var(--color-info);
    color: white;
}

.box-open-btn {
    margin-left: auto;
    padding: 6px 14px;
    font-size: 13px;
    font-weight: 700;
    border-radius: 8px;
    border: none;
    cursor: pointer;
    background-color: var(--color-info);
    color: white;
}

.box-open-btn:hover {
    filter: brightness(1.1);
}

.conv-badge.conv-box {
    background-color: var(--color-info);
    color: white;
}

.conv-badge.conv-sub {
    background-color: var(--color-success, #16a34a);
    color: white;
}

/* Still short, but the planned boxes and/or owned substitutes complete it */
.material-card.box-resolvable {
    border: 1px dashed var(--color-info);
}
</style>






