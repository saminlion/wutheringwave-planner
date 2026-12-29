<template>
  <aside class="rail" :class="{ sheet: ui.sheet, asking: !!done, expanded }" @pointerleave="onLeave">
    <div class="rail-head">
      <b>{{ m.fill('planner.rail.title', { n: m.goals.length }) }}</b><span class="muted"> · {{ tUI('planner.rail.by_priority') }}</span>
      <label class="check small"><input v-model="ui.compact" type="checkbox" /> {{ tUI('planner.rail.compact') }}</label>
      <button class="close" :aria-label="tUI('planner.rail.close')" @click="ui.sheet = false"><Icon name="x" :size="18" /></button>
    </div>
    <div class="rail-hint">
      <template v-if="sel">{{ tUI('planner.rail.hint_selected') }}</template>
      <template v-else>{{ tUI('planner.rail.hint') }} · <Icon name="grip" :size="13" /> {{ tUI('planner.rail.hint_drag') }}</template>
    </div>
    <!-- the first choice of the list, always in the same place: every goal's materials -->
    <button class="rail-all" :aria-pressed="!sel" @click="showAll"><Icon name="layers" :size="16" />{{ m.fill('planner.rail.all', { n: m.goals.length }) }}</button>
    <div ref="railScroll" class="rail-list" :class="{ compact: ui.compact }" @wheel.passive="settle">
      <div class="rail-body" :class="{ held: held !== 0 }" :style="held ? { transform: `translateY(${held}px)` } : null">
      <!-- a grid, not a listbox: the selected row holds its own buttons -->
      <div ref="listbox" class="rail-options" tabindex="0" role="grid" :aria-label="tUI('planner.rail.list_label')"
           :aria-activedescendant="sel ? 'goal-' + sel.key : null" @keydown="onRailKey">
        <div v-for="(g, gi) in m.goals" :id="'goal-' + g.key" :key="g.key" class="goal" :data-index="gi" role="row" :aria-selected="ui.focusKey === g.key"
             :class="{ ready: state(g)?.ready, missing: !g.exists, focused: ui.focusKey === g.key, asking: doneKey === g.key, dragging: dragFrom === gi, over: dragOver === gi && dragFrom !== null && dragFrom !== gi }"
             @click="pick(g.key)">
          <div class="goal-main" role="gridcell">
          <span class="handle" aria-hidden="true" @pointerdown.stop="startDrag($event, gi)" @click.stop><Icon name="grip" :size="16" /></span>
          <span class="prio">{{ gi + 1 }}</span>
          <img v-if="g.icon" :src="g.icon" :data-name="g.name" class="face" :class="g.type" :alt="g.type === 'weapon' ? tUI('planner.weapon') : tUI('planner.character')" />
          <span v-else class="face" :class="g.type"></span>
          <div class="ginfo">
            <!-- line 1: name + how many kinds are short (right-aligned: the counts form one column) -->
            <div class="gtop">
              <span class="gname" :title="g.name">{{ g.name }}</span>
              <span v-if="!ui.compact && state(g) && !state(g).ready" class="part bad gshort"><Icon name="alert" :size="13" />{{ tUI('planner.rail.short') }} <b>{{ state(g).shortCount }}</b>{{ m.fill('planner.rail.kinds', { n: state(g).shortCount }) }}</span>
            </div>
            <!-- line 2: ready, or what it takes (one line) -->
            <div v-if="!ui.compact" class="gstate">
              <span v-if="!g.exists" class="part muted">{{ tUI('planner.rail.missing') }}</span>
              <span v-else-if="state(g)?.ready" class="part ok"><Icon name="checkCircle" :size="13" />{{ tUI('planner.rail.ready') }}</span>
              <template v-else-if="state(g)"><span v-for="p in state(g).eta" :key="p.icon" class="part eta" :title="p.title"><Icon :name="p.icon" :size="13" /><span class="eta-t">{{ p.text }}</span></span></template>
            </div>
          </div>
          <!-- the row's one Complete: always there when it can be completed, else once the row is selected -->
          <button v-if="g.exists && (state(g)?.ready || ui.focusKey === g.key)" class="complete" :class="{ wait: !state(g)?.ready }" :tabindex="ui.focusKey === g.key ? 0 : -1"
                  :title="tUI('planner.done.button_title')" :aria-label="act(g, 'planner.done.short')" @click.stop="openDone(g.key)"><Icon name="check" :size="13" :stroke="3" />{{ tUI('planner.done.short') }}</button>
          </div>
          <!-- what can be done with this goal, in words, under its own name -->
          <div v-if="ui.focusKey === g.key" class="goal-acts" role="gridcell" @click.stop>
            <button v-if="g.exists" :title="tUI('planner.rail.edit') + ' (Enter)'" :aria-label="act(g, 'planner.rail.act_edit')" @click="guard(() => openEdit(g.key))">{{ tUI('planner.rail.act_edit') }}</button>
            <button :title="tUI('planner.rail.hide') + ' (H)'" :aria-label="act(g, 'planner.rail.hide')" @click="guard(hideSel)">{{ tUI('planner.rail.hide') }}</button>
            <button class="danger" :title="tUI('planner.rail.delete') + ' (Delete)'" :aria-label="act(g, 'planner.rail.delete')" @click="guard(removeSel)">{{ tUI('planner.rail.delete') }}</button>
            <span class="acts-gap" aria-hidden="true"></span>
            <button :aria-label="act(g, 'planner.rail.to_top')" :disabled="gi === 0" @click="guard(() => moveSel(-gi, true))">{{ tUI('planner.rail.to_top') }}</button>
            <button class="arrow" :title="tUI('planner.rail.up') + ' (Alt+↑)'" :aria-label="act(g, 'planner.rail.up')" :disabled="gi === 0" @click="guard(() => moveSel(-1))"><Icon name="up" /></button>
            <button class="arrow" :title="tUI('planner.rail.down') + ' (Alt+↓)'" :aria-label="act(g, 'planner.rail.down')" :disabled="gi === m.goals.length - 1" @click="guard(() => moveSel(1))"><Icon name="down" /></button>
          </div>
        </div>
      </div>
      <div class="add-goal">
        <router-link to="/character"><Icon name="plus" :size="15" /> {{ tUI('planner.add_character') }}</router-link>
        <router-link to="/weapon"><Icon name="plus" :size="15" /> {{ tUI('planner.add_weapon') }}</router-link>
      </div>
      <!-- completed / hidden goals: out of the plan, out of the priority order -->
      <div v-if="m.hiddenGoals.length" class="hidden-block">
        <button class="hidden-toggle" :aria-expanded="ui.hiddenOpen" @click="toggleHidden">
          <Icon name="eyeOff" :size="15" /> {{ m.fill('planner.rail.hidden', { n: m.hiddenGoals.length }) }}
          <Icon :name="ui.hiddenOpen ? 'chevronUp' : 'chevronDown'" :size="14" class="caret" />
        </button>
        <ul v-if="ui.hiddenOpen" class="hidden-list">
          <li v-for="g in m.hiddenGoals" :key="g.key">
            <img v-if="g.icon" :src="g.icon" :data-name="g.name" class="face" :class="g.type" alt="" />
            <span class="gname" :title="g.name">{{ g.name }}</span>
            <button class="mini-btn" :aria-label="act(g, 'planner.rail.reveal')" @click="reveal(g.key)">{{ tUI('planner.rail.reveal') }}</button>
            <button class="mini-btn danger" :aria-label="act(g, 'planner.rail.delete')" @click="remove(g.key)">{{ tUI('planner.rail.delete') }}</button>
          </li>
        </ul>
      </div>
      </div>
    </div>
    <!-- phone: thumb zone, not the top corner -->
    <button v-if="sel && sel.exists" class="sheet-go" @click="ui.sheet = false">{{ m.fill('planner.rail.see_materials', { name: sel.name }) }} <Icon name="chevronRight" :size="16" /></button>
    <!-- Complete = a choice of two outcomes, not "are you sure": deduct, or only mark done -->
    <div v-if="done" class="dm-scrim" @click="closeDone"></div>
    <div v-if="done" class="done-menu" role="dialog" :aria-label="m.fill('planner.done.title', { name: done.goal.name })" :style="{ top: donePos.top + 'px', left: donePos.left + 'px' }"
         @keydown.esc.stop="closeDone" @keydown.tab="trapDone">
      <div class="dm-head"><img :src="done.goal.icon" :data-name="done.goal.name" class="face" :class="done.goal.type" alt="" /><b>{{ m.fill('planner.done.title', { name: done.goal.name }) }}</b></div>
      <div v-if="m.unsavedNote()" class="dm-opt off">
        <b><Icon name="lock" :size="14" /> {{ tUI('planner.done.deduct') }}</b><span class="dm-sub">{{ m.unsavedNote() }}</span>
      </div>
      <button v-else-if="done.validation.canComplete" class="dm-opt primary" @click="doDone(true)">
        <b>{{ tUI('planner.done.deduct') }}</b>
        <span class="dm-sub">{{ deductSummary }}</span>
        <span v-if="!done.priorityReady" class="dm-sub warn"><Icon name="alert" :size="13" /> {{ tUI('planner.done.uses_higher') }}</span>
      </button>
      <div v-else class="dm-opt off">
        <b><Icon name="lock" :size="14" /> {{ tUI('planner.done.cannot_deduct') }}</b>
        <span class="dm-sub">{{ tUI('planner.rail.short') }} <b class="bad">{{ done.validation.shortages.length }}</b>{{ m.fill('planner.rail.kinds', { n: done.validation.shortages.length }) }}: {{ shortNames }}</span>
      </div>
      <button class="dm-opt" :class="{ primary: !done.validation.canComplete }" @click="doDone(false)">
        <b>{{ tUI('planner.done.mark_only') }}</b><span class="dm-sub">{{ tUI('planner.done.mark_only_sub') }}</span>
      </button>
      <p class="dm-note">{{ tUI('planner.done.note') }}</p>
      <button class="dm-cancel" @click="closeDone">{{ tUI('common.cancel') }} <kbd>Esc</kbd></button>
    </div>
  </aside>
