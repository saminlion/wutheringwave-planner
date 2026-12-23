<template>
  <!-- What just happened, bottom right, for a few seconds. Undo is the way out when something saved
       turns out wrong, not a step of the work: a plain button here, and in the log afterwards.
       Undo keeps its place when the text or the button before it changes.
       Numbers typed but not saved have their own bar (StockSaveBar), and no Undo beside it. -->
  <div v-if="toastText && toastOpen && (noticeLive || !m.drafts.count)" class="pl-toast" :class="{ warn: toastWarn }" role="status"
       @pointermove="holdToast" @pointerleave="restartToast" @focusin="holdToast" @focusout="restartToast">
    <span class="toast-msg" :title="toastText">{{ toastWarn ? tUI('planner.toast.big_drop') + ' · ' : '' }}{{ toastText }}</span>
    <template v-if="!m.drafts.count">
      <button v-if="redoDepth" class="redo-btn" :title="redoKey" @click="doRedo"><Icon name="redo" :size="15" /> {{ tUI('planner.redo') }}</button>
      <button v-if="undoDepth" class="undo-btn" :title="`${undoKey} · ${nextUndo}`" @click="doUndo"><Icon name="undo" :size="15" /> {{ tUI('planner.undo') }}</button>
      <!-- last: it stands where Save was, and a second click there must do no harm -->
      <button class="toast-log" @click="ui.showLog = true">{{ tUI('planner.log.title_short') }}</button>
    </template>
  </div>
  <ChangeLog v-if="ui.showLog" @close="ui.showLog = false" />
</template>

<script setup>
import { computed, inject } from 'vue';
import { useLocale } from '@/composables/useLocale';
import Icon from '@/components/common/Icon.vue';
import ChangeLog from './ChangeLog.vue';

const m = inject('planner');
const { ui, doUndo, doRedo, undoKey, redoKey, toastText, toastWarn, toastOpen, noticeLive, holdToast, restartToast, undoDepth, redoDepth } = inject('plannerUi');
const { tUI } = useLocale();
// what the button takes back next (its tooltip: the text beside it is about the last thing done)
const nextUndo = computed(() => m.history.top()?.label || '');
</script>
