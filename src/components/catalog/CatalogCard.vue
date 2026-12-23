<template>
  <!-- A character / weapon on the selection pages: its portrait on the rarity/element art (the
       item's identity — kept), the name on a solid band so it reads on any art, and a gold check
       when a goal for it is in the plan (hidden goals included). -->
  <button type="button" class="cat-card" :class="{ planned }">
    <span class="art" :style="art">
      <img v-if="icon && !failed" :src="icon" alt="" loading="lazy" decoding="async" @error="failed = true" />
      <span v-else class="no-art" aria-hidden="true">{{ name.trim().charAt(0) }}</span>
      <span v-if="planned" class="in-plan" :title="plannedLabel" aria-hidden="true"><Icon name="check" :size="14" :stroke="3" /></span>
    </span>
    <span class="name" :title="name"><span>{{ wrappable }}</span></span>
    <span v-if="planned" class="sr"> · {{ plannedLabel }}</span>
  </button>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import Icon from '@/components/common/Icon.vue';

const props = defineProps({
  name: { type: String, required: true },
  icon: { type: String, default: '' },
  art: { type: Object, default: () => ({}) },
  planned: { type: Boolean, default: false },
  plannedLabel: { type: String, default: '' },
});
// a name with an underscore may break after it ("Phoxhunter_ / Lumino"), not inside a word
const wrappable = computed(() => props.name.replace(/_/g, '_\u200b'));
const failed = ref(false);
watch(() => props.icon, () => { failed.value = false; });
</script>
