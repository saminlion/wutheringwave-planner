<template>
  <!-- One filter as a row of chips: its label in the first grid column, the chips in the second.
       The options come from the game config as they are; 'all' shows as "All" and is pressed when
       nothing narrows. Pressing a pressed chip again goes back to all. -->
  <div class="cat-row" :data-filter="name">
    <span :id="labelId" class="ui-chips-label">{{ label }}</span>
    <div class="ui-chips" role="group" :aria-labelledby="labelId">
      <button v-for="opt in options" :key="opt.value" type="button" class="ui-chip" :data-value="opt.value"
              :aria-pressed="String(modelValue === opt.value)" @click="pick(opt.value)">
        <span v-if="dot && dot(opt.value)" class="dot" :style="{ background: dot(opt.value) }" aria-hidden="true" />
        {{ nameOf(opt) }}
        <Icon v-if="star && /^\d+$/.test(String(opt.label))" name="star" :size="13" class="star" />
      </button>
    </div>
  </div>
</template>

<script setup>
import { useId } from 'vue';
import Icon from '@/components/common/Icon.vue';
import { useGameTerm } from '@/composables/useGameTerm';

const props = defineProps({
  name: { type: String, required: true },
  label: { type: String, required: true },
  options: { type: Array, required: true },
  modelValue: { type: String, required: true },
  /** value → colour for a small swatch before the label (element colours from the game config) */
  dot: { type: Function, default: null },
  /** numeric labels are rarities: draw a star after them */
  star: { type: Boolean, default: false },
});
const emit = defineEmits(['update:modelValue']);
const termOf = useGameTerm();
const nameOf = (opt) => termOf(opt.value, opt.label);
const labelId = `cat-${props.name}-${useId()}`;

const pick = (value) => emit('update:modelValue', value === props.modelValue && value !== 'all' ? 'all' : value);
</script>
