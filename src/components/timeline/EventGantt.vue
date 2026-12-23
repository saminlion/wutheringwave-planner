<template>
  <div class="event-gantt">
    <!-- Zoom belongs to the page head (TimelineView passes the target); on its own the
         component keeps the buttons above the chart. -->
    <Teleport :to="toolsTo || 'body'" :disabled="!toolsTo" defer>
      <div class="gantt-tools" role="group" :aria-label="tUI('timeline.zoom')">
        <button
          type="button"
          class="ui-btn icon zoom-btn"
          :disabled="zoomIndex === 0"
          :aria-label="tUI('timeline.zoomOut')"
          :title="tUI('timeline.zoomOut')"
          @click="zoom(-1)"
        ><Icon name="zoomOut" /></button>
        <button
          type="button"
          class="ui-btn icon zoom-btn"
          :disabled="zoomIndex === ZOOM_LEVELS.length - 1"
          :aria-label="tUI('timeline.zoomIn')"
          :title="tUI('timeline.zoomIn')"
          @click="zoom(1)"
        ><Icon name="zoomIn" /></button>
        <button type="button" class="ui-btn today-btn reset-btn" :aria-label="tUI('timeline.resetZoom')" :title="tUI('timeline.resetZoom')" @click="resetZoom">
          <Icon name="refresh" /><span class="lbl">{{ tUI('timeline.resetZoom') }}</span>
        </button>
        <button type="button" class="ui-btn today-btn" @click="scrollToToday">
          <Icon name="calendar" />{{ tUI('timeline.today') }}
        </button>
      </div>
    </Teleport>

    <!-- Recurring-with-no-window and TBA events have no bar to draw: pin them above the chart. -->
    <div v-if="unscheduled.length" class="unscheduled">
      <span class="unscheduled-label">{{ tUI('timeline.unscheduled') }}</span>
      <span
        v-for="event in unscheduled"
        :key="event.id"
        class="unscheduled-chip"
        :class="[`is-${event.status}`, { 'is-completed': event.completed, 'has-tint': !!tintStyle(event) }]"
        :style="tintStyle(event)"
      >
        <component
          :is="event.sourceUrl ? 'a' : 'span'"
          class="chip-link"
          :href="event.sourceUrl || null"
          :target="event.sourceUrl ? '_blank' : null"
          :rel="event.sourceUrl ? 'noopener noreferrer' : null"
        >
          <span class="chip-name">{{ event.name }}</span>
          <span v-if="chipWhen(event)" class="chip-when">{{ chipWhen(event) }}</span>
          <Icon v-if="event.sourceUrl" name="external" :size="14" class="chip-ext" />
        </component>
        <button
          type="button"
          class="chip-check"
          :class="{ 'is-on': event.completed }"
          :title="event.completed ? tUI('timeline.markIncomplete') : tUI('timeline.markComplete')"
          :aria-label="event.completed ? tUI('timeline.markIncomplete') : tUI('timeline.markComplete')"
          :aria-pressed="event.completed"
          @click="emit('toggleComplete', event)"
        ><Icon name="check" :size="16" /></button>
      </span>
    </div>

    <div ref="scroller" class="gantt-scroll" :style="{ '--seen': `${seenLeft}px` }" @scroll.passive="onScroll">
      <div class="gantt-canvas" :style="{ width: `${canvasWidth}px` }">
        <!-- Month header -->
        <div class="axis-months">
          <div
            v-for="month in months"
            :key="month.key"
            class="axis-month"
            :style="{ left: `${month.left}px`, width: `${month.width}px` }"
          >
            <span class="month-label">{{ month.label }}</span>
          </div>
        </div>

        <!-- Day header -->
        <div class="axis-days">
          <div
            v-for="tick in dayTicks"
            :key="tick.key"
            class="axis-day"
            :class="{ 'is-weekend': tick.isWeekend }"
            :style="{ left: `${tick.left}px`, width: `${dayWidth}px` }"
          >
            <span v-if="tick.showLabel">{{ tick.label }}</span>
          </div>
        </div>

        <!-- Body: gridlines + today marker + tracks -->
        <div class="gantt-body" :style="{ height: `${bodyHeight}px` }">
          <div
            v-for="tick in dayTicks"
            :key="`grid-${tick.key}`"
            class="gridline"
            :class="{ 'is-weekend': tick.isWeekend, 'is-month-start': tick.isMonthStart }"
            :style="{ left: `${tick.left}px`, width: `${dayWidth}px` }"
          />

          <div
            v-if="todayLeft !== null"
            class="today-line"
            :style="{ left: `${todayLeft}px` }"
          >
            <span class="today-dot" />
          </div>
          <!-- over the bars only a trace of it: the line at full strength ran through their names -->
          <div v-if="todayLeft !== null" class="today-line over" :style="{ left: `${todayLeft}px` }" />

          <template v-for="track in tracks" :key="track.key">
            <!-- the row spans the canvas so the label can stick to the visible left edge -->
            <div class="track-row" :style="{ top: `${track.top}px`, height: `${TRACK_HEADER}px` }">
              <span class="track-label">{{ track.label }}</span>
            </div>

            <div
              v-for="event in track.events"
              :key="event.id"
              class="gantt-bar"
              :class="[`is-${event.status}`, {
                'is-narrow': barWidth(event) < 90,
                'is-completed': event.completed,
                'has-tint': !!tintStyle(event),
              }]"
              :style="{
                left: `${barLeft(event)}px`,
                width: `${barWidth(event)}px`,
                '--from': `${barLeft(event)}px`,
                '--to': `${barLeft(event) + barWidth(event)}px`,
                height: `${barHeight}px`,
                top: `${track.top + TRACK_HEADER + event.lane * (barHeight + BAR_GAP)}px`,
                ...tintStyle(event),
              }"
              :title="[event.name, event.description, formatRange(event)].filter(Boolean).join('\n')"
            >
              <component
                :is="event.sourceUrl ? 'a' : 'span'"
                class="bar-link"
                :href="event.sourceUrl || null"
                :target="event.sourceUrl ? '_blank' : null"
                :rel="event.sourceUrl ? 'noopener noreferrer' : null"
              >
                <!-- sticks to the visible left edge: a bar that started weeks ago still says what it is -->
                <span class="bar-stick">
                  <EventCover
                    class="bar-cover"
                    :src="event.cover"
                    :alt="event.name"
                    :color="event.color"
                  />
                  <span class="bar-name">{{ event.name }}</span>
                </span>
              </component>
              <button
                type="button"
                class="bar-check"
                :class="{ 'is-on': event.completed }"
                :title="event.completed ? tUI('timeline.markIncomplete') : tUI('timeline.markComplete')"
                :aria-label="event.completed ? tUI('timeline.markIncomplete') : tUI('timeline.markComplete')"
                :aria-pressed="event.completed"
                @click="emit('toggleComplete', event)"
              ><Icon name="check" :size="16" /></button>
            </div>
          </template>
        </div>
      </div>
    </div>

    <p v-if="!tracks.length && !unscheduled.length" class="ui-empty gantt-empty">
      {{ tUI('timeline.empty') }}
    </p>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue';
