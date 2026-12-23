<template>
    <div v-if="visible" class="dialog-overlay" @click.self="closeDialog">
        <div class="dialog-container">
            <!-- Header -->
            <div class="dialog-header">
                <button class="back-btn" @click="closeDialog">&lt;</button>
                <img :src="character?.icon || ''" class="character-avatar" />
                <span class="character-name">{{ tCharacter(character?.game_id, character?.display_name) || 'Unknown' }}</span>
                <div class="header-spacer"></div>
                <MaxButton @click="setAllMax" />
                <button class="close-btn" @click="closeDialog">X</button>
            </div>

            <!-- Tabs -->
            <div class="tabs">
                <button
                    v-for="tab in tabs"
                    :key="tab.id"
                    :class="['tab-btn', { active: currentTab === tab.id }]"
                    @click="currentTab = tab.id"
                >
                    <span class="tab-icon">{{ tab.icon }}</span>
                    {{ tab.label }}
                </button>
            </div>

            <!-- Content -->
            <div class="dialog-content">
                <!-- Level Tab -->
                <div v-if="currentTab === 'level'" class="tab-content">
                    <div class="section-title">LEVEL</div>
                    <div class="level-section">
                        <div class="level-control">
                            <span class="level-label">Current Level</span>
                            <select
                                class="level-select"
                                :value="settings.currentLevel"
                                @change="updateLevel('current', $event.target.value)"
                            >
                                <option
                                    v-for="item in levelItems"
                                    :key="item.value"
                                    :value="item.value"
                                >
                                    {{ item.label }}
                                </option>
                            </select>
                        </div>
                        <span class="level-arrow">>></span>
                        <div class="level-control">
                            <span class="level-label">Goal Level</span>
                            <select
                                class="level-select"
                                :value="settings.targetLevel"
                                @change="updateLevel('target', $event.target.value)"
                            >
                                <option
                                    v-for="item in levelItems"
                                    :key="item.value"
                                    :value="item.value"
                                >
                                    {{ item.label }}
                                </option>
                            </select>
                        </div>
                    </div>

                    <!-- Level Materials Display -->
                    <div v-if="hasLevelMaterials" class="materials-section">
                        <div class="materials-title">Required Materials</div>
                        <div class="materials-grid">
                            <div v-for="(qty, matId) in filterMaterials(levelMaterials)" :key="matId" class="material-item">
                                <img v-if="getMaterialIcon(matId)" :src="getMaterialIcon(matId)" class="material-icon" />
                                <span class="material-qty">{{ qty }}</span>
                            </div>
                        </div>
                    </div>
                    <div v-else class="no-materials">
                        <span>No materials needed</span>
                    </div>
                    <div class="tab-footer">
                        <button class="complete-tab-btn" @click="completeLevel">✓ Complete Level</button>
                    </div>
                </div>

                <!-- Skills Tab -->
                <div v-if="currentTab === 'skills'" class="tab-content">
                    <!-- Combat skills: rank and mastery on one row. Talent array: talents (steps per character
                         from the sheet's talent_costs), base skills α→β→γ, attribute boosts 0→4 -->
                    <SkillTable :groups="skillGroups" @change="onSkillChange" />
                    <!-- Skill Materials Display -->
                    <div v-if="hasSkillMaterials" class="materials-section">
                        <div class="materials-title">Required Materials</div>
                        <div class="materials-grid">
                            <div v-for="(qty, matId) in filterMaterials(skillMaterials)" :key="matId" class="material-item">
                                <img v-if="getMaterialIcon(matId)" :src="getMaterialIcon(matId)" class="material-icon" />
                                <span class="material-qty">{{ qty }}</span>
                            </div>
                        </div>
                    </div>
                    <div v-else class="no-materials">
                        <span>No materials needed</span>
                    </div>
                    <div class="tab-footer">
                        <button class="complete-tab-btn" @click="completeSkills">✓ Complete Skills</button>
                    </div>
                </div>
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
import { getMaterialIcon as lookupMaterialIcon } from '@/services/materialHelper/dbUtils';
import MaxButton from '@/components/common/MaxButton.vue';
import SkillTable from '@/components/common/SkillTable.vue';

const { tUI, tCharacter, tMaterial } = useLocale();
const gameStore = useGameStore();

const props = defineProps({
    visible: Boolean,
    character: Object,
    settings: Object,
    levelItems: Array,
});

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
    { id: 'level', label: 'LEVEL', icon: '⬆' },
    { id: 'skills', label: 'SKILLS', icon: '⚔' },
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

// Helper to get material icon
const getMaterialIcon = (materialId) => lookupMaterialIcon(materialId);

// Filter out empty/zero quantities and processed marker
const filterMaterials = (materials) => {
    const filtered = {};
    Object.entries(materials || {}).forEach(([id, qty]) => {
        if (id !== 'processed' && qty > 0) {
            filtered[id] = qty;
        }
    });
    return filtered;
};

// Check if materials exist
const hasLevelMaterials = computed(() => Object.keys(filterMaterials(levelMaterials.value)).length > 0);
const hasSkillMaterials = computed(() => Object.keys(filterMaterials(skillMaterials.value)).length > 0);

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

<style scoped>
.dialog-overlay {
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.5);
    display: flex;
    justify-content: center;
    align-items: center;
    z-index: 1000;
}

