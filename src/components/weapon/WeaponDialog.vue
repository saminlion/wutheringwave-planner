<template>
    <div v-if="visible" class="ui-scrim dlg-scrim dialog-overlay" @click.self="closeDialog">
        <div class="ui-dialog ui dlg dlg-narrow" role="dialog" aria-modal="true" :aria-label="weaponName">
            <div class="ui-dialog-head dialog-header">
                <img :src="weapon?.icon || ''" :data-name="weaponName" alt="" class="dlg-avatar weapon" />
                <h2 class="dlg-name">{{ weaponName }}</h2>
                <div class="header-spacer ui-spacer"></div>
                <MaxButton @click="setAllMax" />
                <button type="button" class="ui-btn icon quiet dlg-close close-btn" :aria-label="tUI('common.close')" :title="tUI('common.close')" @click="closeDialog"><Icon name="x" :size="18" /></button>
            </div>

            <div class="ui-dialog-body dialog-content">
                <LevelRange
                    :title="tUI('dialog.weapon_level')"
                    :items="levelItems"
                    :current="settings?.currentLevel || '1'"
                    :target="settings?.targetLevel || '1'"
                    @change="onLevelChange"
                />
                <DialogMaterials :materials="weaponMaterials" />
            </div>

            <div class="ui-dialog-foot">
                <button type="button" class="ui-btn go complete-tab-btn" @click="completeLevel">
                    <Icon name="check" :size="16" :stroke="2.5" />{{ tUI('dialog.complete_level') }}
                </button>
            </div>
        </div>
    </div>
</template>

<script setup>
import { computed } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { calculateWeaponMaterials } from '@/services/materialHelper/weapon';
import MaxButton from '@/components/common/MaxButton.vue';
import Icon from '@/components/common/Icon.vue';
import LevelRange from '@/components/common/LevelRange.vue';
import DialogMaterials from '@/components/common/DialogMaterials.vue';
import '@/components/common/growthDialog.css';

const { tUI, tWeapon } = useLocale();

const props = defineProps({
    visible: Boolean,
    weapon: Object,
    settings: Object,
    levelItems: Array,
});

const emit = defineEmits(['close', 'updateweapon', 'completeTab']);

const closeDialog = () => emit('close');

const weaponName = computed(() => tWeapon(props.weapon?.game_id, props.weapon?.display_name) || props.weapon?.display_name || '');

const weaponMaterials = computed(() => {
    if (!props.weapon || !props.settings) return {};
    try {
        return calculateWeaponMaterials(props.settings, props.weapon, props.weapon?.rarity) || {};
    } catch {
        return {};
    }
});

const onLevelChange = (type, value) => {
    if (!props.settings) return;
    const key = type === 'current' ? 'currentLevel' : 'targetLevel';
    props.settings[key] = value;

    const items = props.levelItems || [];
    const currentIdx = items.findIndex(item => item.value === props.settings.currentLevel);
    const targetIdx = items.findIndex(item => item.value === props.settings.targetLevel);
    if (currentIdx > targetIdx) {
        props.settings[type === 'current' ? 'targetLevel' : 'currentLevel'] = value;
    }
    emit('updateweapon');
};

/** MAX: target → the highest selectable level; current is left alone. */
const setAllMax = () => {
    const items = props.levelItems || [];
    if (!props.settings || !items.length) return;
    props.settings.targetLevel = items[items.length - 1].value;
    emit('updateweapon');
};

const completeLevel = () => {
    emit('completeTab', {
        tabType: 'level',
        materials: weaponMaterials.value,
        settingsUpdate: { currentLevel: props.settings.targetLevel },
    });
};
</script>
