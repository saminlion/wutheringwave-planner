<template>
  <aside class="pl-log" role="dialog" :aria-label="tUI('planner.log.title')">
    <div class="log-head">
      <b>{{ tUI('planner.log.title') }}</b>
      <input v-model="query" type="search" :placeholder="tUI('planner.log.search')" :aria-label="tUI('planner.log.search')" />
      <button @click="$emit('close')">{{ tUI('common.close') }} <kbd>Esc</kbd></button>
    </div>
    <p class="muted small log-note">{{ m.fill('planner.log.note', { n: 200 }) }}</p>
    <p v-if="!filtered.length" class="muted log-empty">{{ tUI('planner.log.empty') }}</p>
    <ul class="log-list">
      <li v-for="e in filtered" :key="e.seq" :class="{ off: e.reverted || e.undone, rev: e.revertOf }">
        <span class="log-time">{{ hhmm(e.time) }}</span>
        <div class="log-body">
          <div class="log-label">{{ e.label }}</div>
          <div v-if="Object.keys(e.deltas || {}).length > 1" class="log-detail">{{ deltaSummary(e) }}</div>
          <div v-if="e.reverted" class="log-state">{{ tUI('planner.log.reverted') }}</div>
          <div v-else-if="e.undone" class="log-state">{{ m.fill('planner.log.undone', { key: undoKey }) }}</div>
        </div>
        <!-- each change has its own way back; the newest thing taken back can be put back -->
        <button v-if="!e.reverted && !e.undone && !e.revertOf" class="log-revert" @click="revert(e.seq)">{{ tUI('planner.undo') }}</button>
        <button v-else-if="e.undone && e.seq === m.history.redoTop()?.seq" class="log-revert back" @click="doRedo">{{ tUI('planner.redo') }}</button>
        <button v-else-if="e.revertOf && !e.undone && e.seq === m.history.top()?.seq" class="log-revert back" @click="doUndo">{{ tUI('planner.redo') }}</button>
      </li>
    </ul>
  </aside>
</template>

<script setup>
import { computed, inject, ref } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { fmt } from '@/composables/usePlannerModel';

defineEmits(['close']);
const m = inject('planner');
const { say, undoKey, doUndo, doRedo } = inject('plannerUi');
const { tUI } = useLocale();

const query = ref('');
const hhmm = (iso) => {
  const t = new Date(iso);
  const sameDay = t.toDateString() === new Date().toDateString();
  const time = t.toTimeString().slice(0, 5);
  return sameDay ? time : `${t.getMonth() + 1}/${t.getDate()} ${time}`;
};
const deltaSummary = (e) => {
  const list = Object.entries(e.deltas || {});
  const head = list.slice(0, 4).map(([id, d]) => `${m.label(id)} ${d > 0 ? '+' : ''}${fmt(d)}`).join(' · ');
  return list.length > 4 ? head + m.fill('planner.more', { n: list.length - 4 }) : head;
};
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  const log = m.history.log();
  if (!q) return log;
  return log.filter((e) => e.label.toLowerCase().includes(q) || Object.keys(e.deltas || {}).some((id) => m.label(id).toLowerCase().includes(q)));
});
const revert = (seq) => {
  if (m.unsavedNote()) { say(m.unsavedNote()); return; }
  const res = m.revertEntry(seq);
  if (!res) return;
  const clamped = res.clamped.map((id) => m.label(id)).join(', ');
  say(m.fill('planner.toast.undone', { label: res.entry.label }) + (clamped ? ' — ' + m.fill('planner.log.clamped', { names: clamped }) : ''));
};
</script>
