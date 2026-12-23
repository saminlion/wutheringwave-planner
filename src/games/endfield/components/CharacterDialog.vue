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
                    <!-- Combat skills: rank and mastery on one row. Talent array: talents (steps per character
                         from the sheet's talent_costs), base skills α→β→γ, attribute boosts 0→4 -->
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
/**
 * Endfield専用キャラクターダイアログ (ドロップダウン版)
 */
import { ref, computed } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { useGameStore } from '@/store/game';
import { calculateLevelMaterials, calculateSkillMaterials } from '@/services/materialHelper/character';
import MaxButton from '@/components/common/MaxButton.vue';
import Icon from '@/components/common/Icon.vue';
import LevelRange from '@/components/common/LevelRange.vue';
import DialogMaterials from '@/components/common/DialogMaterials.vue';
import '@/components/common/growthDialog.css';
import SkillTable from '@/components/common/SkillTable.vue';

const { tUI, tCharacter } = useLocale();
const gameStore = useGameStore();

const props = defineProps({
    visible: Boolean,
    character: Object,
    settings: Object,
    levelItems: Array,
});

const characterName = computed(() => tCharacter(props.character?.game_id, props.character?.display_name) || props.character?.display_name || '');

// Form fields from config
const characterSkills = computed(() => gameStore.formFields?.characterSkills || []);
const characterSpecial = computed(() => {
    const talentCosts = props.character?.talent_costs;
    if (!talentCosts) return gameStore.formFields?.characterSpecial || [];
    return Object.keys(talentCosts).map((key, index) => ({
        label: `Talent ${index + 1}`,
        model_value: key.replace('talent', 'talent_'),
        maxLevel: Math.max(...Object.keys(talentCosts[key]).map(Number)),
    }));
});
const characterBaseSkill = computed(() => gameStore.formFields?.characterBaseSkill || []);
const characterAttributes = computed(() => gameStore.formFields?.characterAttributes || []);

const tr = (key, fallback) => { const v = tUI(key); return v === key ? fallback : v; };
const BASE_SKILL_GRADES = ['α', 'β', 'γ'];

/*
 * Attribute boosts are four one-time nodes (the top row of the talent array). The engine reads
 * `attributes.attribute_k = true` as "k still has to be unlocked"; how many are unlocked and how
 * many are wanted live in `attributeLevel` so the table can show 0→4 like the other rows. Settings
 * saved before attributeLevel existed are read from the flags (the unlocked run before the first
 * true one).
 */
const attributeLevel = () => {
    const s = props.settings || {};
    if (s.attributeLevel) {
        return { current: s.attributeLevel.current_level ?? 0, target: s.attributeLevel.target_level ?? 0 };
    }
    const on = characterAttributes.value.map((a, i) => (s.attributes?.[a.model_value] ? i + 1 : 0)).filter(Boolean);
    return on.length ? { current: Math.min(...on) - 1, target: Math.max(...on) } : { current: 0, target: 0 };
};
const attributeFlags = (current, target) =>
    Object.fromEntries(characterAttributes.value.map((a, i) => [a.model_value, current < i + 1 && i + 1 <= target]));
const setAttributeLevel = (current, target) => {
    props.settings.attributeLevel = { current_level: current, target_level: target };
    props.settings.attributes = attributeFlags(current, target);
};

const skillGroups = computed(() => {
    const s = props.settings || {};
    const rank = tr('skilltable.col.rank', 'Rank');
    const mastery = tr('skilltable.col.mastery', 'Mastery');
    const step = tr('skilltable.col.step', 'Step');
    const pair = (group, model, min) => ({
        current: s[group]?.[model]?.current_level ?? min,
        target: s[group]?.[model]?.target_level ?? min,
    });
    const name = (entry) => tr(`skill.endfield.${entry.model_value}`, entry.label);

    const combat = characterSkills.value.map((skill) => {
        const d = s.skills?.[skill.model_value] || {};
        return {
            id: skill.model_value,
            label: name(skill),
            cells: [
                { key: `skill|${skill.model_value}`, tag: rank, min: 1, max: skill.maxLevel, current: d.current_level ?? 1, target: d.target_level ?? 1 },
                { key: `mastery|${skill.model_value}`, tag: mastery, min: 0, max: skill.maxMasteryLevel, dots: true, current: d.current_mastery ?? 0, target: d.target_mastery ?? 0 },
            ],
        };
    });
    const talents = characterSpecial.value.map((t) => ({
        id: t.model_value,
        label: name(t),
        cells: [{ key: `special|${t.model_value}`, tag: step, min: 0, max: t.maxLevel, dots: true, ...pair('special', t.model_value, 0) }],
    }));
    const bases = characterBaseSkill.value.map((b) => ({
        id: b.model_value,
        label: name(b),
        cells: [{
            key: `baseSkill|${b.model_value}`, tag: step, min: 0, max: b.maxLevel, dots: true,
            labels: BASE_SKILL_GRADES.slice(0, b.maxLevel + 1), ...pair('baseSkill', b.model_value, 0),
        }],
    }));
    const attrs = characterAttributes.value.length
        ? [{
            id: 'attributes',
            label: tr('skill.endfield.attributes', 'Attribute Boost'),
            cells: [{ key: 'attributes|', tag: step, min: 0, max: characterAttributes.value.length, dots: true, ...attributeLevel() }],
        }]
        : [];

    return [
        { id: 'combat', title: tr('skill.endfield.group.combat', 'Combat Skills'), cols: [rank, mastery], rows: combat },
        { id: 'talents', title: tr('skill.endfield.group.talents', 'Talent Array'), cols: [step], rows: [...talents, ...bases, ...attrs] },
    ];
});

const onSkillChange = (key, { current, target }) => {
    const [kind, model] = key.split('|');
    const s = props.settings;
    if (kind === 'skill' || kind === 'mastery') {
        if (!s.skills) s.skills = {};
        const d = s.skills[model] || (s.skills[model] = { current_level: 1, target_level: 1, current_mastery: 0, target_mastery: 0 });
        if (kind === 'skill') { d.current_level = current; d.target_level = target; }
        else { d.current_mastery = current; d.target_mastery = target; }
    } else if (kind === 'special' || kind === 'baseSkill') {
        if (!s[kind]) s[kind] = {};
        s[kind][model] = { current_level: current, target_level: target };
    } else if (kind === 'attributes') {
        setAttributeLevel(current, target);
    }
    updateCharacter();
};

const tabs = [
    { id: 'level', label: 'planner.tab.level', icon: 'trendingUp' },
    { id: 'skills', label: 'planner.tab.skills', icon: 'sparkles' },
];
const currentTab = ref('level');

const emit = defineEmits(['close', 'updateCharacter', 'completeTab']);

const closeDialog = () => emit('close');
const updateCharacter = () => emit('updateCharacter');

// Every target -> the last option its select offers; currents are left alone. The getters run first
// because they initialise a skill's entry when its tab was never opened.
const setAllMax = () => {
    if (!props.settings) return;
    const items = props.levelItems || [];
    if (items.length) props.settings.targetLevel = items[items.length - 1].value;

    characterSkills.value.forEach((skill) => {
        getSkillValue(skill, 'current');
        const skillData = props.settings.skills[skill.model_value];
        skillData.target_level = skill.maxLevel;
        skillData.target_mastery = skill.maxMasteryLevel;
    });
    characterSpecial.value.forEach((skill) => {
        getSpecialValue(skill, 'current');
        props.settings.special[skill.model_value].target_level = skill.maxLevel;
    });
    characterBaseSkill.value.forEach((skill) => {
        getBaseSkillValue(skill, 'current');
        props.settings.baseSkill[skill.model_value].target_level = skill.maxLevel;
    });
    if (characterAttributes.value.length) setAttributeLevel(attributeLevel().current, characterAttributes.value.length);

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

    if (props.settings.skills) {
        const newSkills = {};
        Object.keys(props.settings.skills).forEach(key => {
            const s = props.settings.skills[key];
            newSkills[key] = {
                current_level: s.target_level,
                target_level: s.target_level,
                current_mastery: s.target_mastery,
                target_mastery: s.target_mastery,
            };
        });
        settingsUpdate.skills = newSkills;
    }

    if (props.settings.special) {
        const newSpecial = {};
        Object.keys(props.settings.special).forEach(key => {
            const s = props.settings.special[key];
            newSpecial[key] = { current_level: s.target_level, target_level: s.target_level };
        });
        settingsUpdate.special = newSpecial;
    }

    if (props.settings.baseSkill) {
        const newBase = {};
        Object.keys(props.settings.baseSkill).forEach(key => {
            const s = props.settings.baseSkill[key];
            newBase[key] = { current_level: s.target_level, target_level: s.target_level };
        });
        settingsUpdate.baseSkill = newBase;
    }

    if (characterAttributes.value.length) {
        const { target } = attributeLevel();
        settingsUpdate.attributeLevel = { current_level: target, target_level: target };
        settingsUpdate.attributes = attributeFlags(target, target);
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
        return calculateSkillMaterials(props.settings, props.character) || {};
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

// --- Combat Skills ヘルパー (未初期化対応) ---
const getSkillValue = (skill, type) => {
    const key = type === 'current' ? 'current_level' : 'target_level';
    if (!props.settings.skills) {
        props.settings.skills = {};
    }
    if (!props.settings.skills[skill.model_value]) {
        props.settings.skills[skill.model_value] = {
            current_level: 1,
            target_level: 1,
            current_mastery: 0,
            target_mastery: 0,
        };
    }
    return props.settings.skills[skill.model_value][key];
};

// --- Talent (Special) ヘルパー ---
const getSpecialValue = (skill, type) => {
    const key = type === 'current' ? 'current_level' : 'target_level';
    if (!props.settings.special) {
        props.settings.special = {};
    }
    if (!props.settings.special[skill.model_value]) {
        props.settings.special[skill.model_value] = {
            current_level: 0,
            target_level: 0,
        };
    }
    return props.settings.special[skill.model_value][key];
};

// --- Base Skill ヘルパー ---
const getBaseSkillValue = (skill, type) => {
    const key = type === 'current' ? 'current_level' : 'target_level';
    if (!props.settings.baseSkill) {
        props.settings.baseSkill = {};
    }
    if (!props.settings.baseSkill[skill.model_value]) {
        props.settings.baseSkill[skill.model_value] = {
            current_level: 0,
            target_level: 0,
        };
    }
    return props.settings.baseSkill[skill.model_value][key];
};

</script>