</template>

<script setup>
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { fmt, compactNum } from '@/composables/usePlannerModel';
import Icon from '@/components/common/Icon.vue';

const m = inject('planner');
const { ui, say, openEdit } = inject('plannerUi');
const { tUI } = useLocale();

const state = (g) => (g ? m.perGoal[g.key] || null : null);
const sel = computed(() => m.goals.find((g) => g.key === ui.focusKey) || null);
const selIndex = computed(() => m.goals.findIndex((g) => g.key === ui.focusKey));
const listbox = ref(null);
const railScroll = ref(null);
const focusList = () => listbox.value?.focus();

const act = (g, key) => m.fill('planner.rail.act_label', { name: g.name, action: tUI(key) });

const expanded = computed(() => ui.hiddenOpen && m.hiddenGoals.length > 0);
const pageScroll = () => expanded.value && window.innerWidth > 700;
const headerBottom = () => document.querySelector('.pl .pl-head')?.getBoundingClientRect().bottom || 0;

const toggleHidden = async (event) => {
  const button = event.currentTarget;
  const top = button.getBoundingClientRect().top;
  settle();
  ui.hiddenOpen = !ui.hiddenOpen;
  await nextTick();
  if (pageScroll()) {
    // Switching from a sticky panel to normal flow can move the toggle off screen.
    const target = Math.max(headerBottom() + 8, Math.min(top, window.innerHeight - 120));
    window.scrollBy(0, button.getBoundingClientRect().top - target);
  }
};

