<template>
  <!-- Save applies everything typed, wherever it was typed: the count is all of it. `ui`: inside .pl
       the page's button reset would take the buttons' frames -->
  <span class="stock-save ui">
    <span v-if="drafts.errors.length" class="ss-note bad"><Icon name="alert" :size="14" /> {{ fill('planner.save.errors', { n: drafts.errors.length }) }}</span>
    <slot v-else />
    <button class="ui-btn ss-cancel" :disabled="!drafts.count" @click="drafts.cancel()">{{ tUI('common.cancel') }}</button>
    <button v-if="drafts.errors.length" class="ui-btn ss-save" @click="$emit('fix'); drafts.save()">{{ tUI('planner.save.fix') }}</button>
    <button v-else class="ui-btn primary ss-save" :disabled="!drafts.count" :title="saveKey" @click="drafts.save()"><Icon name="check" :size="15" :stroke="3" /> {{ drafts.count ? fill('planner.save.save', { n: drafts.count }) : tUI('common.save') }}</button>
  </span>
</template>

<script setup>
/** Cancel + Save for the stock numbers typed so far: the editor's foot and the floating bar. */
import { reactive } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { useStockDrafts } from '@/composables/useStockDrafts';
import Icon from '@/components/common/Icon.vue';

defineEmits(['fix']);
const { tUI } = useLocale();
const drafts = reactive(useStockDrafts());
const fill = (key, vars) => Object.entries(vars).reduce((text, [k, v]) => text.replaceAll(`{${k}}`, v), tUI(key));
const saveKey = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘S' : 'Ctrl+S';
</script>

<style scoped>
.stock-save { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
.ss-note { display: inline-flex; align-items: center; gap: 5px; font-weight: 600; }
.ss-save { min-width: 96px; font-variant-numeric: tabular-nums; }
</style>