import EventCover from './EventCover.vue';
import Icon from '@/components/common/Icon.vue';
import { customColor } from './eventColor';
import { packLanes } from '@/composables/useEvents';
import { useLocale } from '@/composables/useLocale';
import { useViewState } from '@/composables/useViewState';
import { fillText } from '@/utils/fillText';

const props = defineProps({
  events: { type: Array, default: () => [] },
  now: { type: Number, default: () => Date.now() },
  /**
   * Where the zoom / reset / today buttons go: a selector for the page head's actions.
   * Unset (the component on its own, e.g. in tests) they render above the chart.
   */
  toolsTo: { type: String, default: '' },
});

const emit = defineEmits(['toggleComplete']);

const { tUI, locale } = useLocale();

/** Only events with both ends can be placed on a date axis. */
const scheduledEvents = computed(() => props.events.filter((e) => e.start !== null && e.end !== null));
const unscheduled = computed(() => props.events.filter((e) => e.start === null || e.end === null));

const MS_PER_DAY = 86400000;
const BAR_GAP = 6;
const TRACK_HEADER = 28;
const TRACK_GAP = 16;

/**
 * A bar holds a link and the complete button, so it is a control: 36px at a desktop, 44px on a
 * phone (the same breakpoint as ui.css). The lane maths below reads it, so it is reactive.
 */