const rowOf = (key) => document.getElementById(`goal-${key}`);
/** Scroll the list so the whole row — its buttons too — is inside it. */
const showRow = (key) => nextTick(() => {
  const list = railScroll.value?.getBoundingClientRect();
  const row = rowOf(key)?.getBoundingClientRect();
  if (!list || !row) return;
  if (pageScroll()) {
    const top = headerBottom() + 6;
    if (row.top < top) window.scrollBy(0, row.top - top);
    else if (row.bottom > window.innerHeight - 6) window.scrollBy(0, row.bottom - window.innerHeight + 6);
    return;
  }
  if (row.bottom > list.bottom - 6) railScroll.value.scrollTop += Math.min(row.bottom - list.bottom + 6, row.top - list.top - 6);
  else if (row.top < list.top + 6) railScroll.value.scrollTop -= list.top + 6 - row.top;
});

// Selecting opens the row's buttons, which can bring them under the cursor: the second click of a
// double click must not press one.
let pickedAt = 0;
const guard = (action) => { if (performance.now() - pickedAt > 350) action(); };
const pick = (key) => {
  settle();
  ui.focusKey = ui.focusKey === key ? null : key;
  pickedAt = performance.now();
  if (window.innerWidth > 700 && !pageScroll()) window.scrollTo(0, 0);
  if (ui.focusKey) showRow(key);
};

