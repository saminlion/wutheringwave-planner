<template>
    <div v-if="visible" class="ui-scrim dlg-scrim dialog-overlay" @click.self="closeDialog">
        <div class="ui-dialog ui dlg" role="dialog" aria-modal="true" :aria-label="characterName">
            <div class="ui-dialog-head dialog-header">
                <img :src="character?.icon || ''" :data-name="characterName" alt="" class="dlg-avatar" />
                <h2 class="dlg-name">{{ characterName }}</h2>
                <div class="header-spacer ui-spacer"></div>
                <MaxButton @click="setAllMax" />
                <button type="button" class="ui-btn icon quiet dlg-close close-btn" :aria-label="tUI('common.close')" :title="tUI('common.close')" @click="closeDialog"><Icon name="x" :size="18" /></button>
            </div>

            <div class="ui-tabs dlg-tabs" role="tablist">
                <button
                    v-for="tab in tabs"
                    :key="tab.id"
                    type="button"
                    role="tab"
                    class="tab-btn"
                    :aria-selected="currentTab === tab.id"
                    @click="currentTab = tab.id"
                >
                    <Icon :name="tab.icon" :size="16" />{{ tUI(tab.label) }}
                </button>
            </div>

            <div class="ui-dialog-body dialog-content">
                <div v-if="currentTab === 'level'">
                    <LevelRange
                        :title="tUI('dialog.character_level')"
                        :items="levelItems"
                        :current="settings.currentLevel"
                        :target="settings.targetLevel"
                        @change="updateLevel"
                    />
                    <DialogMaterials :materials="levelMaterials" />
                </div>

                <div v-if="currentTab === 'skills'">
                    <div class="dlg-cols">
                        <section class="dlg-group">
                            <h3 class="dlg-sec">{{ tUI('dialog.passive_skills') }}</h3>
                            <label v-for="passive in characterSpecial" :key="passive.model_value" class="ui-check dlg-check-row checklist-item">
                                <input
                                    type="checkbox"
                                    :checked="getPassiveChecked(passive)"
                                    @change="togglePassive(passive, $event.target.checked)"
                                />
                                <span>{{ tr(`skill.gfl2.${passive.model_value}`, passive.label) }}</span>
                            </label>
                        </section>

                        <section v-if="hasBonusStats" class="dlg-group">
                            <h3 class="dlg-sec">{{ tUI('dialog.bonus_stats') }}</h3>
                            <label v-for="(attr, index) in characterAttributes" :key="attr.model_value" class="ui-check dlg-check-row checklist-item">
                                <input
                                    type="checkbox"
                                    v-model="settings.attributes[attr.model_value]"
                                    @change="updateCharacter"
                                />
                                <span>{{ getBonusStatLabel(index) }}</span>
                            </label>
                        </section>
                    </div>
                    <DialogMaterials :materials="skillMaterials" />
                </div>
            </div>

            <div class="ui-dialog-foot">
                <button v-if="currentTab === 'level'" type="button" class="ui-btn go complete-tab-btn" @click="completeLevel">
                    <Icon name="check" :size="16" :stroke="2.5" />{{ tUI('dialog.complete_level') }}
                </button>
                <button v-else type="button" class="ui-btn go complete-tab-btn" @click="completeSkills">
                    <Icon name="check" :size="16" :stroke="2.5" />{{ tUI('dialog.complete_skills') }}
                </button>
            </div>
        </div>
    </div>
</template>

<script setup>
/**
 * GFL2 Character Dialog
 * - Level tab: current/target level
 * - Skills tab: 6 passive checkboxes + 6 bonus stat checkboxes (4-star only)
 */
import { ref, computed } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { useGameStore } from '@/store/game';
import { calculateLevelMaterials, calculatePassiveMaterials } from '@/services/materialHelper/character';
import MaxButton from '@/components/common/MaxButton.vue';
import Icon from '@/components/common/Icon.vue';
import LevelRange from '@/components/common/LevelRange.vue';
import DialogMaterials from '@/components/common/DialogMaterials.vue';
import '@/components/common/growthDialog.css';

const { tUI, tCharacter } = useLocale();
const gameStore = useGameStore();

const props = defineProps({
    visible: Boolean,
    character: Object,
    settings: Object,
    levelItems: Array,
});

const characterName = computed(() => tCharacter(props.character?.game_id, props.character?.display_name) || props.character?.display_name || '');

