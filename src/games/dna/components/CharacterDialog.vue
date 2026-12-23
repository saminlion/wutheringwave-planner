<template>
    <div v-if="visible" class="ui-scrim dlg-scrim dialog-overlay" @click.self="closeDialog">
        <div class="ui-dialog ui dlg" role="dialog" aria-modal="true" :aria-label="characterName">
            <div class="ui-dialog-head dialog-header">
                <img :src="character?.icon || ''" alt="" class="dlg-avatar" />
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
                    <!-- Weapon slots: DNA characters carry a melee AND a ranged weapon -->
                    <dl class="dlg-facts weapon-slots">
                        <div class="dlg-fact">
                            <dt class="ui-label">{{ tUI('dialog.melee') }}</dt>
                            <dd><b>{{ formatWeaponType(character?.weapon_type) }}</b></dd>
                        </div>
                        <div class="dlg-fact">
                            <dt class="ui-label">{{ tUI('dialog.ranged') }}</dt>
                            <dd><b>{{ formatWeaponType(character?.weapon_type_ranged) }}</b></dd>
                        </div>
                    </dl>
                    <DialogMaterials :materials="levelMaterials" />
                </div>

                <div v-if="currentTab === 'skills'">
                    <!-- Levelable skills: Lv1 → Lv10, all three share one cost table -->
                    <section class="dlg-group">
                        <h3 class="dlg-sec">{{ tUI('dialog.skills_range').replace('{min}', 1).replace('{max}', MAX_ACTIVE_LEVEL) }}</h3>
                        <div v-for="(skill, index) in activeSkills" :key="'active-' + index" class="dlg-row skill-row">
                            <span class="dlg-row-name">{{ skillLabel(skill) }}</span>
                            <div class="dlg-row-ctl">
                                <select
                                    class="ui-select skill-select"
                                    :aria-label="`${skillLabel(skill)} ${tUI('dialog.current')}`"
                                    :value="getActiveValue(skill, 'current')"
                                    @change="onActiveSkillChange(skill, 'current', Number($event.target.value))"
                                >
                                    <option v-for="lvl in MAX_ACTIVE_LEVEL" :key="lvl" :value="lvl">{{ lvl }}</option>
                                </select>
                                <Icon name="arrowRight" :size="14" />
                                <select
                                    class="ui-select skill-select"
                                    :aria-label="`${skillLabel(skill)} ${tUI('dialog.target')}`"
                                    :value="getActiveValue(skill, 'target')"
                                    @change="onActiveSkillChange(skill, 'target', Number($event.target.value))"
                                >
                                    <option v-for="lvl in MAX_ACTIVE_LEVEL" :key="lvl" :value="lvl">{{ lvl }}</option>
                                </select>
                                <span class="dlg-row-max">/{{ MAX_ACTIVE_LEVEL }}</span>
                            </div>
                        </div>
                    </section>

                    <!-- One-time unlocks: 0 = locked, 1 = unlocked. No level range. -->
                    <section class="dlg-group">
                        <h3 class="dlg-sec">{{ tUI('dialog.unlocks') }}</h3>
                        <div v-for="(skill, index) in passiveSkills" :key="'passive-' + index" class="dlg-row skill-row">
                            <span class="dlg-row-name">{{ skillLabel(skill) }}</span>
                            <div class="dlg-row-ctl">
                                <label class="ui-check unlock-toggle">
                                    <input
                                        type="checkbox"
                                        :checked="getPassiveValue(skill, 'current') > 0"
                                        @change="onUnlockToggle(skill, 'current', $event.target.checked)"
                                    />
                                    <span>{{ tUI('dialog.owned') }}</span>
                                </label>
                                <Icon name="arrowRight" :size="14" />
                                <label class="ui-check unlock-toggle">
                                    <input
                                        type="checkbox"
                                        :checked="getPassiveValue(skill, 'target') > 0"
                                        @change="onUnlockToggle(skill, 'target', $event.target.checked)"
                                    />
                                    <span>{{ tUI('dialog.want') }}</span>
                                </label>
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
/**
 * Duet Night Abyss character dialog.
 *
 * Same two-axis shape as the WutheringWaves dialog (levelable skills +
 * passives), with one behavioural difference: DNA's six talent/passive entries
 * are one-time unlocks rather than levels, so they render as Owned/Want
 * checkboxes that write 0/1 into the same current_level/target_level fields the
 * progression engine already reads.
 */
