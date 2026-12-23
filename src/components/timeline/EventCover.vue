<template>
  <div class="event-cover" :style="fallbackStyle">
    <img
      v-if="src && !failed"
      :src="src"
      :alt="alt"
      loading="lazy"
      @error="failed = true"
    />
    <span v-else class="cover-initial">{{ initial }}</span>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { customColor, inkOn } from './eventColor';

const props = defineProps({
  src: { type: String, default: '' },
  alt: { type: String, default: '' },
  color: { type: String, default: '' },
});

// A broken image URL must never blank the card — fall back to the color tile.
const failed = ref(false);
watch(() => props.src, () => { failed.value = false; });

const initial = computed(() => (props.alt || '?').trim().charAt(0).toUpperCase());

// A colour picked in the sheet fills the tile flat, with whichever ink reads on it;
// the default colour leaves the neutral tile from the stylesheet.
const fallbackStyle = computed(() => {
  const tint = customColor(props.color);
  return tint ? { background: tint, color: inkOn(tint) } : null;
});
</script>

<style scoped>
.event-cover {
  position: relative;
  flex-shrink: 0;
  overflow: hidden;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--ui-tile);
  color: var(--ui-text-2);
}

.event-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

/* sized by the parent (font-size on the cover): 18px on a card, 12px on a gantt bar */
.cover-initial {
  font-size: 1em;
  font-weight: 700;
  line-height: 1;
  user-select: none;
}
</style>
