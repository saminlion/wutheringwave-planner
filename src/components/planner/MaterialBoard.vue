<template>
  <section ref="matsEl" class="mats" :class="{ plain, one: plain && cols === 1 }" :style="plain ? { '--cols': cols, '--n': perGroup, '--line': cols * perGroup } : null" :aria-label="tUI('planner.board.label')">
    <div v-if="focusGoal" class="focus-bar">
      <!-- first, on the rail's side: the cursor comes from there -->
      <button class="fb-all" @click="ui.focusKey = null"><Icon name="arrowLeft" :size="15" /> {{ tUI('planner.focus.show_all') }}</button>
      <img :src="focusGoal.icon" :data-name="focusGoal.name" class="face" :class="focusGoal.type" alt="" />
      <b class="fb-name">{{ focusGoal.name }}</b>
      <span class="fb-desc">{{ tUI('planner.focus.desc') }}</span>
    </div>
    <p v-else-if="!plain" class="legend">
      <span class="lg-item"><span class="band bad lg-band">-27</span> {{ tUI('planner.legend.short') }}</span>
      <span class="lg-item"><span class="band craft lg-band"><Icon name="craft" :size="12" :stroke="2.5" />25</span> {{ tUI('planner.legend.craft') }}</span>
      <span class="lg-item"><span class="band ok lg-band"><Icon name="check" :size="13" :stroke="3" /></span> {{ tUI('planner.legend.enough') }}</span>
      <span class="lg-item lg-face"><span class="face-mini bad legend-face"></span> {{ tUI('planner.legend.goal_short') }} <span class="face-mini ok legend-face"></span> {{ tUI('planner.legend.goal_enough') }}</span>
      <span class="lg-edit"><Icon name="pencil" :size="13" /> {{ tUI('planner.legend.edit') }}</span>
    </p>

    <!-- what Complete crafts on the way (the same plan the badges come from) -->
    <details v-if="mode === 'planner' && !focusGoal && m.craftSteps.length" class="plan-panel" :open="ui.craftOpen" @toggle="ui.craftOpen = $event.target.open">
      <summary><Icon name="craft" :size="15" :stroke="2.5" class="pp-ic craft" /><b class="nw">{{ tUI('final.crafting_plan') }}</b>
        <span class="muted">· {{ m.fill('planner.plan.steps', { n: m.craftSteps.length }) }} · {{ tUI('planner.plan.auto') }}</span>
        <Icon name="chevronDown" :size="14" class="caret" /></summary>
      <div class="plan-steps">
        <span v-for="(s, i) in m.craftSteps" :key="i" class="plan-step" :title="`${m.label(s.fromId)} ×${s.fromQty} → ${m.label(s.toId)} ×${s.toQty}`">
          <Icon :name="s.type === 'decomposition' ? 'breakdown' : 'craft'" :size="13" :stroke="2.5" class="craft" />
          <img :src="iconOf(s.fromId)" alt="" /><span class="ps-name">{{ m.label(s.fromId) }}</span><b>×{{ fmt(s.fromQty) }}</b>
          <Icon name="arrowRight" :size="13" class="muted" />
          <img :src="iconOf(s.toId)" alt="" /><span class="ps-name">{{ m.label(s.toId) }}</span><b class="ok">×{{ fmt(s.toQty) }}</b>
        </span>
      </div>
    </details>

    <!-- owned boxes are not counted as materials: the shortage stays, this says which to open -->
    <section v-if="mode === 'planner' && !focusGoal && m.boxPlan.steps.length" class="plan-panel open">
      <div class="pp-title"><Icon name="box" :size="15" class="pp-ic" /><b>{{ tUI('final.box_plan') }}</b> <span class="muted">· {{ boxSummary }}</span></div>
      <div class="plan-rows">
        <div v-for="step in m.boxPlan.steps" :key="step.boxId + ':' + (step.choice ?? '')" class="plan-row">
          <img :src="iconOf(step.boxId)" alt="" /><span class="pr-name">{{ m.label(step.boxId) }}</span><b>×{{ fmt(step.count) }}</b>
          <Icon name="arrowRight" :size="13" class="muted" />
          <span v-if="step.type === 'select'" class="pick">{{ tUI('final.box_pick') }}</span>
          <span v-for="(qty, gid) in step.gains" :key="gid" class="gain" :title="m.label(gid)"><img :src="iconOf(gid)" alt="" /><b class="ok">×{{ fmt(qty) }}</b></span>
          <button class="open-btn" @click="openBoxes(step)">{{ tUI('final.box_open') }}</button>
        </div>
      </div>
    </section>
    <!-- substitutes: the game spends them itself, so there is nothing to press -->
    <section v-if="mode === 'planner' && !focusGoal && m.substitutePlan.uses.length" class="plan-panel open">
      <div class="pp-title"><Icon name="swap" :size="15" class="pp-ic" /><b>{{ tUI('final.substitute_plan') }}</b> <span class="muted">· {{ substituteSummary }}</span></div>
      <div class="plan-rows">
        <div v-for="use in m.substitutePlan.uses" :key="use.substituteId + ':' + use.materialId" class="plan-row">
          <img :src="iconOf(use.substituteId)" alt="" /><span class="pr-name">{{ m.label(use.substituteId) }}</span><b>×{{ fmt(use.count) }}</b>
          <Icon name="arrowRight" :size="13" class="muted" />
          <span class="gain" :title="m.label(use.materialId)"><img :src="iconOf(use.materialId)" alt="" /><b class="ok">×{{ fmt(use.covers) }}</b></span>
        </div>
      </div>
    </section>

    <p v-if="!rows.length" class="muted board-empty">
      {{ ui.query ? tUI('planner.board.no_match') : focusGoal ? tUI('planner.board.goal_nothing') : tUI('planner.board.nothing') }}
    </p>

    <!-- seelie-style: the icon is the item. 64px tile on its rarity colour, owned count on the icon
         like the game bag, a status band under it, the goals that use it under the tiles. -->
    <!-- every category has its own heading over its own cards; small ones stand side by side -->
    <div v-for="row in rows" :key="row.key" class="sec-row" :class="{ strip: row.strip }" :style="row.strip ? { '--tracks': cols * trackSet } : null">
    <section v-for="sec in row.secs" :key="sec.key" class="sec-box" :style="row.strip ? { gridColumn: `${sec.at * trackSet + 1} / ${sec.last ? -1 : `span ${sec.span * trackSet}`}` } : null">
      <h3 class="sec" :data-sec="sec.key"><span>{{ sec.label }}</span>
        <!-- the whole category's days, beside its name -->
        <span v-if="etaOfSection(sec).length" class="sec-est"><span v-for="p in etaOfSection(sec)" :key="p.icon" :title="p.title"><Icon :name="p.icon" :size="13" />{{ p.text }}</span></span>
        <span v-else-if="plain && sec.families[0]?.exp" class="sec-est">{{ compactNum(m.expValueOf(m.inventory, sec.key)) }} EXP</span></h3>
      <template v-for="block in sec.blocks" :key="block.key">
      <!-- a version fold (Inventory): its cards follow it while it is open -->
      <button v-if="block.fold" class="fold" :aria-expanded="block.fold.open" :data-fold="block.fold.key" @click="$emit('fold', block.fold.key)">
        <b class="fold-name">{{ block.fold.label }}</b><span class="fold-count">{{ block.fold.count }}</span><Icon name="chevronRight" :size="16" class="fold-caret" />
      </button>
      <div v-else class="cards" :data-in="block.foldKey || null">
        <article v-for="fam in block.families" :key="fam.key" class="fam" :data-fam="fam.key" :class="{ single: fam.single, full: !narrow(sec), group: fam.group, wide: isWide(fam) || isLine(fam, block, row), unused: !plain && fam.unused, editing: editor && editor.fam.key === fam.key }"
                 @click="openEditor(fam, fam.items[0].id)">
          <!-- the name over the tiles in every card, on a row of its own: the tiles of a row of cards
               start level. A card named like its heading says what is needed there instead -->
          <div class="fam-top">
            <div v-if="!plain || named(fam, sec)" class="fam-head">
              <span v-if="named(fam, sec)" class="fam-name" :title="fam.label">{{ fam.label }}</span>
              <span v-else class="fam-need">{{ focusGoal ? tUI('planner.this_goal') : tUI('planner.need') }} {{ needText(fam) }}</span>
              <span v-if="!plain && !narrow(sec) && !fam.unused" class="fam-state" :class="s.famState(fam).cls"><Icon v-if="s.famState(fam).icon" :name="s.famState(fam).icon" :size="13" :stroke="2.5" /><template v-if="named(fam, sec) || s.famState(fam).cls !== 'bad'">{{ s.famState(fam).text }}</template><b v-if="s.famState(fam).num">{{ fam.exp ? `-${compactNum(s.expShortOf(fam))}` : s.famState(fam).num }}</b></span>
            </div>
          </div>
          <div class="fam-body">
            <div class="tiles">
              <button v-for="(it, i) in fam.items" :key="it.id" class="tile" :data-tile="it.id" :title="tileTitle(it)"
                      :class="{ dim: focusGoal && !fam.exp && !focusGoal.materials[it.id], bumped: bumped.has(it.id), changed: changed.has(it.id), covered: isResolved(it.id) }"
                      :aria-label="s.tileName(it, fam)" @click.stop="openEditor(fam, it.id)">
                <span class="art" :class="'r' + (it.rarity || 0)">
                  <img :src="it.icon" alt="" loading="lazy" />
                  <span v-if="fam.tiered" class="tier">{{ s.tierName(it, i) }}</span>
                  <span v-else-if="fam.exp" class="tier">×{{ shortValue(it.value) }}</span>
                  <span v-if="!plain && coverOf(it.id)" class="cover" :title="coverTitle(it.id)"><Icon :name="m.boxPlan.covered[it.id] ? 'box' : 'swap'" :size="11" :stroke="2.5" /></span>
                  <!-- a number waiting for Save stands where the stock is, marked; the band stays the saved state's -->
                  <span v-if="m.drafts.byId[it.id]?.err" class="own bad" :title="tUI(m.drafts.byId[it.id].err)"><Icon name="alert" :size="13" :stroke="2.5" /></span>
                  <span v-else-if="isPending(it.id)" class="own pending">→{{ compactNum(m.drafts.byId[it.id].to) }}</span>
                  <span v-else class="own">{{ compactNum(m.inventory[it.id] || 0) }}</span>
                </span>
                <span v-if="!fam.exp && !plain" class="band" :class="s.band(it.id).cls"><Icon v-if="s.band(it.id).icon" :name="s.band(it.id).icon" :size="s.band(it.id).icon === 'check' ? 14 : 12" :stroke="s.band(it.id).icon === 'check' ? 3 : 2.5" />{{ s.band(it.id).text }}</span>
              </button>
            </div>
          </div>
          <!-- the last two rows of the card's subgrid (how long it takes, who uses it): the same y for
               every card in the row -->
          <template v-if="!plain">
          <div class="fam-est" :class="s.estimateOf(fam)?.cls" :title="s.estimateOf(fam)?.full">
            <template v-if="s.estimateOf(fam)"><Icon :name="s.estimateOf(fam).icon" :size="13" /><b>{{ s.estimateOf(fam).short }}</b><span v-for="(p, i) in s.estimateOf(fam).rest" :key="i" class="fe-part"> · {{ p }}</span></template>
          </div>
          <div v-if="fam.unused" class="users-bar"><span class="muted">{{ tUI('planner.users.none') }}</span></div>
          <div v-else class="users-bar">
            <span v-if="s.usersLabel(fam)" class="muted">{{ s.usersLabel(fam) }}</span>
            <span v-else class="fms">
              <span v-for="u in m.usersOf(fam)" :key="u.key" class="fm"><img :src="u.icon" :data-name="u.name" class="face-mini" :class="[u.type, u.ok ? 'ok' : 'bad', { me: u.key === ui.focusKey }]"
                    :alt="u.name + (u.ok ? ' ' + tUI('planner.state.enough') : ' ' + tUI('planner.state.short') + ' ' + u.shortText)" :title="u.name + (u.ok ? ' · ' + tUI('planner.state.enough') : ' · ' + tUI('planner.state.short') + ' ' + u.shortText)" /></span>
            </span>
            <span class="ub-count" :class="s.badUsers(fam) ? 'bad' : 'ok'" :title="s.badUsers(fam) ? `${tUI('planner.state.short')} ${s.badUsers(fam)}/${m.usersOf(fam).length}` : null"><template v-if="s.badUsers(fam)"><template v-if="!(narrow(sec) && s.usersLabel(fam))">{{ tUI('planner.state.short') }}</template><b>{{ s.badUsers(fam) }}</b><span class="of">/{{ m.usersOf(fam).length }}</span></template><template v-else><Icon name="check" :size="13" :stroke="3" /> {{ tUI('planner.users.all_enough') }}</template></span>
          </div>
          </template>
        </article>
      </div>
      </template>
    </section>
    </div>
    <p v-if="unusedMatches.more" class="muted more">{{ m.fill('planner.board.more_matches', { n: unusedMatches.more }) }}</p>

    <div v-if="editor" class="ed-scrim" @click="closeEditor()"></div>
    <MaterialEditor v-if="editor" ref="editorRef" :key="editor.fam.key" :fam="editor.fam" :start-id="editor.startId" :pos="editorStyle" :plain="plain"
                    @close="closeEditor" @focused="(id) => { editor.lastId = id; }" />
  </section>