const showAll = () => { settle(); ui.focusKey = null; ui.sheet = false; };

// ── ↑ ↓: the row stays under the cursor and its neighbours pass it ──
// Pressed again, ↑ is the same button on the same goal without moving the mouse: the list scrolls by
// as much as the row moved, and what it can't scroll is held as an offset until the pointer leaves
// (touch: until the presses stop).
const held = ref(0);
let heldTimer = null;
const settle = () => { clearTimeout(heldTimer); held.value = 0; };
const onLeave = (e) => { if (e.pointerType !== 'touch' && held.value) { settle(); if (ui.focusKey) showRow(ui.focusKey); } };
const moveSel = (d, show = false) => {
  const i = selIndex.value;
  if (i < 0) return;
  const key = sel.value.key;
  const before = rowOf(key)?.getBoundingClientRect().top;
  if (show) settle();
  m.moveGoal(i, Math.max(0, Math.min(m.goals.length - 1, i + d)));
  if (show) { showRow(key); return; }
  nextTick(() => {
    const after = rowOf(key)?.getBoundingClientRect().top;
    const list = railScroll.value;
    if (before == null || after == null || !list) return;
    const from = list.scrollTop;
    list.scrollTop += after - before;
    held.value += before - after + (list.scrollTop - from);
    clearTimeout(heldTimer);
    if (window.matchMedia?.('(pointer: coarse)').matches) heldTimer = setTimeout(() => { settle(); showRow(key); }, 1500);
  });
};
const nextKeyAfter = (i) => (m.goals[i + 1] || m.goals[i - 1])?.key ?? null;
// From the keyboard the selection goes on to the next goal; with the mouse it is cleared — hiding one
// goal is not asking to see another one's materials.
const removeSel = (e, next = null) => { if (sel.value) { settle(); m.removeGoal(sel.value.key); ui.focusKey = next; } };
const hideSel = (e, next = null) => { if (sel.value) { settle(); m.setHidden(sel.value.key, true); ui.focusKey = next; } };
const reveal = (key) => m.setHidden(key, false);
const remove = (key) => m.removeGoal(key);

let lastIndex = 0;
watch(selIndex, (i) => { if (i >= 0) lastIndex = i; });
const onRailKey = (e) => {
  const i = selIndex.value;
  const n = m.goals.length;
  if (!n) return;
  if (e.target !== e.currentTarget) { // on one of the row's buttons: the key is the button's
    if (e.key === 'Escape') { ui.focusKey = null; focusList(); }
    return;
  }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    const d = e.key === 'ArrowUp' ? -1 : 1;
    if (e.altKey) { moveSel(d, true); return; }
    // nothing selected: go on from where the selection last was
    ui.focusKey = m.goals[i < 0 ? Math.max(0, Math.min(n - 1, lastIndex)) : Math.max(0, Math.min(n - 1, i + d))].key;
    showRow(ui.focusKey);
  } else if (e.key === 'Enter' && i >= 0) { e.preventDefault(); if (sel.value.exists) openEdit(sel.value.key); }
  else if (e.key === 'Delete' && i >= 0) { e.preventDefault(); removeSel(e, nextKeyAfter(i)); }
  else if (e.key.toLowerCase() === 'h' && i >= 0 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); hideSel(e, nextKeyAfter(i)); }
  else if (e.key === 'Escape') ui.focusKey = null;
};

