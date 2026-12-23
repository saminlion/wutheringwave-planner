<template>
    <!-- Sits in a growth dialog's header next to the close button. The dialog owns what "max" means
         (its own level list / skill ranges); this is only the shared look: the gold primary action. -->
    <button type="button" class="ui-btn sm primary max-btn" :title="tUI('common.maxAllHint')" :aria-label="tUI('common.maxAllHint')" @click="$emit('click')">
        {{ tUI('common.max') }}
    </button>
</template>

<script setup>
import { useLocale } from '@/composables/useLocale';

defineEmits(['click']);
const { tUI } = useLocale();
</script>

<style>
.ui-btn.max-btn { flex: none; min-width: 56px; font-weight: 800; letter-spacing: .02em; }
</style>