</template>

<script setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { fmt, compactNum } from '@/composables/usePlannerModel';
import { useMaterialStates } from '@/composables/useMaterialStates';
import Icon from '@/components/common/Icon.vue';
import { attrValue } from '@/utils/attrValue';
import MaterialEditor from './MaterialEditor.vue';
import { isWide } from '@/services/inventoryGroups';
import { boardRows } from '@/services/boardRows';

const props = defineProps({
  // the cards to show: the planner's (only what the goals need) unless a page passes its own
  sections: { type: Array, default: null },
  // 'inventory': every material, version folds, and only the stock — no shortages, plans or goals
  mode: { type: String, default: 'planner' },
});
defineEmits(['fold']);
const plain = computed(() => props.mode === 'inventory');
const m = inject('planner');
const { ui, focusGoal, say } = inject('plannerUi');
const { tUI } = useLocale();
const s = useMaterialStates(m, focusGoal);

const iconOf = (id) => m.byId[String(id)]?.icon || '';
const shortValue = (v) => (v >= 1000 ? `${v / 1000}k` : String(v));
const coverOf = (id) => (m.boxPlan.covered?.[id] || 0) + (m.substitutePlan.covered?.[id] || 0);
const isResolved = (id) => (m.boxPlan.resolved || []).map(String).includes(String(id)) || (m.substitutePlan.resolved || []).map(String).includes(String(id));
const coverTitle = (id) => {
  const box = m.boxPlan.covered?.[id] || 0;
  const sub = m.substitutePlan.covered?.[id] || 0;
  return [
    box ? (isResolved(id) ? tUI('final.box_resolves') : m.fill('final.box_covers', { n: fmt(box) })) : '',
    sub ? m.fill('final.substitute_covers', { n: fmt(sub) }) : '',
  ].filter(Boolean).join(' · ');
};
const boxSummary = computed(() => m.fill(Object.keys(m.boxPlan.after || {}).length ? 'final.box_summary' : 'final.box_summary_all', { resolved: m.boxPlan.resolved.length, remaining: Object.keys(m.boxPlan.after || {}).length }));
const substituteSummary = computed(() => m.fill(Object.keys(m.substitutePlan.remaining || {}).length ? 'final.substitute_summary' : 'final.substitute_summary_all', { resolved: m.substitutePlan.resolved.length, remaining: Object.keys(m.substitutePlan.remaining || {}).length }));
const openBoxes = (step) => {
  const wait = m.unsavedNote();
  if (wait) say(wait);
  else if (!m.openBoxes(step)) say(tUI('planner.board.boxes_missing'));
};
const isPending = (id) => { const d = m.drafts.byId[id]; return !!d && !d.err && d.to !== d.from; };
const tileTitle = (it) => (isPending(it.id) ? `${it.label} · ${m.fill('planner.save.tile', { from: fmt(m.drafts.byId[it.id].from), to: fmt(m.drafts.byId[it.id].to) })}` : it.label);

