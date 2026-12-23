<template>
  <div class="pl-editor" :class="{ plain }" :style="{ ...pos, '--kb': `${vv.kb}px`, '--vvh': `${vv.h}px`, '--dy': `${sheetDy}px` }" role="dialog"
       :aria-label="m.fill('planner.editor.label', { name: fam.label })" @keydown.tab="trapTab">
    <div class="ed-grab" aria-hidden="true" @pointerdown="startSheetDrag"></div>
    <div class="ed-head" @pointerdown="startSheetDrag">
      <span class="ed-title"><b>{{ fam.label }}</b>
        <span v-if="!plain" class="fam-state" :class="s.famState(fam).cls"><Icon v-if="s.famState(fam).icon" :name="s.famState(fam).icon" :size="13" :stroke="2.5" />{{ s.famState(fam).text }}<b v-if="s.famState(fam).num">{{ s.famState(fam).num }}</b></span>
        <span v-if="plain" class="ed-est">{{ tUI('inventory.editor.rows') }}</span>
        <span v-if="!plain && estimateText" class="ed-est" :title="estimateTitle"><Icon :name="estimateIcon" :size="13" />{{ estimateText }}</span>
      </span>
      <button class="ed-close" :aria-label="tUI('planner.editor.close')" @click="$emit('close')"><Icon name="x" :size="18" /></button>
    </div>
    <div class="ed-body" :class="{ stack: fam.items.length < 3, plain }">
      <div v-if="!plain" class="ed-sub left">{{ fam.tiered ? tUI('planner.editor.rows_tiered') : fam.exp ? tUI('planner.editor.rows_exp') : tUI('planner.editor.rows') }}</div>
      <div v-if="!plain" class="ed-sub right">{{ m.fill('planner.editor.users', { n: users.length }) }} <span class="muted">· {{ tUI('planner.rail.by_priority') }}</span></div>
      <div class="ed-rows">
        <div v-for="(it, i) in fam.items" :key="it.id" class="cell ed-row" :class="{ bumped: bumped === it.id }">
          <span class="art sm" :class="'r' + (it.rarity || 0)"><img :src="it.icon" alt="" /></span>
          <!-- the Inventory: one box, the owned count itself (typed over, Enter saves) -->
          <div v-if="plain" class="ed-qty set">
            <input class="ed-add ed-set" :class="{ invalid: !!previews[it.id]?.err }" type="text" inputmode="numeric" enterkeyhint="next" autocomplete="off"
                   :aria-label="m.fill('inventory.editor.set_label', { name: it.label })" aria-describedby="pl-ed-hint" :data-id="it.id"
                   :value="drafts[it.id] ?? fmt(m.inventory[it.id] || 0)" @input="drafts[it.id] = $event.target.value" @focus="onBoxFocus" @mouseup="onBoxMouseUp"
                   @keydown.enter.prevent="commitNext(it.id, $event)" @blur="commitAdd(it.id)" @keydown.esc.stop="escBox(it.id, $event)" />
          </div>
          <div v-else class="ed-qty">
            <!-- the stock itself: a separate action that overwrites it. The button keeps its place (and
                 the column its width) while the total box sits on top of it, so nothing in the row moves -->
            <span class="own-slot">
              <input v-if="totalEdit && totalEdit.id === it.id" v-model="totalEdit.text" class="ed-total" :class="{ invalid: !!previews[it.id]?.err }" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off"
                     :aria-label="m.fill('planner.editor.total_label', { name: it.label })" :data-total="it.id"
                     @focus="onBoxFocus" @mouseup="onBoxMouseUp" @keydown.enter.prevent="commitTotal(it.id, true)" @keydown.esc.stop.prevent="cancelTotal(it.id)" @blur="commitTotal(it.id, false)" />
              <button class="ed-own" :class="{ hidden: totalEdit && totalEdit.id === it.id }" tabindex="-1" :data-own="it.id"
                      :aria-label="m.fill('planner.editor.own_label', { name: it.label, n: fmt(m.inventory[it.id] || 0) })" :title="tUI('planner.editor.own_title')" @click="startTotal(it.id)">
                <span class="own-txt"><span class="own-k">{{ tUI('planner.owned') }}</span><span class="own-n">{{ fmt(m.inventory[it.id] || 0) }}</span></span><span class="pen"><Icon name="pencil" :size="14" /></span>
              </button>
            </span>
            <!-- the default: what was just received, added to the stock -->
            <span class="add-slot"><Icon name="plus" :size="16" :stroke="2.5" class="add-mark" />
              <input class="ed-add" :class="{ invalid: !!previews[it.id]?.err && !(totalEdit && totalEdit.id === it.id) }" type="text" inputmode="numeric" enterkeyhint="next" autocomplete="off"
                     :placeholder="tUI('planner.editor.received')" :aria-label="m.fill('planner.editor.add_label', { name: it.label, n: fmt(m.inventory[it.id] || 0) })" aria-describedby="pl-ed-hint" :data-id="it.id"
                     :value="drafts[it.id] ?? ''" @input="drafts[it.id] = $event.target.value" @focus="onBoxFocus" @mouseup="onBoxMouseUp"
                     @keydown.enter.prevent="commitNext(it.id, $event)" @blur="commitAdd(it.id)" @keydown.esc.stop="escBox(it.id, $event)" /></span>
          </div>
          <div class="ed-name">
            <div class="ed-label"><b v-if="fam.tiered" class="tier-chip">{{ s.tierName(it, i) }}</b><b v-else-if="fam.exp" class="tier-chip">×{{ shortValue(it.value) }}</b> {{ it.label }}</div>
            <!-- while typing, these two reserved lines show what Enter would do (nothing moves) -->
            <div class="ed-need" :class="{ live: previews[it.id] }">
              <template v-if="previews[it.id]"><b :class="previews[it.id].err ? 'bad' : 'live'">{{ previews[it.id].head }}</b><span v-if="previews[it.id].drop" class="drop"> ({{ previews[it.id].drop }})</span></template>
              <template v-else>
                <template v-if="plain"></template>
                <template v-else-if="fam.exp">{{ fmt(it.value) }} EXP</template>
                <template v-else-if="fam.unused">{{ tUI('planner.users.none') }}</template>
                <template v-else>{{ focusGoal ? tUI('planner.this_goal') : tUI('planner.need') }} {{ fmt(focusGoal ? focusGoal.materials[it.id] || 0 : m.totalNeeds[it.id] || 0) }} · <StateMark :st="s.cellState(it.id)" /></template>
                <button v-if="recent && recent.id === it.id" class="cell-undo" tabindex="-1" :title="m.fill('planner.editor.undo_title', { key: undoKey })" @click="doUndo"><Icon name="undo" :size="13" /> {{ fmt(recent.prev) }}</button>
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
          <img :src="u.icon" class="face" :class="u.type" alt="" />
          <span class="uname">{{ u.name }}</span>
          <span class="uqty">{{ u.need }}</span>
          <span class="ustate"><Icon v-if="u.ok" name="check" :size="14" :stroke="3" /><template v-else>{{ tUI('planner.state.short') }} {{ u.shortText }}</template></span>
        </li>
      </ul>
    </div>
    <div v-if="plain" id="pl-ed-hint" class="ed-hint">{{ tUI('inventory.editor.hint') }}</div>
    <div v-else-if="coarse" id="pl-ed-hint" class="ed-hint">{{ tUI('planner.editor.hint_touch_1') }} <Icon name="pencil" :size="12" /> {{ tUI('planner.editor.hint_touch_2') }}</div>
    <div v-else id="pl-ed-hint" class="ed-hint"><b>20</b> {{ tUI('planner.editor.hint_add') }} · <b>=339</b> {{ tUI('planner.editor.hint_set') }} (<Icon name="pencil" :size="12" /> {{ tUI('planner.editor.hint_click') }}) · {{ tUI('planner.editor.hint_keys') }}</div>
  </div>
