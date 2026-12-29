<template>
  <div class="pl-editor" :class="{ plain, sideways }" :style="{ ...pos, '--kb': `${vv.kb}px`, '--vvh': `${vv.h}px`, '--dy': `${sheetDy}px` }" role="dialog"
       :aria-label="m.fill('planner.editor.label', { name: fam.label })" @keydown.tab="trapTab">
    <div class="ed-grab" aria-hidden="true" @pointerdown="startSheetDrag"></div>
    <div class="ed-head" @pointerdown="startSheetDrag">
      <span class="ed-title"><b>{{ fam.label }}</b>
        <span v-if="!plain" class="fam-state" :class="s.famState(fam).cls"><Icon v-if="s.famState(fam).icon" :name="s.famState(fam).icon" :size="13" :stroke="2.5" />{{ s.famState(fam).text }}<b v-if="s.famState(fam).num">{{ s.famState(fam).num }}</b></span>
        <span v-if="plain" class="ed-est">{{ tUI('inventory.editor.rows') }}</span>
        <span v-if="est" class="ed-est"><Icon :name="est.icon" :size="13" />{{ est.full }}</span>
      </span>
      <button class="ed-close" :aria-label="tUI('planner.editor.close')" @click="$emit('close')"><Icon name="x" :size="18" /></button>
    </div>
    <!-- what every box below takes: one or the other, for all of them -->
    <div v-if="!plain" class="ed-mode ui">
      <span class="ui-seg" role="group" :aria-label="tUI('planner.editor.mode')">
        <button type="button" data-col="set" :aria-pressed="col === 'set'" @click="setCol('set')"><Icon name="pencil" :size="14" />{{ tUI('planner.editor.total') }}</button>
        <button type="button" data-col="add" :aria-pressed="col === 'add'" @click="setCol('add')"><Icon name="plus" :size="14" :stroke="2.5" />{{ tUI('planner.editor.received') }}</button>
      </span>
      <span id="pl-ed-hint" class="ed-hint">{{ tUI(col === 'set' ? 'planner.editor.hint_set' : 'planner.editor.hint_add') }}</span>
    </div>
    <div class="ed-body" :class="{ stack: sideways || fam.items.length < 3, plain }">
      <div v-if="!plain" class="ed-sub left">{{ fam.tiered ? tUI('planner.editor.rows_tiered') : fam.exp ? tUI('planner.editor.rows_exp') : tUI('planner.editor.rows') }}</div>
      <div v-if="!plain" class="ed-sub right">{{ m.fill('planner.editor.users', { n: users.length }) }} <span class="muted">· {{ tUI('planner.rail.by_priority') }}</span></div>
      <div class="ed-rows">
        <div v-for="(it, i) in fam.items" :key="it.id" class="cell ed-row">
          <span class="art sm" :class="'r' + (it.rarity || 0)"><img :src="it.icon" alt="" /></span>
          <!-- one box a row: what it takes is the switch above the rows. The stock beside it is only read -->
          <div class="ed-qty" :class="{ set: plain }">
            <span v-if="!plain" class="ed-own"><span class="own-k">{{ tUI('planner.owned') }}</span><b class="own-n">{{ fmt(m.inventory[it.id] || 0) }}</b></span>
            <span class="box-slot"><template v-if="!plain"><span v-if="col === 'set'" class="set-k" aria-hidden="true">{{ tUI('planner.editor.total') }}</span><Icon v-else name="plus" :size="16" :stroke="2.5" class="add-mark" /><span class="box-size" aria-hidden="true">{{ fmt(m.inventory[it.id] || 0) }}</span></template>
              <input :key="col" :class="[col === 'set' ? 'ed-set' : 'ed-add', { invalid: !!previews[it.id]?.err, typed: !!drafts.byId[it.id], result: col === 'set' && isResult(it.id) }]" type="text" :readonly="mini" :inputmode="mini ? 'none' : 'numeric'" :enterkeyhint="i === fam.items.length - 1 ? 'done' : 'next'" autocomplete="off"
                     :placeholder="holderOf(it.id)" :aria-label="labelOf(it)" aria-describedby="pl-ed-hint" :data-id="it.id"
                     :value="boxText(it.id)" @input="onType(it.id, $event)" @focus="onBoxFocus" @mouseup="onBoxMouseUp"
                     @keydown.enter="onEnter(it.id, $event)" @blur="leaveBox(it.id)" @keydown.esc.stop="escBox(it.id)" /></span>
          </div>
          <div class="ed-name">
            <div class="ed-label"><b v-if="fam.tiered" class="tier-chip">{{ s.tierName(it, i) }}</b><b v-else-if="fam.exp" class="tier-chip">×{{ shortValue(it.value) }}</b> {{ it.label }}</div>
            <!-- with a number typed, these two reserved lines show what Save would do (nothing moves) -->
            <div class="ed-need" :class="{ live: previews[it.id] }">
              <template v-if="previews[it.id]"><b :class="previews[it.id].err ? 'bad' : 'live'">{{ previews[it.id].head }}</b><span v-if="previews[it.id].drop" class="drop"> ({{ previews[it.id].drop }})</span></template>
              <template v-else>
                <template v-if="plain"></template>
                <template v-else-if="fam.exp">{{ fmt(it.value) }} EXP</template>
                <template v-else-if="fam.unused">{{ tUI('planner.users.none') }}</template>
                <template v-else>{{ focusGoal ? tUI('planner.this_goal') : tUI('planner.need') }} {{ fmt(focusGoal ? focusGoal.materials[it.id] || 0 : m.totalNeeds[it.id] || 0) }} · <StateMark :st="s.cellState(it.id)" /></template>
              </template>
            </div>
            <div v-if="!plain" class="ed-flow" :class="{ live: previews[it.id] }" :title="previews[it.id]?.sub || s.flow(fam, it.id, i)">{{ (previews[it.id] ? previews[it.id].sub : (!fam.unused ? s.flow(fam, it.id, i) : '')) || ' ' }}</div>
          </div>
        </div>
        <div v-if="fam.exp && plain" class="exp-line">{{ tUI('planner.owned') }} {{ fmt(m.expValueOf(m.inventory, fam.key)) }} EXP</div>
        <div v-else-if="fam.exp" class="exp-line">{{ focusGoal ? tUI('planner.this_goal') : tUI('planner.need') }} {{ fmt(s.expNeed(fam)) }} · {{ tUI('planner.owned') }} {{ fmt(m.expValueOf(m.inventory, fam.key)) }} EXP
          <b :class="s.expShortOf(fam) ? 'bad' : 'ok'"><template v-if="s.expShortOf(fam)">-{{ fmt(s.expShortOf(fam)) }}</template><Icon v-else name="check" :size="14" :stroke="3" /></b></div>
      </div>
      <ul v-if="!plain" class="users">
        <li v-if="!users.length" class="none muted">{{ tUI('planner.users.none') }}</li>
        <li v-for="u in users" :key="u.key" :class="[u.ok ? 'ok' : 'bad', { me: u.key === ui.focusKey }]">
          <span class="prio">{{ u.gi + 1 }}</span>
          <img :src="u.icon" :data-name="u.name" class="face" :class="u.type" alt="" />
          <span class="uname">{{ u.name }}</span>
          <span class="uqty">{{ u.need }}</span>
          <span class="ustate"><Icon v-if="u.ok" name="check" :size="14" :stroke="3" /><template v-else>{{ tUI('planner.state.short') }} {{ u.shortText }}</template></span>
        </li>
      </ul>
    </div>
    <!-- nothing above changes the stock: Save does, for every card typed into so far -->
    <div class="ed-foot" tabindex="-1" @mousedown="mini && $event.target.closest('button') && $event.preventDefault()">
      <div v-if="plain" id="pl-ed-hint" class="ed-hint">{{ tUI('inventory.editor.hint') }}<template v-if="!coarse"> · {{ tUI('planner.editor.hint_keys') }}</template></div>
      <div v-else-if="!coarse" class="ed-hint">{{ tUI('planner.editor.hint_keys') }}</div>
      <div v-if="sideways || (mini && live)" class="ed-pad" @pointerdown.prevent>
        <button v-for="key in padKeys" :disabled="!live" :key="key"
                type="button" tabindex="-1" :aria-label="key === '⌫' ? tUI('planner.editor.erase') : key === '↵' ? tUI('planner.editor.advance') : key"
                @click="pressKey(key)">{{ key }}</button>
      </div>
      <StockSave><span v-if="elsewhere" class="ed-elsewhere">{{ m.fill('planner.save.elsewhere', { n: elsewhere }) }}</span></StockSave>
    </div>
  </div>
