<template>
  <aside class="rail" :class="{ sheet: ui.sheet }">
    <div class="rail-head">
      <b>{{ m.fill('planner.rail.title', { n: m.goals.length }) }}</b><span class="muted"> · {{ tUI('planner.rail.by_priority') }}</span>
      <label class="check small"><input v-model="ui.compact" type="checkbox" /> {{ tUI('planner.rail.compact') }}</label>
      <button class="close" :aria-label="tUI('planner.rail.close')" @click="ui.sheet = false"><Icon name="x" :size="18" /></button>
    </div>
    <div class="rail-hint">
      <template v-if="sel">{{ tUI('planner.rail.hint_selected') }}</template>
      <template v-else>{{ tUI('planner.rail.hint') }} · <Icon name="grip" :size="13" /> {{ tUI('planner.rail.hint_drag') }}</template>
    </div>
    <div ref="railScroll" class="rail-list" :class="{ compact: ui.compact }" @scroll="anchorStrip">
      <div ref="listbox" class="rail-options" tabindex="0" role="listbox" :aria-label="tUI('planner.rail.list_label')"
           :aria-activedescendant="sel ? 'goal-' + sel.key : null" @keydown="onRailKey">
        <div v-for="(g, gi) in m.goals" :id="'goal-' + g.key" :key="g.key" class="goal" :data-index="gi" role="option" :aria-selected="ui.focusKey === g.key"
             :class="{ ready: state(g)?.ready, missing: !g.exists, focused: ui.focusKey === g.key, dragging: dragFrom === gi, over: dragOver === gi && dragFrom !== null && dragFrom !== gi }"
             @click="pick(g.key)">
          <span class="handle" aria-hidden="true" @pointerdown.stop="startDrag($event, gi)" @click.stop><Icon name="grip" :size="16" /></span>
          <span class="prio">{{ gi + 1 }}</span>
          <img v-if="g.icon" :src="g.icon" class="face" :class="g.type" :alt="g.type === 'weapon' ? tUI('planner.weapon') : tUI('planner.character')" />
          <span v-else class="face" :class="g.type"></span>
          <div class="ginfo">
            <!-- line 1: name + how many kinds are short (right-aligned: the counts form one column) -->
            <div class="gtop">
              <span class="gname" :title="g.name">{{ g.name }}</span>
              <span v-if="!ui.compact && state(g) && !state(g).ready" class="part bad gshort"><Icon name="alert" :size="13" />{{ tUI('planner.rail.short') }} <b>{{ state(g).shortCount }}</b>{{ tUI('planner.rail.kinds') }}</span>
            </div>
            <!-- line 2: ready, or what it takes (one line) -->
            <div v-if="!ui.compact" class="gstate">
              <span v-if="!g.exists" class="part muted">{{ tUI('planner.rail.missing') }}</span>
              <span v-else-if="state(g)?.ready" class="part ok"><Icon name="checkCircle" :size="13" />{{ tUI('planner.rail.ready') }}</span>
              <template v-else-if="state(g)"><span v-for="p in state(g).eta" :key="p.icon" class="part eta" :title="p.title"><Icon :name="p.icon" :size="13" />{{ p.text }}</span></template>
            </div>
          </div>
          <!-- pointer shortcut; keyboard and screen readers use ✓ in the strip (an option holds no controls) -->
          <button v-if="state(g)?.ready" class="complete" tabindex="-1" aria-hidden="true" @click.stop="openDone(g.key)"><Icon name="check" :size="13" :stroke="3" />{{ tUI('planner.done.short') }}</button>
        </div>
      </div>
      <div class="add-goal">
        <router-link to="/character"><Icon name="plus" :size="15" /> {{ tUI('planner.add_character') }}</router-link>
        <router-link to="/weapon"><Icon name="plus" :size="15" /> {{ tUI('planner.add_weapon') }}</router-link>
      </div>
      <!-- completed / hidden goals: out of the plan, out of the priority order -->
      <div v-if="m.hiddenGoals.length" class="hidden-block">
        <button class="hidden-toggle" :aria-expanded="showHidden" @click="showHidden = !showHidden">
          <Icon name="eyeOff" :size="15" /> {{ m.fill('planner.rail.hidden', { n: m.hiddenGoals.length }) }}
          <Icon :name="showHidden ? 'chevronUp' : 'chevronDown'" :size="14" class="caret" />
        </button>
        <ul v-if="showHidden" class="hidden-list">
          <li v-for="g in m.hiddenGoals" :key="g.key">
            <img v-if="g.icon" :src="g.icon" class="face" :class="g.type" alt="" />
            <span class="gname" :title="g.name">{{ g.name }}</span>
            <button class="mini-btn" :title="tUI('planner.rail.reveal')" :aria-label="tUI('planner.rail.reveal') + ': ' + g.name" @click="reveal(g.key)"><Icon name="eye" :size="15" /></button>
            <button class="mini-btn danger" :title="tUI('planner.rail.delete')" :aria-label="tUI('planner.rail.delete') + ': ' + g.name" @click="remove(g.key)"><Icon name="trash" :size="15" /></button>
          </li>
        </ul>
      </div>
    </div>
    <!-- phone: thumb zone, not the top corner -->
    <button v-if="sel && sel.exists" class="sheet-go" @click="ui.sheet = false">{{ m.fill('planner.rail.see_materials', { name: sel.name }) }} <Icon name="chevronRight" :size="16" /></button>
    <!-- appears beside the clicked row and stays there while the goal moves: ▲ pressed again is the
         same button on the same goal, and the row stays within one row of it -->
    <div v-if="sel" class="strip" :style="{ top: stripTop + 'px' }" @click.stop>
      <span class="strip-rank" :title="sel.name">{{ selIndex + 1 }}</span>
      <button :title="tUI('planner.rail.to_top')" :aria-label="tUI('planner.rail.to_top')" :disabled="selIndex === 0" @click="moveSel(-selIndex, true)"><Icon name="top" /></button>
      <button :title="tUI('planner.rail.up') + ' (Alt+↑)'" :aria-label="tUI('planner.rail.up')" :disabled="selIndex === 0" @click="moveSel(-1)"><Icon name="up" /></button>
      <button :title="tUI('planner.rail.down') + ' (Alt+↓)'" :aria-label="tUI('planner.rail.down')" :disabled="selIndex === m.goals.length - 1" @click="moveSel(1)"><Icon name="down" /></button>
      <span class="strip-sep" aria-hidden="true"></span>
      <button class="ok-btn" :class="{ ready: state(sel)?.ready }" :disabled="!sel.exists" :title="tUI('planner.done.button_title')" :aria-label="tUI('planner.done.short')" @click="openDone(sel.key)"><Icon name="check" :stroke="2.5" /></button>
      <button :title="tUI('planner.rail.edit') + ' (Enter)'" :aria-label="tUI('planner.rail.edit')" :disabled="!sel.exists" @click="openEdit(sel.key)"><Icon name="pencil" /></button>
      <button :title="tUI('planner.rail.hide')" :aria-label="tUI('planner.rail.hide')" @click="hideSel"><Icon name="eyeOff" /></button>
      <button class="danger" :title="tUI('planner.rail.delete') + ' (Delete)'" :aria-label="tUI('planner.rail.delete')" @click="removeSel"><Icon name="trash" /></button>
    </div>

    <!-- Complete = a choice of two outcomes, not "are you sure": deduct, or only mark done -->
    <div v-if="done" class="dm-scrim" @click="closeDone"></div>
    <div v-if="done" class="done-menu" role="dialog" :aria-label="m.fill('planner.done.title', { name: done.goal.name })" :style="{ top: donePos.top + 'px', left: donePos.left + 'px' }"
         @keydown.esc.stop="closeDone" @keydown.tab="trapDone">
      <div class="dm-head"><img :src="done.goal.icon" class="face" :class="done.goal.type" alt="" /><b>{{ m.fill('planner.done.title', { name: done.goal.name }) }}</b></div>
      <button v-if="done.validation.canComplete" class="dm-opt primary" @click="doDone(true)">
        <b>{{ tUI('planner.done.deduct') }}</b>
        <span class="dm-sub">{{ deductSummary }}</span>
        <span v-if="!done.priorityReady" class="dm-sub warn"><Icon name="alert" :size="13" /> {{ tUI('planner.done.uses_higher') }}</span>
      </button>
      <div v-else class="dm-opt off">
        <b><Icon name="lock" :size="14" /> {{ tUI('planner.done.cannot_deduct') }}</b>
        <span class="dm-sub">{{ tUI('planner.rail.short') }} <b class="bad">{{ done.validation.shortages.length }}</b>{{ tUI('planner.rail.kinds') }}: {{ shortNames }}</span>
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
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { fmt, compactNum } from '@/composables/usePlannerModel';
import Icon from '@/components/common/Icon.vue';

