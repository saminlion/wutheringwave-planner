<template>
  <!-- A character / weapon on the selection pages: its portrait on the rarity/element art (the
       item's identity — kept), the name on a solid band so it reads on any art, and a gold check
       when a goal for it is in the plan (hidden goals included). -->
  <button type="button" class="cat-card" :class="{ planned }">
    <span class="art" :style="art">
      <img :src="icon" alt="" loading="lazy" decoding="async" />
      <span v-if="planned" class="in-plan" :title="plannedLabel" aria-hidden="true"><Icon name="check" :size="14" :stroke="3" /></span>
    </span>
    <span class="name"><span>{{ name }}</span></span>
    <span v-if="planned" class="sr"> · {{ plannedLabel }}</span>
  </button>
</template>

<script setup>
import Icon from '@/components/common/Icon.vue';

defineProps({
  name: { type: String, required: true },
  icon: { type: String, default: '' },
  art: { type: Object, default: () => ({}) },
  planned: { type: Boolean, default: false },
  plannedLabel: { type: String, default: '' },
});
</script>
