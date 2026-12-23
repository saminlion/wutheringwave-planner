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
                    <section class="dlg-group">
                        <h3 class="dlg-sec">{{ tUI('dialog.active_skills') }}</h3>
                        <div v-for="(skill, index) in activeSkills" :key="'active-' + index" class="dlg-row skill-row">
                            <span class="dlg-row-name">{{ skillLabel(skill) }}</span>
                            <div class="dlg-row-ctl">
                                <select
                                    class="ui-select skill-select"
                                    :aria-label="`${skillLabel(skill)} ${tUI('dialog.current')}`"
                                    :value="getActiveValue(skill, 'current')"
                                    @change="onActiveSkillChange(skill, 'current', Number($event.target.value))"
                                >
                                    <option v-for="lvl in skillMaxLevel" :key="lvl" :value="lvl">{{ lvl }}</option>
                                </select>
                                <Icon name="arrowRight" :size="14" />
                                <select
                                    class="ui-select skill-select"
                                    :aria-label="`${skillLabel(skill)} ${tUI('dialog.target')}`"
                                    :value="getActiveValue(skill, 'target')"
                                    @change="onActiveSkillChange(skill, 'target', Number($event.target.value))"
                                >
                                    <option v-for="lvl in skillMaxLevel" :key="lvl" :value="lvl">{{ lvl }}</option>
                                </select>
                                <span class="dlg-row-max">/{{ skillMaxLevel }}</span>
                            </div>
                        </div>
                    </section>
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
import { calculateLevelMaterials, calculateSkillMaterials } from '@/services/materialHelper/character';
import MaxButton from '@/components/common/MaxButton.vue';
import Icon from '@/components/common/Icon.vue';
import LevelRange from '@/components/common/LevelRange.vue';
import DialogMaterials from '@/components/common/DialogMaterials.vue';
import '@/components/common/growthDialog.css';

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

const emit = defineEmits(['close', 'updateCharacter', 'completeTab']);

const tabs = [
    { id: 'level', label: 'planner.tab.level', icon: 'trendingUp' },
    { id: 'skills', label: 'planner.tab.skills', icon: 'sparkles' },
];
const currentTab = ref('level');
const skillMaxLevel = 12;
const tr = (key, fallback) => { const v = tUI(key); return v === key ? fallback : v; };
const skillLabel = (skill) => tr(`skill.mongilstardive.${skill.model_value}`, skill.label);

const levelMaterials = computed(() => {
    if (!props.character || !props.settings) return {};
    try { return calculateLevelMaterials(props.settings, props.character) || {}; }
    catch { return {}; }
});

const skillMaterials = computed(() => {
    if (!props.character || !props.settings) return {};
    try { return calculateSkillMaterials(props.settings, props.character) || {}; }
    catch { return {}; }
});

const closeDialog = () => emit('close');
const updateCharacter = () => emit('updateCharacter');

const getActiveValue = (skill, type) => {
    const key = `${skill.model_value}_${type}_level`;
    if (!props.settings.activeSkills) props.settings.activeSkills = {};
    if (props.settings.activeSkills[key] === undefined) props.settings.activeSkills[key] = 1;
    return props.settings.activeSkills[key];
};

const onLevelChange = (type, value) => {
    const items = props.levelItems;
    props.settings[type === 'current' ? 'currentLevel' : 'targetLevel'] = value;
    const ci = items.findIndex(i => i.value === props.settings.currentLevel);
    const ti = items.findIndex(i => i.value === props.settings.targetLevel);
    if (ci > ti) {
        if (type === 'current') props.settings.targetLevel = value;
        else props.settings.currentLevel = value;
    }
    updateCharacter();
};

const onActiveSkillChange = (skill, type, value) => {
    const ck = `${skill.model_value}_current_level`;
    const tk = `${skill.model_value}_target_level`;
    if (type === 'current') {
        props.settings.activeSkills[ck] = value;
        if (value > props.settings.activeSkills[tk]) props.settings.activeSkills[tk] = value;
    } else {
        props.settings.activeSkills[tk] = value;
        if (value < props.settings.activeSkills[ck]) props.settings.activeSkills[ck] = value;
    }
    updateCharacter();
};

const setAllMax = () => {
    if (!props.settings) return;
    const items = props.levelItems || [];
    if (items.length) props.settings.targetLevel = items[items.length - 1].value;

    (props.activeSkills || []).forEach((skill) => {
        getActiveValue(skill, 'current'); // initialises the pair when the tab was never opened
        props.settings.activeSkills[`${skill.model_value}_target_level`] = skillMaxLevel;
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
            newActive[key] = key.endsWith('_current_level')
                ? props.settings.activeSkills[key.replace('_current_level', '_target_level')]
                : props.settings.activeSkills[key];
        });
        settingsUpdate.activeSkills = newActive;
    }
    emit('completeTab', { tabType: 'skills', materials: skillMaterials.value, settingsUpdate });
};
</script>
