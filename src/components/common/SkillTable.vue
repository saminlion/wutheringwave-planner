<template>
  <!-- The skills tab of a character dialog, laid out the way the game shows them: one row per
       skill, its level and the nodes hanging off it on the same row. Mockups:
       LocalOnly/mockups/10a–10d-skills-*.png. Narrow dialogs (phone) stack each control under the
       skill name with a short tag. -->
  <div class="skt">
    <div class="skt-grid">
      <template v-for="group in groups" :key="group.id">
        <div class="skt-gt">{{ group.title }}</div>
        <div class="skt-ch" aria-hidden="true"></div>
        <div v-for="(col, ci) in group.cols" :key="group.id + '-col-' + ci" class="skt-ch">{{ col }}</div>
        <template v-for="row in group.rows" :key="group.id + '-' + row.id">
          <div class="skt-sep" aria-hidden="true"></div>
          <div :class="['skt-nm', { child: row.child }]" :data-row="row.id">
            <span class="skt-nmt" :title="row.label">{{ row.label }}</span>
            <span v-if="row.sub" class="skt-sub">{{ row.sub }}</span>
          </div>
          <div v-for="(cell, ci) in row.cells" :key="cell.key" :class="['skt-cell', { only: row.cells.length === 1 }]" :data-cell="cell.key">
            <span class="skt-tag" aria-hidden="true">{{ cell.tag }}</span>
            <select class="skt-sel" :value="cell.current" :aria-label="aria(row, group, ci, cell, 'current')"
                    @change="set(cell, 'current', Number($event.target.value))">
              <option v-for="v in values(cell)" :key="v" :value="v">{{ optionLabel(cell, v) }}</option>
            </select>
            <Icon name="arrowRight" :size="14" class="skt-arr" />
            <select class="skt-sel" :value="cell.target" :aria-label="aria(row, group, ci, cell, 'target')"
                    @change="set(cell, 'target', Number($event.target.value))">
              <option v-for="v in values(cell)" :key="v" :value="v">{{ optionLabel(cell, v) }}</option>
            </select>
            <span class="skt-max">/{{ optionLabel(cell, cell.max) }}</span>
            <span v-if="cell.dots" class="skt-dots" aria-hidden="true">
              <i v-for="v in cell.max - cell.min" :key="v" :class="['skt-dot', dotState(cell, cell.min + v)]"></i>
            </span>
          </div>
        </template>
      </template>
    </div>
  </div>
</template>

<script setup>
/**
 * groups: [{ id, title, cols: [label…], rows: [{ id, label, sub?, child?, cells: [cell…] }] }]
 * cell:   { key, tag, current, target, min, max, labels?: [label for min…max], dots? }
 *
 * Emits `change(key, { current, target })` with the pair already kept in order (raising current
 * past target drags target along and the other way round), so the dialog only writes it back.
 */
import Icon from '@/components/common/Icon.vue';
import { useLocale } from '@/composables/useLocale';

defineProps({ groups: { type: Array, required: true } });
const emit = defineEmits(['change']);
const { tUI } = useLocale();
const tr = (key, fallback) => { const v = tUI(key); return v === key ? fallback : v; };

const values = (cell) => Array.from({ length: cell.max - cell.min + 1 }, (_, i) => cell.min + i);
const optionLabel = (cell, v) => (cell.labels ? cell.labels[v - cell.min] : String(v));
const dotState = (cell, n) => (n <= cell.current ? 'own' : n <= cell.target ? 'plan' : 'off');
const aria = (row, group, ci, cell, type) =>
  `${row.label} ${group.cols[ci] || cell.tag} ${type === 'current' ? tr('skilltable.current', 'current') : tr('skilltable.target', 'target')}`;

const set = (cell, type, value) => {
  let { current, target } = cell;
  if (type === 'current') { current = value; if (target < value) target = value; }
  else { target = value; if (current > value) current = value; }
  emit('change', cell.key, { current, target });
};
</script>

