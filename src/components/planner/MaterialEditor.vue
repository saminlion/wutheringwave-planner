<template>
  <div class="pl-editor" :class="{ plain }" :style="{ ...pos, '--kb': `${vv.kb}px`, '--vvh': `${vv.h}px`, '--dy': `${sheetDy}px` }" role="dialog"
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
    <div class="ed-body" :class="{ stack: fam.items.length < 3, plain }">
      <div v-if="!plain" class="ed-sub left">{{ fam.tiered ? tUI('planner.editor.rows_tiered') : fam.exp ? tUI('planner.editor.rows_exp') : tUI('planner.editor.rows') }}</div>
      <div v-if="!plain" class="ed-sub right">{{ m.fill('planner.editor.users', { n: users.length }) }} <span class="muted">· {{ tUI('planner.rail.by_priority') }}</span></div>
      <div class="ed-rows">
        <div v-for="(it, i) in fam.items" :key="it.id" class="cell ed-row" :class="{ drafted: drafts.byId[it.id] }">
          <span class="art sm" :class="'r' + (it.rarity || 0)"><img :src="it.icon" alt="" /></span>
          <!-- the Inventory: one box, the owned count itself, typed over -->
          <div v-if="plain" class="ed-qty set">
            <input class="ed-add ed-set" :class="{ invalid: !!previews[it.id]?.err }" type="text" inputmode="numeric" enterkeyhint="next" autocomplete="off"
                   :aria-label="m.fill('inventory.editor.set_label', { name: it.label })" aria-describedby="pl-ed-hint" :data-id="it.id"
                   :value="boxText(it.id)" @input="onType(it.id, $event)" @focus="onBoxFocus" @mouseup="onBoxMouseUp"
                   @keydown.enter="onEnter(it.id, $event)" @blur="leaveBox(it.id)" @keydown.esc.stop="escBox(it.id)" />
          </div>
          <div v-else class="ed-qty">
            <!-- the stock itself: pressing it puts "= the total" in the box beside it, to type over -->
            <button class="ed-own" tabindex="-1" :data-own="it.id"
                    :aria-label="m.fill('planner.editor.own_label', { name: it.label, n: fmt(m.inventory[it.id] || 0) })" :title="tUI('planner.editor.own_title')" @mousedown.prevent @click="startTotal(it.id)">
              <span class="own-txt"><span class="own-k">{{ tUI('planner.owned') }}</span><span class="own-n">{{ fmt(m.inventory[it.id] || 0) }}</span></span><span class="pen"><Icon name="pencil" :size="14" /></span>
            </button>
            <!-- the default: what was just received, added to the stock -->
            <span class="add-slot"><Icon v-if="!isTotal(it.id)" name="plus" :size="16" :stroke="2.5" class="add-mark" />
              <input class="ed-add" :class="{ invalid: !!previews[it.id]?.err, total: isTotal(it.id) }" type="text" inputmode="numeric" enterkeyhint="next" autocomplete="off"
                     :placeholder="tUI('planner.editor.received')" :aria-label="m.fill('planner.editor.add_label', { name: it.label, n: fmt(m.inventory[it.id] || 0) })" aria-describedby="pl-ed-hint" :data-id="it.id"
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
    <div class="ed-foot">
      <div v-if="plain" id="pl-ed-hint" class="ed-hint">{{ tUI('inventory.editor.hint') }}</div>
      <div v-else-if="coarse" id="pl-ed-hint" class="ed-hint">{{ tUI('planner.editor.hint_touch_1') }} <Icon name="pencil" :size="12" /></div>
      <div v-else id="pl-ed-hint" class="ed-hint"><b>20</b> {{ tUI('planner.editor.hint_add') }} · <b>=339</b> {{ tUI('planner.editor.hint_set') }} (<Icon name="pencil" :size="12" />) · {{ tUI('planner.editor.hint_keys') }}</div>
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
const emit = defineEmits(['close', 'step', 'focused']);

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
//    Planner: `20` = received, `=339` = the new total. Inventory (plain): the owned count, typed over ──
const live = ref(null); // the box being typed in: { id, text, shown + before (its text and draft when entered), total }
const boxText = (id) => {
  if (live.value?.id === id) return live.value.text;
  const d = drafts.byId[id];
  if (!props.plain) return d?.text ?? '';
  if (!d) return fmt(m.inventory[id] || 0);
  return d.err ? d.text.replace(/^=/, '') : fmt(d.to);
};
const isTotal = (id) => boxText(id).trim().startsWith('=');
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
  if (props.plain) return d.to === d.from ? null : { head: `${fmt(d.from)} → ${fmt(d.to)}`, drop: d.to < d.from ? fmt(d.to - d.from) : '' };
  if (d.how === 'add') return { head: m.fill('planner.preview.add', { n: fmt(d.to - d.from), to: fmt(d.to) }), sub: effectLine(id) };
  return d.to === d.from
    ? { head: m.fill('planner.preview.same', { n: fmt(d.from) }), sub: tUI('planner.preview.no_change') }
    : { head: m.fill('planner.preview.set', { n: fmt(d.to) }), drop: d.to < d.from ? fmt(d.to - d.from) : '', sub: effectLine(id) };
};
const previews = computed(() => {
  const out = {};
  props.fam.items.forEach((it) => { const p = previewOf(it.id); if (p) out[it.id] = p; });
  return out;
});