</template>

<script setup>
import { computed, h, inject, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { fmt, compactNum } from '@/composables/usePlannerModel';
import { useMaterialStates } from '@/composables/useMaterialStates';
import Icon from '@/components/common/Icon.vue';
import StockSave from '@/components/common/StockSave.vue';
import { attrValue } from '@/utils/attrValue';

// plain: the Inventory's editor — the stock and what Save does to it, nothing about the plan
const props = defineProps({ fam: { type: Object, required: true }, startId: { type: String, default: '' }, pos: { type: Object, default: () => ({}) }, plain: { type: Boolean, default: false } });
const emit = defineEmits(['close', 'focused']);

const m = inject('planner');
const { ui, focusGoal } = inject('plannerUi');
const drafts = m.drafts;
const { tUI } = useLocale();
const s = useMaterialStates(m, focusGoal);
const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const shortValue = (v) => (v >= 1000 ? `${v / 1000}k` : String(v));

// inline state: −N short / ⇈N made by crafting / ✓ enough / — not needed
const StateMark = (p) => {
  const { cls, text, icon } = p.st;
  if (cls === 'muted') return h('b', { class: 'muted' }, '—');
  const name = icon || (cls === 'ok' ? 'check' : null);
  return h('b', { class: ['mark', cls] }, [name ? h(Icon, { name, size: 13, stroke: name === 'check' ? 3 : 2.5 }) : null, text]);
};
StateMark.props = ['st'];

const users = computed(() => m.usersOf(props.fam));

// the family's farming estimate (whole plan, or the focused goal's own), as on its card
const est = computed(() => (props.plain ? null : s.estimateOf(props.fam)));

// ── the boxes: what is typed goes to the shared drafts (useStockDrafts) and nowhere else until Save.
//    One box a row, and one switch for all of them (`col`): `set` = the total, the count itself typed
//    over (draft `=339`), `add` = what was received (draft `20`). A number keeps the meaning it was typed
//    with: after a switch, the total shows what a received amount comes to, and a box for received
//    amounts names the total typed before ──
const col = computed(() => (props.plain || ui.editCol === 'set' ? 'set' : 'add'));
const live = ref(null); // the box being typed in: { id, text, shown + before (its text and draft when entered) }
const isTotal = (text) => String(text ?? '').trim().startsWith('=');
const isResult = (id) => { const d = drafts.byId[id]; return !!d && !d.err && d.to !== d.from; };
const boxText = (id) => {
  if (live.value?.id === id) return live.value.text;
  const d = drafts.byId[id];
  if (col.value === 'add') return d && !isTotal(d.text) ? d.text.replace(/^\+=/, '=') : '';
  if (d?.err) return isTotal(d.text) ? d.text.trim().slice(1) : fmt(d.from);
  return fmt(d ? d.to : m.inventory[id] || 0);
};
const holderOf = (id) => {
  if (col.value === 'set') return fmt(m.inventory[id] || 0); // emptied: the count stays
  const d = drafts.byId[id];
  return isTotal(d?.text) ? `${tUI('planner.editor.total')} ${d.err ? d.text.trim().slice(1) : fmt(d.to)}` : tUI('planner.editor.received');
};
const labelOf = (it) => (props.plain ? m.fill('inventory.editor.set_label', { name: it.label })
  : col.value === 'set' ? m.fill('planner.editor.total_label', { name: it.label })
    : m.fill('planner.editor.add_label', { name: it.label, n: fmt(m.inventory[it.id] || 0) }));
const elsewhere = computed(() => {
  const here = new Set(props.fam.items.map((it) => it.id));
  return drafts.changes.filter((d) => !here.has(d.id)).length;
});

// the shortages once everything typed is saved: one plan run for all the rows
const afterSave = computed(() => m.shortAfter(drafts.stockAfterSave, focusGoal.value?.key || null));
// what saving would change, in the same unit as the card header (whole plan, or the focused goal)
const effectLine = (id) => {
  const fam = props.fam;
  if (fam.unused) return tUI('planner.preview.unused');
  const after = afterSave.value;
  const scope = focusGoal.value ? tUI('planner.this_goal') + ' ' : '';
  const ok = tUI('planner.preview.enough');
  if (fam.exp) {
    const a = s.expShortOf(fam);
    const b = after.expShort[fam.key] || 0;
    return `${scope}EXP ${a ? '-' + compactNum(a) : ok} → ${b ? '-' + compactNum(b) : ok}`;
  }
  if (fam.tiered) {
    const a = s.eqShort(fam);
    const b = fam.items.reduce((sum, it, i) => sum + (after.shortages[it.id] || 0) * m.ratio ** i, 0);
    return `${scope}${m.fill('planner.state.eq', { tier: s.tierName(fam.items[0], 0) })} ${a ? '-' + fmt(a) : ok} → ${b ? '-' + fmt(b) : ok}`;
  }
  const a = s.shortages()[id] || 0;
  const b = after.shortages[id] || 0;
  return a || b ? `${scope}${tUI('planner.state.short')} ${fmt(a)} → ${b ? fmt(b) : ok}` : `${scope}${tUI('planner.preview.still_enough')}`;
};
const previewOf = (id) => {
  const d = drafts.byId[id];
  if (!d) return null;
  if (d.err) return { err: true, head: tUI(d.err), sub: tUI('planner.preview.not_saved') };
  if (d.to === d.from) return props.plain ? null : { head: m.fill('planner.preview.same', { n: fmt(d.from) }), sub: tUI('planner.preview.no_change') };
  return { head: `${fmt(d.from)} → ${fmt(d.to)}`, drop: d.to < d.from ? fmt(d.to - d.from) : '', sub: props.plain ? '' : effectLine(id) };
};
const previews = computed(() => {
  const out = {};
  props.fam.items.forEach((it) => { const p = previewOf(it.id); if (p) out[it.id] = p; });
  return out;
});

const box = (sel) => document.querySelector(`.pl-editor ${sel}`);
const boxSel = (id) => `input[data-id="${attrValue(id)}"]`;
const draftOf = (text) => {
  const raw = text.trim();
  if (col.value === 'add') return isTotal(raw) ? `+${raw}` : text; // "=339" is no received amount: refused
  const n = raw.replace(/^=/, '');
  return n ? `=${n}` : '';
};
const onType = (id, e) => {
  if (live.value?.id !== id) enterBox(id);
  live.value.text = e.target.value;
  // emptied again: a number typed for this row before the switch is still meant
  const other = isTotal(live.value.before) === (col.value === 'add') ? live.value.before : '';
  drafts.put(id, draftOf(e.target.value) || other);
};
const enterBox = (id) => { const text = boxText(id); live.value = { id, text, shown: text, before: drafts.byId[id]?.text ?? '' }; };
const leaveBox = (id) => { if (live.value?.id === id) live.value = null; drafts.tidy(id); };
/** The switch: the same row again, now for the other kind of number. */
let lastId = props.startId;
const setCol = (to) => {
  const id = lastId || props.fam.items[0].id;
  live.value = null;
  // "-5" in a box for received amounts says to switch: it is not kept, or it would hold the row back
  if (to !== col.value && drafts.byId[id]?.err) drafts.put(id, '');
  ui.editCol = to;
  nextTick(() => focusRow(id));
};

// A click after focus would drop the select-all and put the caret mid-number ("340" + "62" → 34,620),
// so the mouseup that follows the focusing click keeps the selection
const isPhone = () => window.innerWidth <= 700;
// A pen or mouse can be the primary pointer on a touch phone.
// Keep the field focusable but read-only so only the pad edits it.
const touch = navigator.maxTouchPoints > 0;
const tablet = coarse || (touch && /Android|iPad|Macintosh/i.test(navigator.userAgent));
const width = ref(window.innerWidth);
const height = ref(window.innerHeight);
const sideways = computed(() => tablet && width.value > 700 && width.value > height.value);
const mini = computed(() => sideways.value || (width.value <= 700 && (coarse || touch)));
const padKeys = computed(() => sideways.value
  ? ['7','8','9','4','5','6','1','2','3','⌫','0','↵']
  : ['1','2','3','4','5','⌫','6','7','8','9','0','↵']);
const resizePad = () => {
  width.value = window.innerWidth;
  height.value = window.innerHeight;
  if (mini.value && live.value) nextTick(revealRow);
};
onMounted(() => window.addEventListener('resize', resizePad));
onBeforeUnmount(() => window.removeEventListener('resize', resizePad));

function revealRow() {
  const input = box('input:focus');
  if (!input) return;
  const sheet = input.closest('.pl-editor');
  if (sideways.value) {
    const list = input.closest('.ed-body');
    const bounds = list.getBoundingClientRect();
    const row = input.closest('.ed-row').getBoundingClientRect();
    if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
    else if (row.top < bounds.top) list.scrollTop += row.top - bounds.top;
    return;
  }
  const top = sheet.getBoundingClientRect().top + 6;
  const bottom = sheet.querySelector('.ed-foot').getBoundingClientRect().top - 6;
  const row = input.closest('.ed-row').getBoundingClientRect();
  const rect = row.height <= bottom - top ? row : input.getBoundingClientRect();
  if (rect.bottom > bottom) sheet.scrollTop += rect.bottom - bottom;
  else if (rect.top < top) sheet.scrollTop += rect.top - top;
}

function pressKey(key) {
  if (!live.value) return;
  const input = box(boxSel(live.value.id));
  if (key === '↵') return advance(input, live.value.id, false);
  const erase = key === '⌫';
  const start = erase && input.selectionStart === input.selectionEnd
    ? Math.max(0, input.selectionStart - 1) : input.selectionStart;
  input.setRangeText(erase ? '' : key, start, input.selectionEnd, 'end');
  onType(live.value.id, { target: input });
  nextTick(revealRow);
}

const onBoxFocus = (e) => {
  const el = e.target;
  enterBox(el.dataset.id);
  lastId = el.dataset.id;
  emit('focused', el.dataset.id);
  if (mini.value) nextTick(revealRow);
  else if (isPhone()) setTimeout(() => el.scrollIntoView({ block: 'nearest' }), 50);
  el.select();
  el._justFocused = true;
  if (!mini.value) setTimeout(() => el.setSelectionRange(0, el.value.length), 0);
};
const onBoxMouseUp = (e) => { if (e.target._justFocused) { e.preventDefault(); e.target._justFocused = false; } };
/**
 * Enter: on to the next box; in the last one the typing ends there. The cursor leaves the box and
 * nothing else happens: not Save, not another card. The focus rests on the foot, so Tab goes on to
 * Cancel and Save, and a phone puts its keyboard away. (⌘/Ctrl+Enter is Save, for the whole app.)
 */
const onEnter = (id, e) => {
  if (e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  advance(e.target, id, e.shiftKey);
};
const advance = (input, id, backwards) => {
  if (previews.value[id]?.err) return; // stay: the reason is on the same row
  const all = [...document.querySelectorAll('.pl-editor input')];
  const i = all.indexOf(input);
  if (backwards) all[i - 1]?.focus();
  else (all[i + 1] || box('.ed-foot'))?.focus({ preventScroll: i === all.length - 1 });
};
/** Esc: the box goes back to what it held when it was entered; with nothing typed since, close. */
const escBox = (id) => {
  const l = live.value;
  if (!l || l.text === l.shown) { emit('close'); return; }
  drafts.put(id, l.before);
  live.value = null;
  enterBox(id);
  nextTick(() => box(boxSel(id))?.select());
};
// Tab goes through the boxes 1→2→3→4, Cancel, Save, then the close button and the switch, and stays
// in the editor
const trapTab = (e) => {
  const f = [...document.querySelectorAll('.pl-editor input, .pl-editor .ed-close, .pl-editor .ed-mode button, .pl-editor .stock-save button:not(:disabled)')];
  const i = f.indexOf(document.activeElement);
  if (i < 0) { // on the foot, the typing ended there: on to Cancel (nothing typed: round again), or back
    e.preventDefault();
    (e.shiftKey ? f.filter((el) => el.matches('input')).at(-1) : box('.stock-save button:not(:disabled)') || f[0]).focus();
  } else if (e.shiftKey && i === 0) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
};

// ── phone: bottom sheet, lifted above the keyboard, swipe down to close ──
const vv = reactive({ kb: 0, h: typeof window !== 'undefined' ? window.innerHeight : 800 });
const onVV = () => { const v = window.visualViewport; if (!v) return; vv.kb = Math.max(0, Math.round(window.innerHeight - v.height - v.offsetTop)); vv.h = Math.round(v.height); };
onMounted(() => { onVV(); window.visualViewport?.addEventListener('resize', onVV); window.visualViewport?.addEventListener('scroll', onVV); });
onBeforeUnmount(() => { window.visualViewport?.removeEventListener('resize', onVV); window.visualViewport?.removeEventListener('scroll', onVV); });
const sheetDy = ref(0);
const startSheetDrag = (e) => {
  if (!isPhone() || e.target.closest('button')) return;
  const y0 = e.clientY;
  const move = (ev) => { sheetDy.value = Math.max(0, ev.clientY - y0); };
  const up = () => { window.removeEventListener('pointermove', move); if (sheetDy.value > 90) emit('close'); else sheetDy.value = 0; };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up, { once: true });
};

// a number that can't be saved is shown where it was typed: the switch goes with it
const focusRow = (id) => {
  const d = drafts.byId[id];
  if (!props.plain && d?.err) ui.editCol = isTotal(d.text) ? 'set' : 'add';
  nextTick(() => box(boxSel(id))?.focus({ preventScroll: true }));
};
defineExpose({ focusRow });
</script>

<style scoped>
.ed-pad {
  flex: 0 0 100%;
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 4px;
}
.ed-pad button {
  background: var(--ui-panel);
  color: var(--ui-text);
  border: 1px solid var(--ui-line-2);
  border-radius: 8px;
  min-height: 44px;
  font-size: 19px;
  touch-action: manipulation;
  user-select: none;
}
.ed-pad button:last-child, .ed-pad button:active {
  background: var(--ui-accent-fill);
  color: var(--ui-bg);
}
.pl-editor:has(.ed-pad) > * { flex-shrink: 0; }
.ed-foot:has(.ed-pad) .ed-hint { display: none; }
.pl .pl-editor.sideways {
  position: fixed;
  z-index: 620;
  left: 50% !important;
  top: 50% !important;
  transform: translate(-50%, -50%);
  width: min(1000px, 97vw) !important;
  max-height: 94dvh;
  height: min(620px, 94dvh);
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(204px, 24vw, 260px);
  grid-template-rows: auto auto minmax(0, 1fr);
  column-gap: 14px;
}
.sideways .ed-head { grid-column: 1 / -1; }
.sideways .ed-mode { grid-area: 2 / 1; flex-wrap: wrap; }
.pl .sideways .ed-body {
  grid-area: 3 / 1;
  min-height: 0;
  margin: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  align-content: start;
}
.pl .sideways .ed-foot {
  grid-area: 2 / 2 / 4;
  flex-direction: column;
  justify-content: flex-start;
  align-items: stretch;
  overflow-y: auto;
  border-top: none;
  padding: 0;
  margin: 0;
}
.sideways .ed-pad { flex: none; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: auto; }
.sideways .ed-pad button { min-height: clamp(44px, 8dvh, 68px); font-size: 22px; }
.sideways .ed-pad button:disabled { opacity: .45; }
.sideways .stock-save { flex-wrap: wrap; margin-bottom: auto; }
.sideways .stock-save :deep(button) { flex: 1; min-height: 44px; }
.sideways .stock-save :deep(.ss-note), .sideways .ed-elsewhere { flex-basis: 100%; }
</style>