const m = inject('planner');
const { ui, say, openEdit } = inject('plannerUi');
const { tUI } = useLocale();

const state = (g) => (g ? m.perGoal[g.key] || null : null);
const sel = computed(() => m.goals.find((g) => g.key === ui.focusKey) || null);
const selIndex = computed(() => m.goals.findIndex((g) => g.key === ui.focusKey));
const showHidden = ref(false);
const listbox = ref(null);
const railScroll = ref(null);
const focusList = () => listbox.value?.focus();

const pick = (key) => { ui.focusKey = ui.focusKey === key ? null : key; if (window.innerWidth > 700) window.scrollTo(0, 0); anchorStrip(); };

// ── the strip beside the selected row ──
const stripTop = ref(0);
let holdStrip = false; // the list scrolls to follow a moved row: the strip must not jump under the cursor
const anchorStrip = () => nextTick(() => {
  if (holdStrip) return;
  const row = document.getElementById(`goal-${ui.focusKey}`);
  const rail = row?.closest('.rail');
  if (!row || !rail) return;
  const list = railScroll.value.getBoundingClientRect();
  const a = rail.getBoundingClientRect();
  const r = row.getBoundingClientRect();
  const h = rail.querySelector('.strip')?.offsetHeight || 230;
  stripTop.value = Math.max(list.top - a.top, Math.min(list.bottom - a.top - h, r.top + r.height / 2 - h / 2 - a.top));
});
const keepInView = (reanchor) => nextTick(() => {
  document.getElementById(`goal-${ui.focusKey}`)?.scrollIntoView({ block: 'nearest' });
  if (reanchor) anchorStrip();
});
const moveSel = (d, reanchor = false) => {
  const i = selIndex.value;
  if (i < 0) return;
  const before = document.getElementById(`goal-${ui.focusKey}`)?.getBoundingClientRect().top;
  m.moveGoal(i, Math.max(0, Math.min(m.goals.length - 1, i + d)));
  if (reanchor) { keepInView(true); return; }
  // scroll the list by as much as the row moved, so row and strip stay side by side
  holdStrip = true;
  nextTick(() => {
    const after = document.getElementById(`goal-${ui.focusKey}`)?.getBoundingClientRect().top;
    if (before != null && after != null && railScroll.value) railScroll.value.scrollTop += after - before;
    setTimeout(() => { holdStrip = false; }, 150);
  });
};
const nextKeyAfter = (i) => (m.goals[i + 1] || m.goals[i - 1])?.key ?? null;
const removeSel = () => { const i = selIndex.value; if (i < 0) return; const next = nextKeyAfter(i); m.removeGoal(sel.value.key); ui.focusKey = next; anchorStrip(); };
const hideSel = () => { const i = selIndex.value; if (i < 0) return; const next = nextKeyAfter(i); m.setHidden(sel.value.key, true); ui.focusKey = next; anchorStrip(); };
const reveal = (key) => m.setHidden(key, false);
const remove = (key) => m.removeGoal(key);