// ── which cards ──
// "short only" would drop a card the moment a save fills it: the cards on screen while editing stay
const frozen = ref(null);
const usedByFocus = (fam) => (fam.exp ? focusGoal.value.materials[fam.key] > 0 : fam.items.some((it) => focusGoal.value.materials[it.id] > 0));
const matches = (fam, q) => fam.label.toLowerCase().includes(q) || fam.items.some((it) => (it.label || '').toLowerCase().includes(q));
const shown = (fam, q) => {
  if (focusGoal.value && !usedByFocus(fam)) return false;
  if (ui.shortOnly && s.famState(fam).cls !== 'bad' && !frozen.value?.has(fam.key)) return false;
  return !q || matches(fam, q);
};
const visibleSections = computed(() => {
  const q = ui.query.trim().toLowerCase();
  return (props.sections || m.sections).map((sec) => ({
    ...sec,
    families: sec.families.filter((fam) => shown(fam, q)),
    // while searching, a fold with matches shows them (not saved); one without is left out
    folds: (sec.folds || []).map((f) => {
      const families = f.families.filter((fam) => shown(fam, q));
      return { ...f, families, open: q ? families.length > 0 : f.open };
    }).filter((f) => !q || f.families.length),
  })).filter((sec) => sec.families.length || sec.folds.length);
});
// a section as rows: its cards, then each fold and (open) its cards
const withBlocks = (sec) => ({
  ...sec,
  blocks: [
    ...(sec.families.length ? [{ key: `${sec.key}:cards`, families: sec.families }] : []),
    ...(sec.folds || []).flatMap((f) => [{ key: f.key, fold: f }, ...(f.open && f.families.length ? [{ key: `${f.key}:cards`, foldKey: f.key, families: f.families }] : [])]),
  ],
});
// searching also reaches materials no goal uses (to record stock picked up anyway): { category: cards }
const UNUSED_MAX = 24;
const unusedMatches = computed(() => {
  const q = ui.query.trim().toLowerCase();
  const byCat = {};
  let n = 0;
  if (!q || props.mode !== 'planner') return { byCat, more: 0 };
  const used = new Set(m.sections.flatMap((sec) => sec.families.map((f) => f.key)));
  m.catalogSections.forEach((sec) => sec.families.filter((f) => !used.has(f.key) && matches(f, q)).forEach((f) => {
    n += 1;
    if (n <= UNUSED_MAX) (byCat[sec.key] ||= []).push({ ...f, unused: true });
  }));
  return { byCat, more: Math.max(0, n - UNUSED_MAX) };
});
// They stand under their own category like every other card, after the ones a goal uses (they were
// one list of common, boss and gathering materials under "not used by any goal")
const withUnused = (list) => {
  const { byCat } = unusedMatches.value;
  if (!Object.keys(byCat).length) return list;
  return m.catalogSections.map((sec) => {
    const shownSec = list.find((s) => s.key === sec.key);
    return { ...sec, ...shownSec, families: [...(shownSec?.families || []), ...(byCat[sec.key] || [])] };
  }).filter((sec) => sec.families.length);
};
// ── the rows ──
// Card columns the board has room for. Planner: the same sums as the grids' auto-fill in planner.css (a
// card column is two 147px tracks, 12px gaps). Inventory: a column is one group of materials, `perGroup`
// tiles of at least 64px with 8px between them, 32px to the next group (`--cols` and `--n` in the CSS)
const matsEl = ref(null);
const cols = ref(3);
const trackSet = computed(() => (plain.value ? 1 : 2));
// tiles side by side in a group: four, or five in a game most of whose lines have five tiers
const perGroup = computed(() => {
  if (!plain.value) return 0;
  const sizes = (props.sections || []).flatMap((sec) => [...sec.families, ...(sec.folds || []).flatMap((f) => f.families)]).map((fam) => fam.items.length);
  return sizes.filter((n) => n === 5).length > sizes.filter((n) => n === 3 || n === 4).length ? 5 : 4;
});
const isPhone = () => window.innerWidth <= 700;
const measure = () => {
  const width = matsEl.value?.clientWidth;
  if (!width) return;
  if (plain.value) cols.value = Math.max(1, Math.floor((width + 32) / (perGroup.value * 72 - 8 + 32)));
  else cols.value = isPhone() ? 1 : Math.max(1, Math.floor((width + 12) / 318));
};
watch(perGroup, measure); // another game
let resize = null;
onMounted(() => {
  measure();
  if (typeof ResizeObserver !== 'undefined') { resize = new ResizeObserver(measure); resize.observe(matsEl.value); }
});
onBeforeUnmount(() => resize?.disconnect());

