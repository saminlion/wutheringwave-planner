<template>
  <div class="tasks" role="group" :aria-label="tUI('planner.tasks')">
    <label v-for="{ task, reset, days } in rows" :key="task.id" :class="{ expired: !reset }">
      <input type="checkbox" :disabled="!reset" :checked="!!reset && checks[task.id] === reset"
             @change="toggle(task, reset, $event.target)" />
      <span>{{ task.name }}</span>
      <small v-if="!reset">{{ tUI('planner.tasks_refresh') }}</small>
      <small v-else-if="task.type === 'periodic'">{{ days ? 'D-' + days : 'D-Day' }}</small>
    </label>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { loadFromStorage, saveToStorage } from '@/utils/storage';
import { taskReset } from '@/utils/taskSchedule';

const props = defineProps({ tasks: Array, gameId: String });
const { tUI } = useLocale();
const checks = ref(loadFromStorage('tasks', {}, props.gameId) || {});
const now = ref(Date.now());
const rows = computed(() => props.tasks.map(task => {
  const reset = taskReset(task, now.value);
  return { task, reset, days: reset ? Math.floor((reset - now.value) / 86400000) : 0 };
}));

function toggle(task, reset, input) {
  refresh();
  if (reset !== taskReset(task, now.value)) {
    input.checked = false;
    return;
  }
  const next = { ...checks.value };
  if (input.checked) next[task.id] = reset;
  else delete next[task.id];
  if (saveToStorage('tasks', next, props.gameId)) checks.value = next;
  else input.checked = !input.checked;
}

const refresh = () => { now.value = Date.now(); };
let timer;
onMounted(() => {
  timer = setInterval(refresh, 15000);
  document.addEventListener('visibilitychange', refresh);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  document.removeEventListener('visibilitychange', refresh);
});
</script>

<style scoped>
.tasks {
  display: flex;
  flex-wrap: wrap;
  gap: 0 16px;
  padding: 2px 12px;
  margin-bottom: 12px;
  border: 1px solid var(--ui-line);
  border-radius: 12px;
  background: var(--ui-panel);
}
.tasks label { display: flex; align-items: center; gap: 6px; min-height: 40px; font-size: 14px; cursor: pointer; }
.tasks input { width: 18px; height: 18px; margin: 0; accent-color: var(--ui-accent-fill); cursor: inherit; }
.tasks input:focus-visible { outline: 2px solid var(--ui-accent); outline-offset: 2px; }
.tasks input:checked + span { color: var(--ui-text-2); text-decoration: line-through; }
.tasks small { color: var(--ui-accent); font-weight: 600; font-variant-numeric: tabular-nums; }
.tasks .expired { cursor: default; }
.tasks .expired small { color: var(--ui-bad); }
@media (pointer: coarse) { .tasks label { min-height: 44px; } }
</style>