const PHONE_QUERY = '(max-width: 700px)';
const phoneQuery = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(PHONE_QUERY) : null;
const isPhone = ref(!!phoneQuery?.matches);
const onPhoneChange = (e) => { isPhone.value = e.matches; };
phoneQuery?.addEventListener?.('change', onPhoneChange);
onBeforeUnmount(() => phoneQuery?.removeEventListener?.('change', onPhoneChange));
const barHeight = computed(() => (isPhone.value ? 44 : 36));
/**
 * Fixed zoom ladder, stepped by index.
 *
 * Adding a constant and clamping looked equivalent but was not reversible: from
 * the 22px default, three zoom-outs land on the 8px floor (22 → 16 → 10 → 8, the
 * last step clamped up from 4), and zooming back in then walks 8 → 14 → 20 → 26.
 * The 22 the user started from is off the grid for good, so the chart can never
 * be returned to how it looked. Stepping an index keeps every level reachable
 * from both directions.
 */
const ZOOM_LEVELS = [8, 12, 16, 22, 30, 40, 60];
const DEFAULT_ZOOM_INDEX = ZOOM_LEVELS.indexOf(22);

// kept: the chart opens at the zoom it was left at
const view = useViewState('timeline-gantt', { zoomIndex: DEFAULT_ZOOM_INDEX });
const zoomIndex = toRef(view, 'zoomIndex');
const dayWidth = computed(() => ZOOM_LEVELS[zoomIndex.value] ?? ZOOM_LEVELS[DEFAULT_ZOOM_INDEX]);
const scroller = ref(null);

const zoom = (direction) => {
  zoomIndex.value = Math.min(
    ZOOM_LEVELS.length - 1,
    Math.max(0, zoomIndex.value + direction),
  );
};

/**
 * Back to the zoom the chart opened at, and re-centred on today — the ladder alone
 * cannot undo a scroll. Always clickable: gating it on "zoom differs from default"
 * left a button that looked ordinary but ignored clicks, which reads as missing.
 */
const resetZoom = async () => {
  zoomIndex.value = DEFAULT_ZOOM_INDEX;
  // the canvas has to take its new width first, or the scroll is clamped to the old one
  await nextTick();
  scrollToToday();
};

/** Snap a timestamp to the start of its local day. */
const startOfDay = (ms) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** Visible window: whole days spanning every event, padded by a day on each side. */
const range = computed(() => {
  if (!scheduledEvents.value.length) {
    const today = startOfDay(props.now);
    return { start: today, end: today + MS_PER_DAY };
  }

  const starts = scheduledEvents.value.map((e) => e.start);
  const ends = scheduledEvents.value.map((e) => e.end);
  const start = startOfDay(Math.min(...starts)) - MS_PER_DAY;
  const end = startOfDay(Math.max(...ends)) + 2 * MS_PER_DAY;

  return { start, end };
});

const totalDays = computed(() =>
  Math.max(1, Math.round((range.value.end - range.value.start) / MS_PER_DAY)),
);

const canvasWidth = computed(() => totalDays.value * dayWidth.value);

const toX = (ms) => ((ms - range.value.start) / MS_PER_DAY) * dayWidth.value;

const barLeft = (event) => toX(event.start);
// Clamp so a same-day event still renders a visible sliver.
const barWidth = (event) => Math.max(dayWidth.value, toX(event.end) - toX(event.start));

/** One tick per day. Labels thin out as you zoom out so they never overlap. */
const dayTicks = computed(() => {
  const ticks = [];
  const labelEvery = dayWidth.value >= 34 ? 1 : dayWidth.value >= 18 ? 2 : 5;

  for (let i = 0; i < totalDays.value; i++) {
    const ms = range.value.start + i * MS_PER_DAY;
    const date = new Date(ms);
    const dayOfMonth = date.getDate();
    const weekday = date.getDay();

    ticks.push({
      key: ms,
      left: i * dayWidth.value,
      label: dayOfMonth,
      isWeekend: weekday === 0 || weekday === 6,
      isMonthStart: dayOfMonth === 1,
      showLabel: dayOfMonth === 1 || dayOfMonth % labelEvery === 0,
    });
  }

  return ticks;
});