// ── done menu ──
const doneKey = ref(null);
const done = computed(() => (doneKey.value ? m.completionOf(doneKey.value) : null));
const donePos = ref({ top: 0, left: 0 });
const deductSummary = computed(() => {
  const c = done.value;
  if (!c?.validation.canComplete) return '';
  const out = Object.entries(c.deltas).filter(([, d]) => d < 0);
  const head = out.slice(0, 3).map(([id, d]) => `${m.label(id)} ${d <= -1e5 ? '-' + compactNum(-d) : fmt(d)}`).join(' · ');
  let text = m.fill('planner.done.deduct_sub', { n: out.length, list: head + (out.length > 3 ? m.fill('planner.more', { n: out.length - 3 }) : '') });
  if (c.validation.craftSteps.length) text += ' · ' + m.fill('planner.done.with_crafting', { n: c.validation.craftSteps.length });
  if (c.validation.substitutesUsed.length) text += ' · ' + m.fill('planner.done.with_substitutes', { n: c.validation.substitutesUsed.reduce((s, u) => s + u.count, 0) });
  return text;
});
const shortNames = computed(() => {
  const names = (done.value?.validation.shortages || []).map((s) => s.materialName);
  return names.slice(0, 3).join(', ') + (names.length > 3 ? m.fill('planner.more', { n: names.length - 3 }) : '');
});
const openDone = (key) => {
  doneKey.value = key;
  nextTick(() => nextTick(() => {
    // beside the Complete that was pressed: the title level with it, the options right under it
    const button = rowOf(key)?.querySelector('.complete')?.getBoundingClientRect();
    const railBox = railScroll.value?.getBoundingClientRect();
    const menu = document.querySelector('.pl .done-menu');
    if (button && railBox && menu && window.innerWidth > 700) {
      donePos.value = { left: railBox.right + 8, top: Math.max(60, Math.min(button.top - 14, window.innerHeight - menu.offsetHeight - 16)) };
    }
    menu?.querySelector('button')?.focus();
  }));
};
const closeDone = () => { const key = doneKey.value; doneKey.value = null; nextTick(() => (rowOf(key)?.querySelector('.complete') || listbox.value)?.focus()); };
const doDone = (deduct) => {
  const key = doneKey.value;
  if (!key) return;
  doneKey.value = null;
  const result = m.completeGoal(key, deduct);
  if (!result) { say(tUI('planner.done.failed')); return; }
  settle();
  if (ui.focusKey === key) ui.focusKey = null; // it is in Hidden now
  nextTick(() => listbox.value?.focus());
};
const trapDone = (e) => {
  const f = [...document.querySelectorAll('.pl .done-menu button')];
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
};
defineExpose({ focusList, openDone });

// ── pointer drag (mouse and touch) inside the rail; scrolls the rail near its edges ──
const dragFrom = ref(null);
const dragOver = ref(null);
let lastY = 0;
let timer = null;
const onMove = (e) => {
  lastY = e.clientY;
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.pl .goal[data-index]');
  if (el) dragOver.value = Number(el.dataset.index);
};
const onUp = () => {
  clearInterval(timer);
  window.removeEventListener('pointermove', onMove);
  if (dragFrom.value !== null && dragOver.value !== null) m.moveGoal(dragFrom.value, dragOver.value);
  dragFrom.value = null;
  dragOver.value = null;
};
const startDrag = (e, gi) => {
  e.preventDefault();
  settle();
  dragFrom.value = gi;
  dragOver.value = gi;
  lastY = e.clientY;
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp, { once: true });
  timer = setInterval(() => {
    if (pageScroll()) {
      if (lastY < headerBottom() + 50) window.scrollBy(0, -12);
      else if (lastY > window.innerHeight - 50) window.scrollBy(0, 12);
      return;
    }
    const r = railScroll.value.getBoundingClientRect();
    if (lastY < r.top + 50) railScroll.value.scrollBy(0, -12);
    else if (lastY > r.bottom - 50) railScroll.value.scrollBy(0, 12);
  }, 16);
};

onBeforeUnmount(() => { clearInterval(timer); clearTimeout(heldTimer); });
</script>

<style scoped>
@media (min-width: 701px) {
  .rail.expanded {
    position: relative;
    top: auto;
    max-height: none;
    overflow: clip;
  }
  .rail.expanded .rail-list {
    flex: none;
    overflow: visible;
    scrollbar-gutter: auto;
    padding-right: 12px;
  }
}
</style>
