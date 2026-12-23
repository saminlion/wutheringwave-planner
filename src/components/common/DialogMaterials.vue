<template>
  <!-- What a growth dialog's tab costs: the planner's material tile at dialog size (.ui-item, 48px)
       — icon on its rarity colour, the amount under it. Read only: stock is edited on the planner. -->
  <section class="dlg-mats" :aria-label="tUI('dialog.required_materials')">
    <h3 class="dlg-sec">{{ tUI('dialog.required_materials') }}</h3>
    <ul v-if="items.length" class="dlg-mat-grid">
      <li v-for="it in items" :key="it.id" class="ui-item" :title="`${it.name} ×${it.full}`">
        <span class="art" :class="'r' + it.rarity"><img v-if="it.icon" :src="it.icon" :alt="it.name" loading="lazy" /></span>
        <span class="qty">{{ it.short }}</span>
      </li>
    </ul>
    <p v-else class="dlg-mats-none">{{ tUI('dialog.no_materials') }}</p>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { getMaterialFieldById, getMaterialIcon } from '@/services/materialHelper/dbUtils';
import { useGameStore } from '@/store/game';

const props = defineProps({ materials: { type: Object, default: () => ({}) } });
const { tUI, tMaterial } = useLocale();
const gameStore = useGameStore();

// EXP is stored as its category key; the highest-value item stands for it (as getMaterialIcon does)
const expTop = (id) => {
  const cat = gameStore.getData?.('materials')?.[id];
  if (!cat || typeof cat !== 'object') return null;
  const items = Object.values(cat).filter((i) => typeof i?.value === 'number' && i.value > 0);
  return items.length ? items.reduce((a, b) => (b.value > a.value ? b : a)) : null;
};

const full = (n) => Number(Math.round(n)).toLocaleString('en-US');
// same rule as the planner's tiles (compactNum): the amount has to fit under a 48px icon
const short = (n) => (n >= 1e6
  ? `${(n / 1e6).toFixed(n >= 1e7 ? 1 : 2).replace(/\.?0+$/, '')}M`
  : n >= 1e5 ? `${Math.round(n / 1e3)}k` : full(n));

const nameOf = (id) => {
  const label = getMaterialFieldById(id, 'label');
  if (label) return tMaterial(id, label) || label;
  const cat = tUI(`category.${id}`); // EXP is stored as its category key
  return cat === `category.${id}` ? String(id) : cat;
};

const items = computed(() => Object.entries(props.materials || {})
  .filter(([id, qty]) => id !== 'processed' && qty > 0)
  .map(([id, qty]) => {
    const top = expTop(id);
    const rarity = Number(getMaterialFieldById(id, 'rarity') ?? getMaterialFieldById(id, 'tier') ?? top?.rarity ?? top?.tier) || 0;
    return { id, icon: getMaterialIcon(id), name: nameOf(id), full: full(qty), short: short(qty), rarity: Math.min(Math.max(rarity, 0), 5) };
  }));
</script>

<style>
/* not scoped: the section heading and the tiles are shared by every growth dialog */
/* .ui h3 resets margins, so this needs the .ui in front */
.ui .dlg-sec { margin: 0 0 12px; font-size: 13px; font-weight: 700; color: var(--ui-text-2); }
.dlg-mats { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--ui-line); }
.dlg-mat-grid { display: flex; flex-wrap: wrap; gap: 10px 8px; margin: 0; padding: 0; list-style: none; }
/* rarity art keeps its own colours (same as the planner tiles) */
.dlg-mat-grid .art.r1 { background: linear-gradient(160deg, #5b5e66, #2d2f35); }
.dlg-mat-grid .art.r2 { background: linear-gradient(160deg, #3f7d52, #1f3a29); }
.dlg-mat-grid .art.r3 { background: linear-gradient(160deg, #3f6aa8, #1d3150); }
.dlg-mat-grid .art.r4 { background: linear-gradient(160deg, #7a54b8, #382656); }
.dlg-mat-grid .art.r5 { background: linear-gradient(160deg, #c08a3e, #5a3d17); }
.ui .dlg-mats-none { margin: 0; padding: 14px; border: 1px dashed var(--ui-line-2); border-radius: 8px; color: var(--ui-muted); text-align: center; font-size: 13px; }
</style>
