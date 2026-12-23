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
                        @change="onLevelChange"
                    />
                    <DialogMaterials :materials="levelMaterials" />
                </div>

                <div v-if="currentTab === 'skills'">
                    <!-- The four skills; the two passives sit under the support skill, as in the game -->
                    <SkillTable :groups="skillGroups" @change="onSkillChange" />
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
import { ref, computed } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { calculateLevelMaterials, calculateSkillMaterials, calculatePassiveMaterials } from '@/services/materialHelper/character';
import MaxButton from '@/components/common/MaxButton.vue';
import Icon from '@/components/common/Icon.vue';
import LevelRange from '@/components/common/LevelRange.vue';
import DialogMaterials from '@/components/common/DialogMaterials.vue';
import '@/components/common/growthDialog.css';
import SkillTable from '@/components/common/SkillTable.vue';
import { useSkillTable } from '@/composables/useSkillTable';

const { tUI, tCharacter } = useLocale();

const props = defineProps({
    visible: Boolean,
    character: Object,
    settings: Object,
    levelItems: Array,
    activeSkills: Array,
    passiveSkills: Array,
});

const characterName = computed(() => tCharacter(props.character?.game_id, props.character?.display_name) || props.character?.display_name || '');

const tabs = [
    { id: 'level', label: 'planner.tab.level', icon: 'trendingUp' },
    { id: 'skills', label: 'planner.tab.skills', icon: 'sparkles' },
];
const currentTab = ref('level');

const emit = defineEmits(['close', 'updateCharacter', 'completeTab']);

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
        const active = calculateSkillMaterials(props.settings, props.character) || {};
        const passive = calculatePassiveMaterials(props.settings, props.character) || {};
        const merged = { ...active };
        Object.entries(passive).forEach(([id, qty]) => {
            merged[id] = (merged[id] || 0) + qty;
        });
        return merged;
    } catch (e) {
        return {};
    }
});

const closeDialog = () => emit('close');
const updateCharacter = () => emit('updateCharacter');

// Highest level the active-skill selects offer.
const MAX_ACTIVE_LEVEL = 10;

const { skillGroups, onSkillChange } = useSkillTable(props, {
    gameId: 'nte',
    maxActive: MAX_ACTIVE_LEVEL,
    title: { key: 'skill.nte.group', fallback: 'Abilities' },
    onChange: updateCharacter,
});

// Every target to the highest option its select offers; current values are left alone.
const setAllMax = () => {
    if (!props.settings) return;
    const items = props.levelItems || [];
    if (items.length) props.settings.targetLevel = items[items.length - 1].value;

    (props.activeSkills || []).forEach((skill) => {
        getActiveValue(skill, 'current'); // initialises the pair when the tab was never opened
        props.settings.activeSkills[`${skill.model_value}_target_level`] = MAX_ACTIVE_LEVEL;
    });
    (props.passiveSkills || []).forEach((skill) => {
        getPassiveValue(skill, 'current');
        const levels = getPassiveLevels(skill);
        props.settings.passiveSkills[`${skill.model_value}_target_level`] = levels[levels.length - 1];
    });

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

    if (props.settings.activeSkills) {
        const newActive = {};
        Object.keys(props.settings.activeSkills).forEach(key => {
            if (key.endsWith('_current_level')) {
                newActive[key] = props.settings.activeSkills[key.replace('_current_level', '_target_level')];
            } else {
                newActive[key] = props.settings.activeSkills[key];
            }
        });
        settingsUpdate.activeSkills = newActive;
    }

    if (props.settings.passiveSkills) {
        const newPassive = {};
        Object.keys(props.settings.passiveSkills).forEach(key => {
            if (key.endsWith('_current_level')) {
                newPassive[key] = props.settings.passiveSkills[key.replace('_current_level', '_target_level')];
            } else {
                newPassive[key] = props.settings.passiveSkills[key];
            }
        });
        settingsUpdate.passiveSkills = newPassive;
    }

    emit('completeTab', {
        tabType: 'skills',
        materials: skillMaterials.value,
        settingsUpdate,
    });
};

const getPassiveLevels = (skill) => {
    const min = skill.min ?? 0;
    const max = skill.max ?? 1;
    const levels = [];
    for (let i = min; i <= max; i++) levels.push(i);
    return levels;
};

const getActiveValue = (skill, type) => {
    const key = `${skill.model_value}_${type}_level`;
    if (!props.settings.activeSkills) props.settings.activeSkills = {};
    if (props.settings.activeSkills[key] === undefined) props.settings.activeSkills[key] = 1;
    return props.settings.activeSkills[key];
};

const getPassiveValue = (skill, type) => {
    const key = `${skill.model_value}_${type}_level`;
    if (!props.settings.passiveSkills) props.settings.passiveSkills = {};
    if (props.settings.passiveSkills[key] === undefined) props.settings.passiveSkills[key] = skill.min ?? 0;
    return props.settings.passiveSkills[key];
};

const onLevelChange = (type, value) => {
    const items = props.levelItems;
    props.settings[type === 'current' ? 'currentLevel' : 'targetLevel'] = value;

    const currentIdx = items.findIndex(item => item.value === props.settings.currentLevel);
    const targetIdx = items.findIndex(item => item.value === props.settings.targetLevel);

    if (currentIdx > targetIdx) {
        if (type === 'current') props.settings.targetLevel = props.settings.currentLevel;
        else props.settings.currentLevel = props.settings.targetLevel;
    }
    updateCharacter();
};

</script>