const tr = (key, fallback) => { const v = tUI(key); return v === key ? fallback : v; };
const characterSpecial = computed(() => gameStore.formFields?.characterSpecial || []);
const characterAttributes = computed(() => gameStore.formFields?.characterAttributes || []);

// All GFL2 characters have bonus stats; render based on config attributes
const hasBonusStats = computed(() => {
    return characterAttributes.value.length > 0;
});

const tabs = [
    { id: 'level', label: 'planner.tab.level', icon: 'trendingUp' },
    { id: 'skills', label: 'planner.tab.skills', icon: 'sparkles' },
];
const currentTab = ref('level');

const emit = defineEmits(['close', 'updateCharacter', 'completeTab']);

const closeDialog = () => emit('close');
const updateCharacter = () => emit('updateCharacter');

// Every target to its highest selectable value, across both tabs. Current values are untouched.
const setAllMax = () => {
    if (!props.settings) return;
    const items = props.levelItems || [];
    if (items.length) props.settings.targetLevel = items[items.length - 1].value;

    characterSpecial.value.forEach((passive) => {
        getPassiveChecked(passive); // initialises the pair when the Skills tab was never opened
        props.settings.special[passive.model_value].target_level = PASSIVE_CHECKED_LEVEL;
    });

    if (hasBonusStats.value) {
        if (!props.settings.attributes) props.settings.attributes = {};
        characterAttributes.value.forEach((attr) => {
            props.settings.attributes[attr.model_value] = true;
        });
    }

    updateCharacter();
};

const completeLevel = () => {
    emit('completeTab', {
        tabType: 'level',
        materials: levelMaterials.value,
        settingsUpdate: { currentLevel: props.settings.targetLevel },
    });
};

const completeSkills = () => {
    const settingsUpdate = {};

    if (props.settings.special) {
        const newSpecial = {};
        Object.keys(props.settings.special).forEach(key => {
            const s = props.settings.special[key];
            newSpecial[key] = { current_level: s.target_level, target_level: s.target_level };
        });
        settingsUpdate.special = newSpecial;
    }

    // A checked bonus stat means "still to unlock" (that is what gets charged); done = none left
    if (props.settings.attributes) {
        settingsUpdate.attributes = Object.fromEntries(Object.keys(props.settings.attributes).map((k) => [k, false]));
    }

    emit('completeTab', {
        tabType: 'skills',
        materials: skillMaterials.value,
        settingsUpdate,
    });
};

// Material calculations
const levelMaterials = computed(() => {
    if (!props.character || !props.settings) return {};
    try {
        return calculateLevelMaterials(props.settings, props.character) || {};
    } catch (e) {
        return {};
    }
});

const skillMaterials = computed(() => {
    if (!props.character || !props.settings) return {};
    try {
        return calculatePassiveMaterials(props.settings, props.character) || {};
    } catch (e) {
        return {};
    }
});

// Level helpers
const updateLevel = (type, value) => {
    const key = type === 'current' ? 'currentLevel' : 'targetLevel';
    props.settings[key] = value;
    updateCharacter();
};

// Passive helpers (special: { passive_1: { current_level: 0, target_level: 0|1 } })
const PASSIVE_CHECKED_LEVEL = 1;

const getPassiveChecked = (passive) => {
    if (!props.settings.special) props.settings.special = {};
    if (!props.settings.special[passive.model_value]) {
        props.settings.special[passive.model_value] = { current_level: 0, target_level: 0 };
    }
    return props.settings.special[passive.model_value].target_level > 0;
};

const togglePassive = (passive, checked) => {
    if (!props.settings.special) props.settings.special = {};
    if (!props.settings.special[passive.model_value]) {
        props.settings.special[passive.model_value] = { current_level: 0, target_level: 0 };
    }
    props.settings.special[passive.model_value].target_level = checked ? PASSIVE_CHECKED_LEVEL : 0;
    updateCharacter();
};

// Bonus stat label from character data
const getBonusStatLabel = (index) => {
    const bonusStats = props.character?.bonus_stats;
    if (bonusStats && bonusStats[index]) {
        const stat = bonusStats[index];
        const pct = stat.value >= 1 ? stat.value : `${(stat.value * 100).toFixed(1)}%`;
        return `${formatStatName(stat.stat)} +${pct}`;
    }
    return tUI('dialog.bonus_stat_n').replace('{n}', index + 1);
};

const formatStatName = (stat) => {
    return stat.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
};
</script>