.dialog-container {
    background: var(--bg-primary, #fff);
    border-radius: 12px;
    width: 700px;
    max-width: calc(100vw - 16px);
    max-height: 85vh;
    overflow: hidden;
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
}

/* Header */
.dialog-header {
    display: flex;
    align-items: center;
    padding: 12px 16px;
    background: var(--bg-secondary, #f5f5f5);
    gap: 12px;
    border-bottom: 1px solid var(--border-color, #ddd);
}

.back-btn, .close-btn {
    background: var(--btn-secondary, #e0e0e0);
    border: none;
    color: var(--text-primary, #333);
    width: 32px;
    height: 32px;
    border-radius: 50%;
    cursor: pointer;
    font-size: 14px;
}

.back-btn:hover, .close-btn:hover {
    background: var(--btn-secondary-hover, #d0d0d0);
}

.character-avatar {
    width: 48px;
    height: 48px;
    border-radius: 50%;
    border: 2px solid var(--accent-color, #4a90e2);
}

.character-name {
    color: var(--text-primary, #333);
    font-size: 18px;
    font-weight: bold;
}

.header-spacer {
    flex: 1;
}

/* Tabs */
.tabs {
    display: flex;
    padding: 0 16px;
    gap: 8px;
    background: var(--bg-secondary, #f5f5f5);
}

.tab-btn {
    padding: 12px 24px;
    background: transparent;
    border: none;
    color: var(--text-secondary, #666);
    cursor: pointer;
    font-size: 14px;
    border-bottom: 3px solid transparent;
    transition: all 0.2s;
}

.tab-btn.active {
    color: var(--accent-color, #4a90e2);
    border-bottom-color: var(--accent-color, #4a90e2);
}

.tab-btn:hover {
    color: var(--text-primary, #333);
}

.tab-icon {
    margin-right: 6px;
}

/* Content */
.dialog-content {
    padding: 20px;
    overflow-y: auto;
    max-height: calc(85vh - 140px);
}

.section-title {
    text-align: center;
    color: var(--accent-color, #4a90e2);
    font-size: 14px;
    margin-bottom: 20px;
    padding: 8px;
    background: var(--bg-secondary, #f5f5f5);
    border-radius: 4px;
}

/* Level Section */
.level-section {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 24px;
}

.level-control {
    text-align: center;
}

.level-label {
    display: block;
    color: var(--text-secondary, #666);
    font-size: 12px;
    margin-bottom: 8px;
}

.level-select {
    min-width: 160px;
    padding: 10px 16px;
    background: var(--bg-secondary, #f5f5f5);
    border: 1px solid var(--border-color, #ccc);
    border-radius: 4px;
    font-size: 14px;
    font-weight: bold;
    color: var(--text-primary, #333);
    cursor: pointer;
}

.level-select:hover {
    border-color: var(--accent-color, #4a90e2);
}

.level-select:focus {
    outline: none;
    border-color: var(--accent-color, #4a90e2);
    box-shadow: 0 0 0 2px rgba(74, 144, 226, 0.2);
}

.level-arrow {
    color: var(--accent-color, #4a90e2);
    font-size: 20px;
    font-weight: bold;
}

/* Skills Layout */

/* Skill Row */

/* Checklist */

/* Materials Section */
.materials-section {
    margin-top: 20px;
    padding: 12px;
    background: var(--bg-secondary, #f5f5f5);
    border-radius: 8px;
}

.materials-title {
    font-size: 12px;
    color: var(--text-secondary, #666);
    margin-bottom: 10px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
}

.materials-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.material-item {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 6px 10px;
    background: var(--bg-primary, #fff);
    border-radius: 6px;
    border: 1px solid var(--border-color, #ddd);
}

.material-icon {
    width: 24px;
    height: 24px;
    object-fit: contain;
}

.material-qty {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-primary, #333);
}

.no-materials {
    margin-top: 20px;
    padding: 16px;
    text-align: center;
    color: var(--text-secondary, #999);
    font-size: 13px;
    background: var(--bg-secondary, #f5f5f5);
    border-radius: 8px;
}

.tab-footer {
    margin-top: 16px;
    display: flex;
    justify-content: flex-end;
}

.complete-tab-btn {
    padding: 8px 20px;
    background: var(--accent-color, #4a90e2);
    color: #fff;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-size: 13px;
    font-weight: 600;
    transition: opacity 0.2s;
}

.complete-tab-btn:hover {
    opacity: 0.85;
}
</style>