const box = (sel) => document.querySelector(`.pl-editor ${sel}`);
const draftOf = (id, text) => {
  if (!props.plain) return text;
  const n = text.trim().replace(/^=/, '');
  return n ? `=${n}` : '';
};
const onType = (id, e) => {
  const el = e.target;
  if (live.value?.id !== id) enterBox(id);
  let text = el.value;
  // started from the stock button: the "=" stays, or deleting the digits would turn a total into an amount
  if (live.value.total && !text.trim().startsWith('=')) { text = `=${text.trim()}`; el.value = text; el.setSelectionRange(text.length, text.length); }
  live.value.text = text;
  drafts.put(id, draftOf(id, text));
};
const enterBox = (id) => { const text = boxText(id); live.value = { id, text, shown: text, before: drafts.byId[id]?.text ?? '', total: false }; };
const leaveBox = (id) => { if (live.value?.id === id) live.value = null; drafts.tidy(id); };
/** Overwrite the total: "=339" in the box, its number selected. */
const startTotal = (id) => {
  const el = box(`input.ed-add[data-id="${attrValue(id)}"]`);
  if (!el) return;
  el.focus();
  if (!isTotal(id)) live.value.text = `=${fmt(m.inventory[id] || 0)}`;
  live.value.total = true;
  nextTick(() => { el._justFocused = false; setTimeout(() => el.setSelectionRange(1, el.value.length), 0); });
};

// A click after focus would drop the select-all and put the caret mid-number ("340" + "62" → 34,620),
// so the mouseup that follows the focusing click keeps the selection
const isPhone = () => window.innerWidth <= 700;
const onBoxFocus = (e) => {
  const el = e.target;
  enterBox(el.dataset.id);
  emit('focused', el.dataset.id);
  if (isPhone()) setTimeout(() => el.scrollIntoView({ block: 'nearest' }), 50);
  el.select();
  el._justFocused = true;
  setTimeout(() => el.setSelectionRange(0, el.value.length), 0);
};
const onBoxMouseUp = (e) => { if (e.target._justFocused) { e.preventDefault(); e.target._justFocused = false; } };
const addBoxes = () => [...document.querySelectorAll('.pl-editor input.ed-add')];
/** Enter: on to the next box (⌘/Ctrl+Enter is Save, handled for the whole app). */
const onEnter = (id, e) => {
  if (e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  if (previews.value[id]?.err) return; // stay: the reason is on the same row
  const all = addBoxes();
  const i = all.indexOf(e.target);
  const d = e.shiftKey ? -1 : 1;
  if (all[i + d]) all[i + d].focus();
  else emit('step', d);
};
/** Esc: the box goes back to what it held when it was entered; with nothing typed since, close. */
const escBox = (id) => {
  const l = live.value;
  if (!l || l.text === l.shown) { emit('close'); return; }
  drafts.put(id, l.before);
  live.value = null;
  enterBox(id);
  nextTick(() => box(`input[data-id="${attrValue(id)}"]`)?.select());
};
// Tab goes through the boxes 1→2→3→4, Cancel, Save and the close button, and stays in the editor
const trapTab = (e) => {
  const f = [...document.querySelectorAll('.pl-editor input, .pl-editor .ed-close, .pl-editor .stock-save button:not(:disabled)')];
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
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

const focusRow = (id) => box(`input[data-id="${attrValue(id)}"]`)?.focus({ preventScroll: true });
defineExpose({ focusRow });
</script>