const monthFormat = computed(() =>
  new Intl.DateTimeFormat(locale.value, { year: 'numeric', month: 'short' }));

const months = computed(() => {
  const result = [];

  for (const tick of dayTicks.value) {
    const date = new Date(tick.key);
    const key = `${date.getFullYear()}-${date.getMonth()}`;
    const last = result[result.length - 1];

    if (last && last.key === key) {
      last.width += dayWidth.value;
    } else {
      result.push({
        key,
        label: monthFormat.value.format(date),
        left: tick.left,
        width: dayWidth.value,
      });
    }
  }

  return result;
});

const todayLeft = computed(() => {
  const x = toX(props.now);
  return x < 0 || x > canvasWidth.value ? null : x;
});

/**
 * Split into banner / event tracks, pack lanes within each, and stack them
 * vertically. `minGap` reserves ~3 days of pixels so short back-to-back events
 * don't share a lane with no visual break.
 */
const tracks = computed(() => {
  const groups = [
    { key: 'banner', label: tUI('timeline.banners'), items: [] },
    { key: 'event', label: tUI('timeline.events'), items: [] },
  ];

  for (const event of scheduledEvents.value) {
    const group = groups.find((g) => g.key === event.category) ?? groups[1];
    group.items.push({ ...event });
  }

  const minGap = (12 / Math.max(1, dayWidth.value)) * MS_PER_DAY;
  let top = 0;
  const result = [];

  for (const group of groups) {
    if (!group.items.length) continue;

    const { events, laneCount } = packLanes(group.items, minGap);
    result.push({ key: group.key, label: group.label, events, top });
    top += TRACK_HEADER + laneCount * (barHeight.value + BAR_GAP) + TRACK_GAP;
  }

  return result;
});

const bodyHeight = computed(() => {
  const last = tracks.value[tracks.value.length - 1];
  if (!last) return 80;
  const laneCount = Math.max(...last.events.map((e) => e.lane)) + 1;
  return last.top + TRACK_HEADER + laneCount * (barHeight.value + BAR_GAP) + TRACK_GAP;
});

// Follows the app's language picker rather than the browser locale, so switching
// to ko does not leave English dates next to Korean event names.
const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
}));

/** The bar's colour: only a colour someone picked in the sheet (else the neutral bar). */
const tintStyle = (event) => {
  const tint = customColor(event.color);
  return tint ? { '--event-color': tint } : null;
};

/**
 * What a chip without dates says about its schedule: the repeat period, "Always on", or TBA.
 * Always the raw day count, like the list's badge.
 */
const chipWhen = (event) => {
  if (event.recurrence) {
    return event.recurrence.days === 0
      ? tUI('timeline.always')
      : fillText(tUI('timeline.everyDays'), { n: event.recurrence.days });
  }
  return event.status === 'tba' ? tUI('timeline.tba') : '';
};

const formatRange = (event) =>
  `${dateFormat.value.format(new Date(event.start))} — ${dateFormat.value.format(new Date(event.end))}`;

function scrollToToday() {
  const el = scroller.value;
  if (!el) return;
  const x = toX(props.now);
  // Park "today" a third of the way in so upcoming events stay visible.
  el.scrollTo({ left: Math.max(0, x - el.clientWidth / 3), behavior: 'smooth' });
}

/** How far the chart is scrolled: a bar's label may only be as wide as the part of the bar on screen. */
const seenLeft = ref(0);
const onScroll = (e) => { seenLeft.value = Math.round(e.target.scrollLeft); };

onMounted(async () => {
  await nextTick();
  scrollToToday();
});

// Re-center after a game switch repopulates the timeline.
watch(() => props.events.length, async () => {
  await nextTick();
  scrollToToday();
});
</script>