const onRailKey = (e) => {
  const i = selIndex.value;
  const n = m.goals.length;
  if (!n) return;
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    const d = e.key === 'ArrowUp' ? -1 : 1;
    if (e.altKey) { moveSel(d); return; }
    ui.focusKey = m.goals[i < 0 ? 0 : Math.max(0, Math.min(n - 1, i + d))].key;
    keepInView(true);
  } else if (e.key === 'Enter' && i >= 0) { e.preventDefault(); if (sel.value.exists) openEdit(sel.value.key); }
  else if (e.key === 'Delete' && i >= 0) { e.preventDefault(); removeSel(); }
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
  if (ui.focusKey !== key) { ui.focusKey = key; anchorStrip(); }
  doneKey.value = key;
  nextTick(() => nextTick(() => {
    // beside the ✓ that was pressed: the title level with it, the options right under it
    const st = document.querySelector('.pl .strip')?.getBoundingClientRect();
    const ok = document.querySelector('.pl .strip .ok-btn')?.getBoundingClientRect();
    const menu = document.querySelector('.pl .done-menu');
    if (st && ok && menu && window.innerWidth > 700) {
      donePos.value = { left: st.right + 10, top: Math.max(60, Math.min(ok.top - 14, window.innerHeight - menu.offsetHeight - 16)) };
    }
    menu?.querySelector('button')?.focus();
  }));
};
const closeDone = () => { doneKey.value = null; nextTick(() => document.querySelector('.pl .strip .ok-btn')?.focus()); };
const doDone = (deduct) => {
  const key = doneKey.value;
  if (!key) return;
  doneKey.value = null;
  const i = m.goals.findIndex((g) => g.key === key);
  const next = nextKeyAfter(i);
  const result = m.completeGoal(key, deduct);
  if (!result) { say(tUI('planner.done.failed')); return; }
  ui.focusKey = next;
  anchorStrip();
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
  dragFrom.value = gi;
  dragOver.value = gi;
  lastY = e.clientY;
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp, { once: true });
  timer = setInterval(() => {
    const r = railScroll.value.getBoundingClientRect();
    if (lastY < r.top + 50) railScroll.value.scrollBy(0, -12);
    else if (lastY > r.bottom - 50) railScroll.value.scrollBy(0, 12);
  }, 16);
};

watch(() => ui.compact, () => anchorStrip());
watch(() => ui.focusKey, () => anchorStrip());
onMounted(() => window.addEventListener('resize', anchorStrip));
onBeforeUnmount(() => { window.removeEventListener('resize', anchorStrip); clearInterval(timer); });
</script>