// several single materials and nothing wider: two to a card column
const narrow = (sec) => !plain.value && sec.families.length > 1 && sec.families.every((f) => f.single);
// The Inventory's top row is the currency and the EXP kinds; every other category has a row of its own,
// in the data's order, however small it is (user's decision 2026-12-25)
const sharesRow = (sec) => sec.key === 'credit' || (sec.families.length > 0 && sec.families.every((f) => f.exp));
const columnsOf = (sec) => {
  if (plain.value && !sharesRow(sec)) return Infinity;
  return narrow(sec) ? Math.ceil(sec.families.length / 2) : sec.families.length;
};
// a group with the row to itself goes on along it instead of breaking after `perGroup` tiles
const isLine = (fam, block, row) => plain.value && !row.strip && block.families.length === 1 && fam.items.length > perGroup.value;
const rows = computed(() => {
  return boardRows(withUnused(visibleSections.value).map(withBlocks), cols.value, columnsOf);
});
// (while searching the cards are only a part of the category, so its total would mislead)
const etaOfSection = (sec) => (plain.value || focusGoal.value || ui.query.trim() ? [] : m.sectionEta(sec));
// a card named like the heading over it (coins, an EXP kind) doesn't say it twice
const named = (fam, sec) => fam.label !== sec.label || !(plain.value || (sec.families.length === 1 && (fam.single || fam.exp)));
const needText = (fam) => (fam.exp ? `${compactNum(s.expNeed(fam))} EXP` : compactNum((focusGoal.value ? focusGoal.value.materials : m.totalNeeds)[fam.items[0].id] || 0));
const allFams = computed(() => rows.value.flatMap((row) => row.secs.flatMap((sec) => sec.blocks.flatMap((b) => b.families || []))));

