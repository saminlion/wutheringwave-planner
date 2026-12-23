<template>
  <!-- A growth dialog's level pair: current → target. The dialog keeps the pair in order. -->
  <section class="dlg-level" :aria-label="title">
    <h3 class="dlg-sec">{{ title }}</h3>
    <div class="dlg-level-row">
      <label class="ui-field">
        <span class="ui-label">{{ tUI('dialog.current') }}</span>
        <select class="ui-select level-select" :value="current" @change="$emit('change', 'current', $event.target.value)">
          <option v-for="item in items" :key="item.value" :value="item.value">{{ optionLabel(item) }}</option>
        </select>
      </label>
      <Icon name="arrowRight" :size="18" class="dlg-level-arrow" />
      <label class="ui-field">
        <span class="ui-label">{{ tUI('dialog.target') }}</span>
        <select class="ui-select level-select" :value="target" @change="$emit('change', 'target', $event.target.value)">
          <option v-for="item in items" :key="item.value" :value="item.value">{{ optionLabel(item) }}</option>
        </select>
      </label>
    </div>
    <slot />
  </section>
</template>

<script setup>
import Icon from '@/components/common/Icon.vue';
import { useLocale } from '@/composables/useLocale';

defineProps({
  title: { type: String, required: true },
  items: { type: Array, default: () => [] },
  current: { type: [String, Number], default: '' },
  target: { type: [String, Number], default: '' },
});
defineEmits(['change']);
const { tUI } = useLocale();

// every game's config labels its levels 'Level 20' / 'Level 20 Ascended'; anything else shows as is
const optionLabel = (item) => {
  const m = /^Level (\d+)( Ascended)?$/.exec(String(item.label ?? ''));
  if (!m) return item.label ?? item.value;
  return tUI(m[2] ? 'dialog.level_n_ascended' : 'dialog.level_n').replace('{n}', m[1]);
};
</script>

<style>
.dlg-level-row { display: flex; align-items: flex-end; gap: 12px; }
.dlg-level-row .ui-field { flex: 1 1 0; } /* the pair spans the dialog: its ends are the content's edges */
.dlg-level-row .ui-select { width: 100%; font-weight: 600; font-variant-numeric: tabular-nums; }
.dlg-level-arrow { flex: none; margin-bottom: 9px; color: var(--ui-muted); }
@media (max-width: 700px) {
  .dlg-level-arrow { margin-bottom: 13px; }
  /* room for "Lv. 70 · Ascended" in half a phone */
  .dlg-level-row { gap: 6px; }
  .ui .dlg-level-row .ui-select { padding-left: 8px; padding-right: 22px; background-position: right 7px center; }
}
</style>