<style scoped>
.event-gantt {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* zoom, reset, today — in the page head when there is one */
.gantt-tools {
  display: flex;
  align-items: center;
  gap: 6px;
}

.event-gantt > .gantt-tools {
  justify-content: flex-end;
}


/* ── dates-less events, pinned above the chart ── */
.unscheduled {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.unscheduled-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ui-muted);
}

.unscheduled-chip {
  display: inline-flex;
  align-items: stretch;
  height: 36px;
  background: var(--ui-panel);
  border: 1px solid var(--ui-line-2);
  border-radius: 999px;
  overflow: hidden;
}

.unscheduled-chip.has-tint {
  background: color-mix(in srgb, var(--event-color) 18%, var(--ui-panel));
  border-color: var(--event-color);
}

.unscheduled-chip.is-tba {
  border-style: dashed;
}

.unscheduled-chip.is-completed {
  background: var(--ui-panel-2);
  border-color: var(--ui-line);
}

.unscheduled-chip.is-completed .chip-link {
  color: var(--ui-muted);
}

.chip-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 4px 0 14px;
  color: var(--ui-text);
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

a.chip-link:hover .chip-name {
  text-decoration: underline;
}

.chip-when {
  color: var(--ui-muted);
  font-weight: 600;
}

.chip-ext {
  color: var(--ui-muted);
}

.chip-check {
  display: grid;
  place-items: center;
  width: 36px;
  color: var(--ui-muted);
}

.chip-check:hover,
.bar-check:hover {
  color: var(--ui-ok);
}

.chip-check.is-on,
.bar-check.is-on {
  color: var(--ui-go-ink);
  background: var(--ui-go-fill);
}

/* ── the chart ── */
.gantt-scroll {
  overflow-x: auto;
  overflow-y: hidden;
  background: var(--ui-panel);
  border: 1px solid var(--ui-line);
  border-radius: 12px;
}

.gantt-canvas {
  position: relative;
  min-width: 100%;
}

.axis-months {
  position: relative;
  height: 30px;
  border-bottom: 1px solid var(--ui-line);
}

.axis-month {
  position: absolute;
  top: 0;
  height: 30px;
  display: flex;
  align-items: center;
  font-size: 13px;
  font-weight: 700;
  color: var(--ui-text-2);
  border-left: 1px solid var(--ui-line-2);
  white-space: nowrap;
  /* clip, not hidden: hidden would make it the label's scroll box and break the sticky */
  overflow: clip;
}

/* the month stays named while its days are on screen, even when its start is scrolled off */
.month-label {
  position: sticky;
  left: 0;
  padding: 0 8px;
}

.axis-days {
  position: relative;
  height: 24px;
  border-bottom: 1px solid var(--ui-line);
}

