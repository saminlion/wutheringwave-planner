<template>
  <!-- what the summary adds up: every material line still to farm, with its runs and stamina -->
  <section class="est-panel" :aria-label="tUI('planner.est.title')">
    <div class="est-head">
      <b>{{ tUI('planner.est.title') }}</b>
      <span v-if="m.hasStamina" class="muted">{{ m.fill('planner.est.total_stamina', { n: fmt(totals.totalResin), daily: fmt(daily) }) }}</span>
      <span v-else class="muted">{{ m.fill('planner.est.total_runs', { n: fmt(totals.totalRuns) }) }}</span>
    </div>
    <p v-if="!rows.length" class="muted est-empty">{{ tUI('planner.summary.nothing_to_farm') }}</p>
    <ul class="est-list">
      <li v-for="row in rows" :key="row.sub" class="est-row" :class="{ noroute: row.e.noRoute || row.e.blocked }">
        <img v-if="row.icon" :src="row.icon" alt="" />
        <span class="er-name" :title="row.name">{{ row.name }}</span>
        <span class="er-val">
          <template v-if="row.e.isTierSeparated">
            <span v-if="row.e.tier2.need > 0" class="tier-estimate tier2-estimate">T2 ({{ fmt(row.e.tier2.need) }}) {{ runs(row.e.tier2.runs) }}<template v-if="m.hasStamina"> · {{ stamina(row.e.tier2.resin) }}</template></span>
            <span v-if="row.e.tier3.need > 0" class="tier-estimate tier3-estimate">T3 ({{ fmt(row.e.tier3.need) }}) {{ runs(row.e.tier3.runs) }}<template v-if="m.hasStamina"> · {{ stamina(row.e.tier3.resin) }}</template></span>
            <b class="tier-total"><template v-if="m.hasStamina">{{ days(row.e) }} · </template>{{ runs(row.e.run) }}</b>
          </template>
          <template v-else-if="row.e.isChoiceSeparated">
            <span v-if="row.e.early.need > 0" class="tier-estimate early-estimate">Lv.1-60 {{ fmt(row.e.early.need) }} EXP {{ runs(row.e.early.runs) }}</span>
            <span v-if="row.e.late.need > 0" class="tier-estimate late-estimate">Lv.61-90 {{ fmt(row.e.late.need) }} EXP
              <span v-if="row.e.late.requiresLevel" class="estimate-note">{{ tUI('final.exp_requires_dungeon_level').replace('{level}', row.e.late.requiresLevel) }}</span>
              <template v-else>{{ runs(row.e.late.runs) }}</template>
            </span>
            <b v-if="row.e.run > 0 || !row.e.late?.requiresLevel" class="tier-total"><template v-if="m.hasStamina">{{ days(row.e) }} · </template>{{ runs(row.e.run) }}</b>
          </template>
          <span v-else-if="row.e.noRoute" class="estimate-unobtainable">{{ unobtainable(row.e) }}</span>
          <template v-else-if="!row.e.blocked">
            <!-- one run of text, in the cards' order (time · runs · stamina): as flex items its dots were left
                 hanging at the end of a line -->
            <span><template v-if="m.hasStamina"><b>{{ days(row.e) }}</b> · </template><b class="er-runs">{{ runs(row.e.run) }}</b><template v-if="m.hasStamina"> · {{ stamina(row.e.resin) }}</template></span>
          </template>
          <span v-if="row.e.note && !row.e.noRoute" class="estimate-note">{{ noteText(row.e.note, tUI) }}</span>
        </span>
      </li>
    </ul>
  </section>
</template>

<script setup>
import { computed, inject } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { useUserProfileStore } from '@/store/userProfile';
import { fmt } from '@/composables/usePlannerModel';
import { noteText } from '@/services/plannerEstimates';

const m = inject('planner');
const { tUI } = useLocale();
const userProfileStore = useUserProfileStore();

const totals = computed(() => m.total.est.totals);
const daily = computed(() => userProfileStore.dailyStamina);
const iconOfSub = (sub, category) => {
  const list = Object.values(m.db[category] || {}).filter((it) => (it.SubCategory ?? category) === sub || category === sub);
  const top = list.sort((a, b) => (b.value || b.tier || 0) - (a.value || a.tier || 0))[0];
  return top?.icon || '';
};
const rows = computed(() => Object.entries(m.total.est.bySub).map(([sub, e]) => ({
  sub, e, name: m.catName(sub), icon: iconOfSub(sub, e.category),
})));
const runs = (n) => m.fill('planner.est.runs', { n: fmt(Number(n) || 0) });
const stamina = (n) => m.fill('planner.est.stamina', { n: fmt(Number(n) || 0) });
const days = (e) => m.fill(e.weekly ? 'planner.eta.weeks' : 'planner.eta.days', { n: e.date || 0 });
const unobtainable = (e) => {
  const key = e.unobtainableSource ? `final.unobtainable.${e.unobtainableSource}` : 'final.unobtainable';
  return tUI(key) !== key ? tUI(key) : tUI('final.unobtainable');
};
</script>