// ── the editor: covers the cards, with the clicked tier's box level with the clicked tile ──
const editorRef = ref(null);
const editor = ref(null); // { fam, startId, lastId }
const editorPos = reactive({ top: 0, left: 0, width: 760, ready: false });
const editorStyle = computed(() => ({ top: `${editorPos.top}px`, left: `${editorPos.left}px`, width: `${editorPos.width}px`, visibility: editorPos.ready ? 'visible' : 'hidden' }));
// where the editor stands and how wide it is. The Inventory's has one box a row, so it takes two card
// columns, from the column line of the clicked tile (the last column: ending on the page's edge)
const editorSpan = (key, id) => {
  const full = { left: 0, width: matsEl.value?.getBoundingClientRect().width || 760 };
  const card = plain.value && matsEl.value?.querySelector(`[data-fam="${attrValue(key)}"]`);
  const tile = card && card.querySelector(`.tile[data-tile="${attrValue(id)}"]`);
  if (!tile) return full;
  const grid = card.closest('.sec-row.strip') || card.parentElement; // (a strip's cards have no tracks of their own)
  const style = getComputedStyle(grid);
  const tracks = style.gridTemplateColumns.split(' ').map(parseFloat);
  const pitch = tracks[0] + parseFloat(style.columnGap);
  const columns = tracks.length;
  if (!(pitch > 0) || columns < 3) return full;
  const at = Math.floor((tile.getBoundingClientRect().left - grid.getBoundingClientRect().left + 1) / pitch);
  return { left: Math.min(at, columns - 2) * pitch, width: 2 * pitch - parseFloat(style.columnGap) };
};
const placeEditor = (key, id) => {
  const card = matsEl.value?.querySelector(`[data-fam="${attrValue(key)}"]`);
  const ed = matsEl.value?.querySelector('.pl-editor');
  if (!card || !ed) { editorPos.ready = true; return; }
  if (isPhone()) { editorPos.ready = true; return; }
  const mr = matsEl.value.getBoundingClientRect();
  const tile = card.querySelector(`.tile[data-tile="${attrValue(id)}"]`)?.getBoundingClientRect() || card.getBoundingClientRect();
  const row = ed.querySelector(`input[data-id="${attrValue(id)}"]`)?.closest('.ed-row');
  const rowMid = row ? row.getBoundingClientRect().top - ed.getBoundingClientRect().top + row.offsetHeight / 2 : 0;
  const minTop = (document.querySelector('.pl .pl-head')?.getBoundingClientRect().bottom || 0) + 8;
  const maxTop = window.innerHeight - ed.offsetHeight - 72; // the undo toast sits at the bottom
  const tileMid = tile.top + tile.height / 2;
  const list = ed.querySelector('.ed-body.plain');
  const long = list && list.scrollHeight > list.clientHeight + 1;
  // a long list scrolls inside: the row near its middle (as far as the list's ends allow)
  const scroll = long ? Math.max(0, Math.min(rowMid - ed.offsetHeight / 2, list.scrollHeight - list.clientHeight)) : 0;
  const vTop = Math.max(minTop, Math.min(tileMid - (rowMid - scroll), maxTop));
  if (long) list.scrollTop = rowMid - (tileMid - vTop);
  editorPos.top = vTop - mr.top;
  Object.assign(editorPos, editorSpan(key, id));
  editorPos.ready = true;
};
// A card opened starts on Received, whatever the last one was switched to
const openEditor = (fam, id) => {
  ui.editCol = 'add';
  if (!frozen.value) frozen.value = new Set(allFams.value.map((f) => f.key));
  // final width before the first measure: a narrower panel wraps names, is taller and gets clamped
  Object.assign(editorPos, editorSpan(fam.key, id));
  editorPos.ready = false;
  editor.value = { fam, startId: id, lastId: id };
  nextTick(() => {
    placeEditor(fam.key, id);
    // focus once visible (a visibility:hidden box cannot take focus)
    nextTick(() => editorRef.value?.focusRow(id));
  });
};
const closeEditor = (lastId) => {
  const ed = editor.value;
  if (!ed) return;
  editor.value = null;
  frozen.value = null;
  const id = lastId || ed.lastId;
  nextTick(() => (matsEl.value?.querySelector(`.tile[data-tile="${attrValue(id)}"]`) || matsEl.value?.querySelector(`[data-fam="${attrValue(ed.fam.key)}"] .tile`))?.focus({ preventScroll: true }));
};
const openFirst = () => { const f = allFams.value[0]; if (f) openEditor(f, f.items[0].id); };

