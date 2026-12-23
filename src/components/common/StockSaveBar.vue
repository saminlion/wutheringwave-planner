<template>
  <!-- Stock numbers typed but not saved, on every page, bottom right above the sync pill. While an
       editor is open the buttons are in its foot, so there is one Save on screen. -->
  <div v-if="drafts.count && !drafts.editing" class="save-bar ui" role="status">
    <StockSave @fix="toBoard"><span class="sb-text">{{ fill('planner.save.pending', { n: drafts.count }) }}</span></StockSave>
  </div>
  <div v-else-if="drafts.lost && !drafts.editing" class="save-bar ui" role="status">
    <span class="sb-text">{{ fill('planner.save.discarded', { n: drafts.lost }) }}</span>
    <button class="ui-btn" @click="drafts.restore()">{{ tUI('planner.save.restore') }}</button>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, reactive, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toast } from 'vue3-toastify';
import { useLocale } from '@/composables/useLocale';
import { useStockDrafts } from '@/composables/useStockDrafts';
import StockSave from '@/components/common/StockSave.vue';

const { tUI } = useLocale();
const route = useRoute();
const router = useRouter();
const drafts = reactive(useStockDrafts());
const fill = (key, vars) => Object.entries(vars).reduce((text, [k, v]) => text.replaceAll(`{${k}}`, v), tUI(key));

// the pages with a material board fix a number in place and have their own toast
const onBoardPage = () => ['/planner', '/inventory'].includes(route.path);
const toBoard = () => { if (!onBoardPage()) router.push('/planner'); };
watch(() => drafts.saved.seq, () => { if (!onBoardPage()) toast.success(drafts.saved.label, { position: 'bottom-center', autoClose: 2500 }); });

// ⌘S / ⌘Enter from anywhere, but not from behind a dialog
const onKey = (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
  if (e.key.toLowerCase() !== 's' && e.key !== 'Enter') return;
  if (!drafts.count || document.querySelector('.ui-scrim')) return;
  e.preventDefault();
  if (drafts.errors.length) toBoard();
  drafts.save();
};
onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey));
</script>

<style scoped>
.save-bar {
  position: fixed;
  right: 16px;
  bottom: calc(16px + var(--save-lift, 0px) + env(safe-area-inset-bottom, 0px));
  z-index: 401; /* the sync pill's layer: over the page, under the header and the dialogs */
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: calc(100% - 32px);
  padding: 7px 7px 7px 14px;
  background: var(--ui-raise);
  border: 1px solid var(--ui-accent);
  border-radius: 12px;
  box-shadow: var(--ui-shadow);
}
.sb-text { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@media (max-width: 700px) {
  .save-bar { left: 12px; right: 12px; max-width: none; }
  .save-bar :deep(.stock-save) { flex: 1; }
  .sb-text { flex: 1; min-width: 0; }
}
</style>
<style>
/* above the sync pill when there is one; beside the change log, not over it */
.app-shell:has(.sync-pill) .save-bar { --save-lift: 44px; }
.app-shell:has(.pl-log) .save-bar { right: 416px; }
@media (max-width: 700px) {
  .app-shell:has(.sync-pill) .save-bar { --save-lift: 52px; }
  .app-shell:has(.pl-log) .save-bar { right: 12px; }
}
</style>
