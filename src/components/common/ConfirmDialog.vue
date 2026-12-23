<template>
    <Teleport to="body">
        <div v-if="visible" class="ui-scrim confirm-overlay" @click.self="cancel">
            <div class="ui-dialog ui confirm-content" role="alertdialog" aria-modal="true" :aria-label="options.title || options.message">
                <div v-if="options.title" class="ui-dialog-head confirm-head">
                    <Icon v-if="options.danger" name="alert" :size="18" class="confirm-ic danger" />
                    <h2 class="confirm-title">{{ options.title }}</h2>
                </div>
                <div class="ui-dialog-body">
                    <p class="confirm-message">{{ options.message }}</p>
                </div>
                <div class="ui-dialog-foot confirm-actions">
                    <button type="button" class="ui-btn confirm-btn cancel" @click="cancel">{{ cancelLabel }}</button>
                    <button ref="acceptBtn" type="button" class="ui-btn confirm-btn accept" :class="options.danger ? 'danger-fill danger' : 'primary'"
                        @click="accept">{{ confirmLabel }}</button>
                </div>
            </div>
        </div>
    </Teleport>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { useConfirm } from '@/composables/useConfirm';
import { useLocale } from '@/composables/useLocale';
import Icon from '@/components/common/Icon.vue';

const { visible, options, accept, cancel } = useConfirm();
const { tUI } = useLocale();

// useConfirm's defaults are the English 'OK' / 'Cancel'; a caller that passed its own text keeps it
const confirmLabel = computed(() => (!options.value?.confirmText || options.value.confirmText === 'OK' ? tUI('common.confirm') : options.value.confirmText));
const cancelLabel = computed(() => (!options.value?.cancelText || options.value.cancelText === 'Cancel' ? tUI('common.cancel') : options.value.cancelText));

const acceptBtn = ref(null);

watch(visible, async (isOpen) => {
    if (!isOpen) return;
    await nextTick();
    acceptBtn.value?.focus();
});

const onKeydown = (e) => {
    if (!visible.value) return;
    if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
    } else if (e.key === 'Enter') {
        e.preventDefault();
        accept();
    }
};

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<style scoped>
/* above the growth dialogs (z-index 1000) it is asked from */
.confirm-overlay { z-index: 2000; }
.confirm-content { width: min(480px, 100%); }
.confirm-head { min-height: 52px; }
.confirm-ic.danger { color: var(--ui-bad); }
.confirm-message {
    line-height: 1.6;
    /* the caller builds the message with 
 */
    white-space: pre-line;
    word-break: break-word;
}
</style>