// one Save on screen: the editor's own while it is open, the floating bar otherwise
watch(() => !!editor.value, (on) => { m.drafts.editing = on; });
onBeforeUnmount(() => { m.drafts.editing = false; });
// Save is the end of the entry: the editor closes and the changed tiles light up
watch(() => m.drafts.saved.seq, () => { if (editor.value) closeEditor(); });
// a number that can't be saved: its editor, on its row — also when Save was pressed on another page
const toFix = () => {
  const id = m.drafts.fixAt;
  if (!id) return;
  m.drafts.fixAt = null;
  const has = (f) => f.items.some((it) => it.id === id);
  const fam = [editor.value?.fam, ...allFams.value, ...m.catalog].find((f) => f && has(f));
  if (!fam) { say(m.fill('planner.save.unknown', { id })); m.drafts.put(id, ''); return; } // no such material any more
  if (fam === editor.value?.fam) editorRef.value?.focusRow(id); else openEditor(fam, id);
};
watch(() => m.drafts.fixAt, toFix);
onMounted(toFix);

const onOutside = (e) => {
  if (!editor.value) return;
  if (e.target.closest?.('.pl-editor, .fam, .pl-toast, .pl-log, .done-menu')) return;
  closeEditor();
};
watch(() => !!editor.value && isPhone(), (on) => { document.documentElement.style.overflow = on ? 'hidden' : ''; });
onMounted(() => window.addEventListener('pointerdown', onOutside));
onBeforeUnmount(() => { window.removeEventListener('pointerdown', onOutside); document.documentElement.style.overflow = ''; });
const onEsc = (e) => { if (e.key === 'Escape' && editor.value && !e.defaultPrevented) closeEditor(); };
onMounted(() => window.addEventListener('keydown', onEsc));
onBeforeUnmount(() => window.removeEventListener('keydown', onEsc));