.axis-day {
  position: absolute;
  top: 0;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: var(--ui-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.axis-day.is-weekend {
  background: var(--ui-panel-2);
}

.gantt-body {
  position: relative;
}

.gridline {
  position: absolute;
  top: 0;
  bottom: 0;
  border-left: 1px solid color-mix(in srgb, var(--ui-line) 55%, transparent);
}

.gridline.is-weekend {
  background: var(--ui-panel-2);
}

.gridline.is-month-start {
  border-left-color: var(--ui-line-2);
}

/* now: gold, like the current page in the header */
.today-line {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  margin-left: -1px;
  background: var(--ui-accent-fill);
  z-index: 1;
  pointer-events: none;
}

.today-line.over {
  z-index: 3;
  opacity: 0.3;
}

.today-dot {
  position: absolute;
  top: -1px;
  left: -4px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--ui-accent-fill);
}

.track-row {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  pointer-events: none;
}

.track-label {
  position: sticky;
  left: 0;
  height: 22px;
  display: flex;
  align-items: center;
  padding: 0 10px;
  font-size: 12px;
  font-weight: 700;
  color: var(--ui-text-2);
  background: var(--ui-panel);
  border: 1px solid var(--ui-line);
  border-left: 0;
  border-radius: 0 6px 6px 0;
}

/* A bar: neutral, or the colour picked in the sheet. Its edge is an outline so the content
   box keeps the full 36 / 44px for the link and the button. */
.gantt-bar {
  position: absolute;
  z-index: 2;
  display: flex;
  align-items: stretch;
  border-radius: 8px;
  overflow: clip; /* not hidden: that would be the label's scroll box and break its sticky */
  white-space: nowrap;
  background: var(--ui-band);
  outline: 1px solid var(--ui-line-2);
  outline-offset: -1px;
}

.gantt-bar.has-tint {
  background: color-mix(in srgb, var(--event-color) 24%, var(--ui-panel));
  outline-color: var(--event-color);
  box-shadow: inset 3px 0 0 var(--event-color);
}

.gantt-bar:hover {
  z-index: 4;
  outline-color: var(--ui-accent);
}

/* not started yet: dashed edge, lighter fill */
.gantt-bar.is-upcoming {
  background: var(--ui-panel-2);
  outline-style: dashed;
}

.gantt-bar.is-upcoming.has-tint {
  background: color-mix(in srgb, var(--event-color) 12%, var(--ui-panel));
}

/* over, or ticked off: the bar and its picture fade, the name stays readable (the whole bar used to
   go to 45%: its name was hard to read, most of all in the light theme) */
.gantt-bar.is-ended,
.gantt-bar.is-completed {
  background: var(--ui-panel-2);
  outline-color: var(--ui-line);
  box-shadow: none;
}

.is-ended .bar-cover,
.is-completed .bar-cover {
  opacity: 0.5;
}

.is-ended .bar-name,
.is-completed .bar-name {
  color: var(--ui-muted);
}

.bar-link {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: stretch;
  color: var(--ui-text);
  font-weight: 600;
  text-decoration: none;
  overflow: clip;
}

.bar-stick {
  position: sticky;
  left: 0;
  min-width: 0;
  /* the part of the bar still on screen, less the tick: a bar about to scroll off cuts the end of its
     name ("Undefined S…"), never the start ("…ctrum") */
  max-width: max(0px, calc(var(--to) - max(var(--from), var(--seen, 0px)) - var(--tick, 38px)));
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 6px;
}

.bar-link:focus-visible {
  outline-offset: -2px;
}

a.bar-link:hover .bar-name {
  text-decoration: underline;
}

.bar-cover {
  width: 24px;
  height: 24px;
  border-radius: 5px;
  font-size: 12px;
}

.bar-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ui-text);
  overflow: hidden;
  text-overflow: ellipsis;
}

.bar-check {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 36px;
  color: var(--ui-muted);
  opacity: 0;
  transition: opacity 0.15s;
}

.gantt-bar:hover .bar-check,
.bar-check:focus-visible,
.bar-check.is-on {
  opacity: 1;
}

.bar-check:focus-visible {
  outline-offset: -2px;
}

/* A narrow bar has no room for the icon or the tick — the tooltip still names it. */
.gantt-bar.is-narrow { --tick: 2px; }
.gantt-bar.is-narrow .bar-check,
.gantt-bar.is-narrow .bar-cover {
  display: none;
}

/* touch screens have no hover: the tick stays visible — but not on an event that is over, where it
   only took the room of the name ("Offl…" ✓); the list still has it */
@media (hover: none) {
  .bar-check {
    opacity: 1;
  }

  .gantt-bar.is-ended:not(.is-completed) .bar-check {
    display: none;
  }
}

@media (max-width: 700px) {
  .unscheduled-chip {
    height: 46px;
  }

  .chip-check,
  .bar-check {
    width: 44px;
  }

  .gantt-bar:not(.is-narrow) { --tick: 46px; }
  .gantt-bar.is-ended:not(.is-completed) { --tick: 2px; }
}

/* with a mouse the tick only comes up under the cursor: it lies over the end of the bar then, and the
   name has the whole bar until it does (a short bar cut its name beside 38 empty pixels) */
@media (hover: hover) {
  .gantt-bar:not(.is-completed) { --tick: 2px; }

  .bar-check:not(.is-on) {
    position: absolute;
    inset: 2px 2px 2px auto; /* inside the outline of the bar */
    border-radius: 0 6px 6px 0;
    background: inherit;
  }
}
</style>