<style>
.skt {
  /* the app's tokens (src/styles/ui.css), under the names this table uses */
  --skt-line: var(--ui-line);
  --skt-text: var(--ui-text);
  --skt-text-2: var(--ui-text-2);
  --skt-muted: var(--ui-muted);
  --skt-input: var(--ui-input);
  --skt-input-line: var(--ui-input-line);
  --skt-accent: var(--ui-accent);
  --skt-accent-soft: var(--ui-accent-soft);
  container-type: inline-size;
  color: var(--skt-text);
  text-align: left;
  font-variant-numeric: tabular-nums;
}
.skt-grid { display: grid; grid-template-columns: minmax(96px, 168px) auto auto minmax(0, 1fr); column-gap: 16px; align-items: center; }
/* the title gets its own line: in a 600px dialog the name column is ~120px, too narrow for
   "스킬 · 게임 화면 왼쪽부터" (or any English title), and a wrapped title broke the header row */
.skt-gt { grid-column: 1 / -1; padding: 14px 0 4px; font-size: 13px; font-weight: 700; color: var(--skt-text-2); }
.skt-gt:first-child { padding-top: 0; }
.skt-ch { padding: 4px 0 6px; font-size: 12px; color: var(--skt-muted); }
.skt-sep { grid-column: 1 / -1; height: 1px; background: var(--skt-line); }
.skt-nm { grid-column: 1; display: flex; flex-direction: column; justify-content: center; min-height: 44px; min-width: 0; }
.skt-nmt { font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.skt-sub { font-size: 12px; color: var(--skt-muted); }
.skt-nm.child .skt-nmt { position: relative; padding-left: 18px; font-weight: 500; color: var(--skt-text-2); }
.skt-nm.child .skt-sub { padding-left: 18px; }
.skt-nm.child .skt-nmt::before { content: ""; position: absolute; left: 4px; top: -6px; width: 8px; height: 14px; border-left: 1px solid var(--skt-input-line); border-bottom: 1px solid var(--skt-input-line); }
.skt-cell { display: flex; align-items: center; gap: 6px; min-height: 44px; }
/* a row's only control may run on to the right: its dots must not widen the column other rows share */
.skt-cell.only { grid-column: 2 / -1; }
.skt-tag { display: none; }
.skt-sel {
  width: 64px; height: 36px; padding: 0 24px 0 10px; margin: 0;
  font: inherit; font-size: 14px; color: var(--skt-text); text-align: left;
  background: var(--skt-input) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%239ca5b7' stroke-width='2.5' stroke-linecap='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 7px center;
  border: 1px solid var(--skt-input-line); border-radius: 8px;
  appearance: none; -webkit-appearance: none; cursor: pointer;
}
/* .ui select (the dialog's reset) would drop the chevron */
.skt .skt-sel { background: var(--skt-input) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%239ca5b7' stroke-width='2.5' stroke-linecap='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") no-repeat right 7px center; border: 1px solid var(--skt-input-line); border-radius: 8px; }
.skt-sel:focus { outline: none; border-color: var(--skt-accent); box-shadow: 0 0 0 2px var(--skt-accent-soft); }
.skt-sel:focus-visible { outline: 2px solid var(--skt-accent); outline-offset: 1px; }
.skt-arr { color: var(--skt-muted); }
.skt-max { min-width: 22px; font-size: 13px; color: var(--skt-muted); }
.skt-dots { display: inline-flex; gap: 4px; min-width: 24px; }
.skt-dot { flex: none; width: 10px; height: 10px; border-radius: 50%; border: 1.5px solid var(--skt-input-line); }
.skt-dot.own { background: var(--skt-text-2); border-color: var(--skt-text-2); }
.skt-dot.plan { border: 2px solid var(--skt-accent); background: var(--skt-accent-soft); }

/* narrow dialog (phone): the name on its own line, each control under it with a short tag */
@container (max-width: 460px) {
  .skt-grid { grid-template-columns: minmax(0, 1fr); }
  .skt-gt { grid-column: 1 / -1; }
  .skt-ch { display: none; }
  .skt-nm { grid-column: 1 / -1; min-height: 0; padding-top: 12px; flex-direction: row; justify-content: flex-start; align-items: baseline; gap: 8px; }
  .skt-nm.child .skt-sub { padding-left: 0; }
  /* `.only` too: its `2 / -1` outranks a plain .skt-cell and made extra columns that crushed the names */
  .skt-cell, .skt-cell.only { grid-column: 1 / -1; min-height: 52px; }
  .skt-tag { display: inline-block; width: 64px; font-size: 13px; color: var(--skt-muted); }
  .skt-sel { height: 44px; }
}
</style>
