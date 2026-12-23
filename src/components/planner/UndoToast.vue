<template>
  <!-- the newest change (or a notice about it) with Undo, at the bottom; the log opens beside it -->
  <div v-if="toastText" class="pl-toast" :class="{ warn: toastWarn, mini: toastMini }" role="status">
    <span v-if="!toastMini" class="toast-msg">{{ toastWarn ? tUI('planner.toast.big_drop') + ' · ' : '' }}{{ toastText }}</span>
    <button v-if="undoDepth" class="undo-btn" @click="doUndo"><Icon name="undo" :size="15" /> {{ tUI('planner.undo') }} <kbd>{{ undoKey }}</kbd><span v-if="undoDepth > 1" class="muted"> ({{ undoDepth }})</span></button>
    <button v-if="!toastMini" class="toast-log" @click="ui.showLog = true">{{ tUI('planner.log.title_short') }}</button>
  </div>
  <ChangeLog v-if="ui.showLog" @close="ui.showLog = false" />
</template>

<script setup>
import { inject } from 'vue';
import { useLocale } from '@/composables/useLocale';
import Icon from '@/components/common/Icon.vue';
import ChangeLog from './ChangeLog.vue';

const { ui, doUndo, undoKey, toastText, toastWarn, toastMini, undoDepth } = inject('plannerUi');
const { tUI } = useLocale();
</script>
