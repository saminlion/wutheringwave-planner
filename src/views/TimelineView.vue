<template>
  <div class="ui ui-page timeline-view">
    <PageHead :title="tUI('timeline.title')">
      <span v-if="hasEvents" class="sub">{{ summary }}</span>
      <template #actions>
        <div v-if="hasEvents" class="ui-chips timeline-filters">
          <button
            type="button"
            class="ui-chip filter-toggle"
            :aria-pressed="showEnded"
            @click="showEnded = !showEnded"
          >
            <Icon name="archive" />{{ tUI('timeline.showEnded') }}
          </button>
          <button
            type="button"
            class="ui-chip filter-toggle"
            :aria-pressed="showCompleted"
            @click="showCompleted = !showCompleted"
          >
            <Icon name="checkCircle" />{{ tUI('timeline.showCompleted') }}
            <span v-if="completed.length" class="filter-count">{{ completed.length }}</span>
          </button>
        </div>
        <!-- the gantt's zoom / reset / today land here (empty in the list view) -->
        <span :id="TOOLS_ID" class="tools-slot" />
        <div class="ui-seg timeline-tabs" role="group" :aria-label="tUI('timeline.view_label')">
          <button
            v-for="tab in TABS"
            :key="tab"
            type="button"
            class="tab-btn"
            :aria-pressed="view === tab"
            :aria-label="tUI(`timeline.view.${tab}`)"
            @click="view = tab"
          >
            <Icon :name="TAB_ICONS[tab]" /><span class="lbl">{{ tUI(`timeline.view.${tab}`) }}</span>
          </button>
        </div>
      </template>
    </PageHead>

    <template v-if="hasEvents">
      <EventGantt
        v-if="view === 'gantt'"
        :events="visibleEvents"
        :now="now"
        :tools-to="`#${TOOLS_ID}`"
        @toggle-complete="onToggleComplete"
      />
      <EventList
        v-else
        :events="visibleEvents"
        :show-ended="showEnded"
        collapsible
        @toggle-complete="onToggleComplete"
      />
    </template>
    <!-- no data for this game at all: one hint, not the chart's empty box on top of it -->
    <p v-else class="ui-empty timeline-note">{{ tUI('timeline.emptyHint') }}</p>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import EventGantt from '@/components/timeline/EventGantt.vue';
import EventList from '@/components/timeline/EventList.vue';
import PageHead from '@/components/common/PageHead.vue';
import Icon from '@/components/common/Icon.vue';
import { eventGroup } from '@/components/timeline/eventGroup';
import { useEvents } from '@/composables/useEvents';
import { useGameStore } from '@/store/game';
import { useLocale } from '@/composables/useLocale';
import { loadFromStorage, saveToStorage } from '@/utils/storage';

const TABS = ['gantt', 'list'];
const TAB_ICONS = { gantt: 'gantt', list: 'list' };
/** The gantt's zoom buttons are teleported here, into the head's actions. */
const TOOLS_ID = 'timeline-gantt-tools';
/** Ended events older than this drop off the timeline unless explicitly shown. */
const ENDED_WINDOW_DAYS = 30;
/** View preferences are the same whichever game is selected, so they are not game-scoped. */
const PREFS_KEY = 'timeline_prefs';

const gameStore = useGameStore();
const { tUI, loadGameLocales } = useLocale();
const { events, active, completed, hasEvents, now, toggleComplete } = useEvents();

const prefs = loadFromStorage(PREFS_KEY, null) || {};

// Narrow screens open on the card list; the gantt is still one tap away.
const view = ref(
  TABS.includes(prefs.view)
    ? prefs.view
    : (typeof window !== 'undefined' && window.innerWidth < 768 ? 'list' : 'gantt'),
);
const showEnded = ref(prefs.showEnded === true);
const showCompleted = ref(prefs.showCompleted === true);

// Survives a route change or a reload — the tab used to reset to the default every time.
watch([view, showEnded, showCompleted], () => {
  saveToStorage(PREFS_KEY, {
    view: view.value,
    showEnded: showEnded.value,
    showCompleted: showCompleted.value,
  });
});

const visibleEvents = computed(() => {
  // `active` already drops the events ticked off by hand.
  let list = showCompleted.value ? events.value : active.value;

  if (!showEnded.value) {
    const cutoff = now.value - ENDED_WINDOW_DAYS * 86400000;
    list = list.filter((e) => e.status !== 'ended' || e.end >= cutoff);
  }

  return list;
});

/** The head's at-a-glance line: running and coming, counted over what the page shows. */
const summary = computed(() => {
  const counts = { ongoing: 0, upcoming: 0, always: 0 };
  for (const event of visibleEvents.value) {
    const key = eventGroup(event);
    if (key in counts) counts[key]++;
  }
  return Object.entries(counts)
    .filter(([key, count]) => key !== 'always' || count > 0)
    .map(([key, count]) => `${tUI('timeline.' + key)} ${count}`)
    .join(' · ');
});

const onToggleComplete = (event) => toggleComplete(event.id);

onMounted(async () => {
  gameStore.hydrate();
  await loadGameLocales(gameStore.currentGameId);
});
</script>

<style scoped>
.timeline-view {
  display: flex;
  flex-direction: column;
  /* Own stacking context: the gantt's layered bars and markers can never paint
     over the app's sticky header, however high their local z-index climbs. */
  isolation: isolate;
}

/* the head is a flex row: the slot itself takes no room, its buttons do */
.tools-slot {
  display: contents;
}

.filter-count {
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--ui-panel-2);
  color: var(--ui-text-2);
  font-size: 12px;
  line-height: 20px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.timeline-note {
  margin-top: 8px;
  line-height: 1.6;
}

/* phone: title and view switch, then the filters, then the gantt's zoom buttons — each row from the
   page's left edge to its right one */
@media (max-width: 700px) {
  .timeline-view :deep(.ui-head .sub) { display: none; } /* the list below says the same */
  .timeline-tabs { order: 1; }
  .timeline-filters { order: 2; flex: 1 1 100%; }
  .timeline-filters .ui-chip { flex: 1 1 auto; }
  .tools-slot :deep(.gantt-tools) { order: 3; flex: 1 1 100%; }
  .tools-slot :deep(.gantt-tools > .ui-btn) { flex: 1 1 0; width: auto; }
}
</style>