</template>

<script setup>
import { computed, h, inject, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { fmt, compactNum } from '@/composables/usePlannerModel';
import { useMaterialStates } from '@/composables/useMaterialStates';
import { parseAdd, parseTotal } from '@/services/inventoryInput';
import { noteText } from '@/services/plannerEstimates';
import Icon from '@/components/common/Icon.vue';
import { attrValue } from '@/utils/attrValue';

// plain: the Inventory's editor — the stock and what Enter does to it, nothing about the plan
const props = defineProps({ fam: { type: Object, required: true }, startId: { type: String, default: '' }, pos: { type: Object, default: () => ({}) }, plain: { type: Boolean, default: false } });
const emit = defineEmits(['close', 'step', 'focused', 'committed']);

const m = inject('planner');
const { ui, focusGoal, say, doUndo, undoKey } = inject('plannerUi');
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

// ── the family's farming estimate (whole plan, or the focused goal's own) ──
const subOf = computed(() => (props.fam.exp ? props.fam.key : props.fam.tiered ? props.fam.sub : m.byId[props.fam.items[0].id]?.SubCategory));
const est = computed(() => {
  const e = focusGoal.value ? m.perGoal[focusGoal.value.key]?.est : m.total.est;
  return e?.bySub?.[subOf.value] || null;
});
const estimateIcon = computed(() => (est.value?.noRoute ? 'leaf' : est.value?.weekly ? 'crown' : 'calendar'));
const estimateText = computed(() => {
  const e = est.value;
  if (!e) return '';
  if (e.noRoute) {
    const key = e.unobtainableSource ? `final.unobtainable.${e.unobtainableSource}` : 'final.unobtainable';
    return tUI(key) !== key ? tUI(key) : tUI('final.unobtainable');
  }
  if (e.blocked) return noteText(e.note, tUI);
  const parts = [m.fill('planner.est.runs', { n: fmt(Number(e.run) || 0) })];
  if (m.hasStamina && e.resin) parts.push(m.fill('planner.est.stamina', { n: fmt(e.resin) }));
  if (m.hasStamina && e.date) parts.push(m.fill(e.weekly ? 'planner.eta.weeks' : 'planner.eta.days', { n: e.date }));
  return parts.join(' · ');
});
const estimateTitle = computed(() => {
  const e = est.value;
  if (!e) return '';
  const shared = props.fam.single ? m.fill('planner.est.shared', { name: m.catName(subOf.value) }) : '';
  return [shared, e.note && !e.blocked ? noteText(e.note, tUI) : ''].filter(Boolean).join(' · ');
});

// ── drafts: the box is what was just received (added); "=N" or the stock button overwrites.
//    In the Inventory (plain) the one box is the owned count: its text, typed over ──
const drafts = reactive({});
const totalEdit = ref(null); // { id, text } while the stock of one row is overwritten
const bumped = ref(null);
let bumpTimer = null;
const flashRow = (id) => { bumped.value = id; clearTimeout(bumpTimer); bumpTimer = setTimeout(() => { bumped.value = null; }, 600); emit('committed', id); };

// what saving would change, in the same unit as the card header (whole plan, or the focused goal)
const effectLine = (id, next) => {
  const fam = props.fam;
  if (fam.unused) return tUI('planner.preview.unused');
  const fk = focusGoal.value?.key || null;
  const after = m.shortAfter({ ...m.inventory, [id]: next }, fk);
  const scope = fk ? tUI('planner.this_goal') + ' ' : '';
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
const overwritePreview = (id, n, cur) => (n === cur
  ? { head: m.fill('planner.preview.same', { n: fmt(cur) }), sub: tUI('planner.preview.no_change') }
  : { head: m.fill('planner.preview.set', { n: fmt(n) }), drop: n < cur ? fmt(n - cur) : '', sub: effectLine(id, n) });
// the Inventory's box: blank or unchanged = nothing to do; else a total from 0
const clean = (t) => String(t ?? '').replace(/[,\s]/g, '');
const parseSet = (id) => {
  const t = drafts[id];
  if (t === undefined || !clean(t)) return { empty: true };
  const p = parseTotal(t);
  if (p.err) return p;
  return p.n === (Number(m.inventory[id]) || 0) ? { empty: true } : p;
};
const draftErr = (id) => (props.plain ? parseSet(id).err : parseAdd(drafts[id]).err);
const previewOf = (id) => {
  const cur = Number(m.inventory[id]) || 0;
  if (props.plain) {
    const p = parseSet(id);
    if (p.empty) return null;
    if (p.err) return { err: true, head: tUI(p.err) };
    return { head: `${fmt(cur)} → ${fmt(p.n)}`, drop: p.n < cur ? fmt(p.n - cur) : '' };
  }
  if (totalEdit.value?.id === id) {
    const p = parseTotal(totalEdit.value.text);
    if (p.err) return { err: true, head: tUI(p.err), sub: tUI('planner.preview.cant_enter') };
    return overwritePreview(id, p.n, cur);
  }
  const p = parseAdd(drafts[id]);
  if (p.empty) return null;
  if (p.err) return { err: true, head: tUI(p.err), sub: tUI('planner.preview.not_saved') };
  if ('set' in p) return overwritePreview(id, p.set, cur);
  return { head: m.fill('planner.preview.add', { n: fmt(p.n), to: fmt(cur + p.n) }), sub: effectLine(id, cur + p.n) };
};
// one plan run per row with something typed, not one per template read
const previews = computed(() => {
  const out = {};
  props.fam.items.forEach((it) => { const p = previewOf(it.id); if (p) out[it.id] = p; });
  return out;
});

// false = not saved (invalid): the text stays so the user sees why
const commitAdd = (id) => {
  if (props.plain) {
    const p = parseSet(id);
    if (p.err) return false;
    delete drafts[id];
    if (!p.empty && m.setOwned(id, p.n, 'set')) flashRow(id);
    return true;
  }
  const p = parseAdd(drafts[id]);
  if (p.empty) { delete drafts[id]; return true; }
  if (p.err) return false;
  delete drafts[id];
  if ('set' in p) { if (m.setOwned(id, p.set, 'set')) flashRow(id); return true; }
  if (m.setOwned(id, (Number(m.inventory[id]) || 0) + p.n, 'add')) flashRow(id);
  return true;
};
const box = (sel) => document.querySelector(`.pl-editor ${sel}`);
const startTotal = (id) => {
  totalEdit.value = { id, text: fmt(m.inventory[id] || 0) };
  nextTick(() => { const el = box(`input[data-total="${attrValue(id)}"]`); el?.focus(); el?.select(); });
};
const commitTotal = (id, viaEnter) => {
  if (totalEdit.value?.id !== id) return;
  const p = parseTotal(totalEdit.value.text);
  if (p.err) {
    if (!viaEnter) { totalEdit.value = null; say(tUI('planner.preview.total_not_saved')); }
    return;
  }
  totalEdit.value = null;
  if (m.setOwned(id, p.n, 'set')) flashRow(id);
  if (viaEnter) nextTick(() => box(`input.ed-add[data-id="${attrValue(id)}"]`)?.focus());
};
const cancelTotal = (id) => { totalEdit.value = null; nextTick(() => box(`input.ed-add[data-id="${attrValue(id)}"]`)?.focus()); };

// A click after focus would drop the select-all and put the caret mid-number ("340" + "62" → 34,620),
// so the mouseup that follows the focusing click keeps the selection
const isPhone = () => window.innerWidth <= 700;
const onBoxFocus = (e) => {
  const el = e.target;
  if (el.dataset.id) emit('focused', el.dataset.id);
  if (isPhone()) setTimeout(() => el.scrollIntoView({ block: 'nearest' }), 50);
  el.select();
  el._justFocused = true;
  setTimeout(() => el.setSelectionRange(0, el.value.length), 0);
};
const onBoxMouseUp = (e) => { if (e.target._justFocused) { e.preventDefault(); e.target._justFocused = false; } };
const addBoxes = () => [...document.querySelectorAll('.pl-editor input.ed-add')];
const commitNext = (id, e) => {
  if (!commitAdd(id)) return; // invalid: stay, the reason is on the same row
  const all = addBoxes();
  const i = all.indexOf(e.target);
  const d = e.shiftKey ? -1 : 1;
  if (all[i + d]) { all[i + d].focus(); return; }
  emit('step', d);
};
const escBox = (id, e) => {
  if (props.plain && drafts[id] !== undefined) { delete drafts[id]; e.target.value = fmt(m.inventory[id] || 0); e.target.select(); return; }
  if (drafts[id]) { delete drafts[id]; e.target.value = ''; return; }
  emit('close'); // second Esc (nothing typed) closes
};
// Tab goes through the received-amount boxes 1→2→3→4 and the close button, and stays in the editor
const trapTab = (e) => {
  const f = [...document.querySelectorAll('.pl-editor input, .pl-editor .ed-close')];
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
};

// the row that was just changed offers its own undo, with the number it had
const recent = computed(() => {
  const t = m.history.top();
  return t?.materialId && !t.revertOf ? { id: t.materialId, prev: Number(t.state.inventory[t.materialId]) || 0 } : null;
});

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

/** Save what is typed (blur commits), and say what could not be saved. */
const flush = () => {
  const a = document.activeElement;
  if (a?.matches?.('.pl-editor input')) a.blur();
  const bad = Object.keys(drafts).filter((k) => draftErr(k));
  if (bad.length) say(m.fill('planner.preview.drafts_not_saved', { names: bad.map((k) => m.label(k)).join(', ') }));
  Object.keys(drafts).forEach((k) => { delete drafts[k]; });
  totalEdit.value = null;
};
const clearDrafts = () => { Object.keys(drafts).forEach((k) => { delete drafts[k]; }); };
const focusRow = (id) => box(`input[data-id="${attrValue(id)}"]`)?.focus({ preventScroll: true });
defineExpose({ focusRow, flush, clearDrafts });
</script>