import { ref, computed } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { calculateLevelMaterials, calculateSkillMaterials, calculatePassiveMaterials } from '@/services/materialHelper/character';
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

// weapon_type ids are snake_case; show them as words
const formatWeaponType = (type) => {
    if (!type) return '—';
    if (type === 'all') return tUI('common.all');
    return type.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
};

const closeDialog = () => emit('close');
const updateCharacter = () => emit('updateCharacter');

// Highest level the skill selects offer (options 1..MAX_ACTIVE_LEVEL)
const MAX_ACTIVE_LEVEL = 10;
const tr = (key, fallback) => { const v = tUI(key); return v === key ? fallback : v; };
const skillLabel = (skill) => tr(`skill.dna.${skill.model_value}`, skill.label);
// Value a checked unlock box writes; unchecked writes 0
const UNLOCKED = 1;

const getActiveValue = (skill, type) => {
    const key = `${skill.model_value}_${type}_level`;
    if (!props.settings.activeSkills) {
        props.settings.activeSkills = {};
    }
    if (props.settings.activeSkills[key] === undefined) {
        props.settings.activeSkills[key] = 1;
    }
    return props.settings.activeSkills[key];
};

const getPassiveValue = (skill, type) => {
    const key = `${skill.model_value}_${type}_level`;
    if (!props.settings.passiveSkills) {
        props.settings.passiveSkills = {};
    }
    if (props.settings.passiveSkills[key] === undefined) {
        props.settings.passiveSkills[key] = skill.min ?? 0;
    }
    return props.settings.passiveSkills[key];
};

const onLevelChange = (type, value) => {
    const items = props.levelItems;
    const currentKey = type === 'current' ? 'currentLevel' : 'targetLevel';
    props.settings[currentKey] = value;

    const currentIdx = items.findIndex(item => item.value === props.settings.currentLevel);
    const targetIdx = items.findIndex(item => item.value === props.settings.targetLevel);

    if (currentIdx > targetIdx) {
        if (type === 'current') {
            props.settings.targetLevel = props.settings.currentLevel;
        } else {
            props.settings.currentLevel = props.settings.targetLevel;
        }
    }

    updateCharacter();
};

const onActiveSkillChange = (skill, type, value) => {
    const currentKey = `${skill.model_value}_current_level`;
    const targetKey = `${skill.model_value}_target_level`;

    if (type === 'current') {
        props.settings.activeSkills[currentKey] = value;
        if (value > props.settings.activeSkills[targetKey]) {
            props.settings.activeSkills[targetKey] = value;
        }
    } else {
        props.settings.activeSkills[targetKey] = value;
        if (value < props.settings.activeSkills[currentKey]) {
            props.settings.activeSkills[currentKey] = value;
        }
    }

    updateCharacter();
};

/**
 * Unlocks are binary. Checking "Owned" implies the goal is met, so it drags
 * "Want" along; unchecking "Want" drags "Owned" down for the same reason the
 * level selects clamp each other.
 */
const onUnlockToggle = (skill, type, checked) => {
    const currentKey = `${skill.model_value}_current_level`;
    const targetKey = `${skill.model_value}_target_level`;
    const value = checked ? UNLOCKED : 0;

    if (!props.settings.passiveSkills) {
        props.settings.passiveSkills = {};
    }

    if (type === 'current') {
        props.settings.passiveSkills[currentKey] = value;
        if (value > (props.settings.passiveSkills[targetKey] ?? 0)) {
            props.settings.passiveSkills[targetKey] = value;
        }
    } else {
        props.settings.passiveSkills[targetKey] = value;
        if (value < (props.settings.passiveSkills[currentKey] ?? 0)) {
            props.settings.passiveSkills[currentKey] = value;
        }
    }

    updateCharacter();
};

/**
 * Every target to the highest value its control offers; currents are left
 * alone. Each target is >= its current, so no clamping of currents is needed.
 */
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
        props.settings.passiveSkills[`${skill.model_value}_target_level`] = UNLOCKED;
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
</script>