// ── feedback on a change ──
const bumped = ref(new Set());
let bumpTimer = null;
watch(() => m.inventory, (now, before) => {
  if (now === before) return;
  const ids = [...new Set([...Object.keys(now), ...Object.keys(before)])].filter((id) => (now[id] || 0) !== (before[id] || 0));
  if (!ids.length) return;
  bumped.value = new Set(ids);
  clearTimeout(bumpTimer);
  bumpTimer = setTimeout(() => { bumped.value = new Set(); }, 1200);
});
const changed = ref(new Set());
let changedTimer = null;
const bandMap = computed(() => {
  const o = {};
  m.sections.forEach((sec) => sec.families.forEach((f) => f.items.forEach((it) => { const b = s.band(it.id); o[it.id] = b.cls + b.text; })));
  return o;
});
watch([() => m.inventory, bandMap], ([inv, nv], [oldInv, ov]) => {
  if (inv === oldInv || !ov) return;
  const ids = Object.keys(nv).filter((k) => nv[k] !== ov[k]);
  if (!ids.length) return;
  changed.value = new Set(ids);
  clearTimeout(changedTimer);
  changedTimer = setTimeout(() => { changed.value = new Set(); }, 1400);
});
const afterUndo = (h) => {
  if (!h.materialId) return;
  nextTick(() => {
    const tile = matsEl.value?.querySelector(`.tile[data-tile="${attrValue(h.materialId)}"]`);
    const r = tile?.getBoundingClientRect();
    if (r && (r.top < 120 || r.bottom > window.innerHeight - 60)) tile.scrollIntoView({ block: 'center' });
  });
};
watch(() => ui.focusKey, () => { if (editor.value) closeEditor(); });

defineExpose({ openFirst, afterUndo });
</script>
