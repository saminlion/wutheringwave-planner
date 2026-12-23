<template>
  <div class="event-list" :class="{ 'is-compact': compact }">
    <!-- Nothing left to list but something is hidden: keep the toggle reachable. -->
    <div v-if="!groups.length && showToggle" class="group-head is-toolbar-only">
      <button type="button" class="ui-btn sm group-toggle" :aria-expanded="showAll" @click="showAll = !showAll">
        <Icon :name="showAll ? 'chevronUp' : 'chevronDown'" />{{ showAll ? tUI('timeline.showLess') : tUI('timeline.showAll') }}
      </button>
    </div>

    <section v-for="(group, index) in groups" :key="group.key" class="event-group">
      <div class="group-head">
        <h2 class="group-title">
          {{ group.label }}
          <span class="ui-badge group-count">{{ group.total }}</span>
        </h2>
        <!-- One toggle for the whole list, on the first heading (normally Ongoing):
             a per-group button ended up far below the ongoing cards. -->
        <button
          v-if="index === 0 && showToggle"
          type="button"
          class="ui-btn sm group-toggle"
          :aria-expanded="showAll"
          @click="showAll = !showAll"
        >
          <Icon :name="showAll ? 'chevronUp' : 'chevronDown'" />{{ showAll ? tUI('timeline.showLess') : tUI('timeline.showAll') }}
        </button>
      </div>

      <ul class="event-cards">
        <li
          v-for="event in group.items"
          :key="event.id"
          class="event-row"
          :class="{ 'is-completed': event.completed, 'is-link': !!event.sourceUrl, 'has-tint': !!tintStyle(event) }"
          :style="tintStyle(event)"
        >
          <component
            :is="event.sourceUrl ? 'a' : 'div'"
            class="event-card"
            :class="`is-${event.status}`"
            :href="event.sourceUrl || null"
            :target="event.sourceUrl ? '_blank' : null"
            :rel="event.sourceUrl ? 'noopener noreferrer' : null"
          >
            <EventCover
              class="card-cover"
              :src="event.cover"
              :alt="event.name"
              :color="event.color"
            />

            <div class="card-body">
              <div class="card-head">
                <span class="card-name">{{ leadOf(event.name) }}<span class="card-last">{{ lastOf(event.name) }}<Icon v-if="event.sourceUrl" name="external" :size="14" class="card-ext" /></span></span>
                <span class="ui-badge card-badge" :class="[badgeTone(event), `badge-${event.status}`]">
                  {{ badgeText(event) }}
                </span>
              </div>

              <p v-if="event.description && !compact" class="card-desc">
                {{ event.description }}
              </p>

              <div v-if="event.status === 'ongoing' && event.scheduled" class="card-progress">
                <div class="progress-track">
                  <div class="progress-fill" :style="{ width: `${event.progress}%` }" />
                </div>
              </div>

              <div class="card-dates">
                {{ formatRange(event) }}
              </div>
            </div>
          </component>

          <!-- Outside the anchor: a button nested in a link is invalid and unclickable. -->
          <button
            v-if="!compact"
            type="button"
            class="ui-btn icon card-check"
            :class="{ 'is-on': event.completed }"
            :title="event.completed ? tUI('timeline.markIncomplete') : tUI('timeline.markComplete')"
            :aria-label="event.completed ? tUI('timeline.markIncomplete') : tUI('timeline.markComplete')"
            :aria-pressed="event.completed"
            @click="emit('toggleComplete', event)"
          ><Icon name="check" :size="18" /></button>
        </li>
      </ul>
    </section>

    <p v-if="!groups.length" class="ui-empty event-empty">{{ tUI('timeline.empty') }}</p>
  </div>
</template>

<script setup>
import { computed, toRef } from 'vue';
import EventCover from './EventCover.vue';
import Icon from '@/components/common/Icon.vue';
import { customColor } from './eventColor';
import { useLocale } from '@/composables/useLocale';
import { useViewState } from '@/composables/useViewState';
import { fillText } from '@/utils/fillText';

const props = defineProps({
  events: { type: Array, default: () => [] },
  /** Hide descriptions, the complete button, and ended events — used by the home widget. */
  compact: { type: Boolean, default: false },
  /** Cap the number of cards rendered per group (0 = no limit). */
  limit: { type: Number, default: 0 },
  showEnded: { type: Boolean, default: true },
  /**
   * The timeline page's list: one "View all / View less" toggle for the whole list.
   *
   * View less (the default) keeps what you act on soon — every ongoing event, and
   * upcoming ones that start within `soonDays`. Upcoming further out and TBA rows
   * are left out. View all shows everything. Unlike `limit` (a hard cap for the
   * home widget), nothing is lost: View all always brings every row back.
   */
  collapsible: { type: Boolean, default: false },
  soonDays: { type: Number, default: 7 },
});

const emit = defineEmits(['toggleComplete']);

const { tUI, locale } = useLocale();

const applyLimit = (items) => (props.limit > 0 ? items.slice(0, props.limit) : items);

// still open after another page or a reload; a new tab opens on View less
const showAll = toRef(useViewState('timeline-list', { showAll: false }, { keep: 'tab' }), 'showAll');

/** In View less: ongoing always, upcoming only when it starts within `soonDays`. */
const isSimplifiedAway = (event) => {
  if (event.status === 'tba') return true;
  if (event.status === 'upcoming') return !(event.daysUntil <= props.soonDays);
  return false;
};

const simplifying = computed(() => props.collapsible && !showAll.value);

const hiddenCount = computed(() =>
  props.collapsible ? props.events.filter(isSimplifiedAway).length : 0);

/** Offer the toggle only when the two views would actually differ. */
const showToggle = computed(() => props.collapsible && hiddenCount.value > 0);

const groups = computed(() => {
  const byStatus = { ongoing: [], upcoming: [], tba: [], ended: [] };
  const totals = { ongoing: 0, upcoming: 0, tba: 0, ended: 0 };
  for (const event of props.events) {
    totals[event.status] += 1;
    if (simplifying.value && isSimplifiedAway(event)) continue;
    byStatus[event.status]?.push(event);
  }

  // Ongoing: soonest deadline first — open-ended ones have no deadline, so last.
  const deadline = (e) => (e.end === null ? Number.MAX_SAFE_INTEGER : e.end);
  byStatus.ongoing.sort((a, b) => deadline(a) - deadline(b));
  byStatus.upcoming.sort((a, b) => a.start - b.start);
  byStatus.ended.sort((a, b) => b.end - a.end);

  const showEnded = props.showEnded && !props.compact;

  // `total` heads the group: how many there are, not how many cards the limit or View less leaves
  // (the home page said "Ongoing 3" with 21 running)
  const group = (key) => ({ key, label: tUI(`timeline.${key}`), items: applyLimit(byStatus[key]), total: totals[key] });
  return [
    ...['ongoing', 'upcoming', 'tba'].map(group),
    ...(showEnded ? [group('ended')] : []),
  ].filter((group) => group.items.length > 0);
});

/**
 * "Every 16 days" / "Always on" for repeating events; '' for one-off ones.
 * Always the raw day count — a cycle called "2 weeks" may really be 15 or 16 days,
 * so naming the period would be less accurate, not friendlier.
 */
const recurrenceLabel = (event) => {
  if (!event.recurrence) return '';
  return event.recurrence.days === 0
    ? tUI('timeline.always')
    : fillText(tUI('timeline.everyDays'), { n: event.recurrence.days });
};

/** An ongoing event this close to its end gets the warning tone instead of green. */
const ENDING_SOON_DAYS = 3;

/** `.ui-badge` tone: green = running, amber = about to end, sky = not started yet. */
// the name up to its last word, and that word: the link icon wraps with it, never alone
const lastOf = (name) => { const w = String(name || '').split(' ').at(-1); return w.length <= 14 ? w : ''; };
const leadOf = (name) => { const text = String(name || ''); const last = lastOf(text); return last ? text.slice(0, -last.length) : text; };

const badgeTone = (event) => {
  if (event.status === 'ongoing') {
    return event.daysLeft !== null && event.daysLeft <= ENDING_SOON_DAYS ? 'warn' : 'ok';
  }
  return event.status === 'upcoming' ? 'craft' : '';
};

/** The stripe / progress colour: only a colour someone picked in the sheet. */
const tintStyle = (event) => {
  const tint = customColor(event.color);
  return tint ? { '--event-color': tint } : null;
};

const badgeText = (event) => {
  if (event.status === 'tba') return tUI('timeline.tba');

  if (event.status === 'ongoing') {
    // An open-ended run has no countdown — say how it repeats instead.
    if (event.daysLeft === null) return recurrenceLabel(event) || tUI('timeline.always');
    return event.daysLeft <= 0 ? tUI('timeline.endsToday') : `D-${event.daysLeft}`;
  }
  if (event.status === 'upcoming') {
    return event.daysUntil <= 0
      ? tUI('timeline.startsToday')
      : tUI('timeline.inDays').replace('{n}', event.daysUntil);
  }
  return tUI('timeline.ended');
};

// Follows the app's language picker rather than the browser locale, so switching
// to ko does not leave English dates next to Korean event names.
const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
}));

const formatRange = (event) => {
  const fmt = (ms) => dateFormat.value.format(new Date(ms));
  const repeat = recurrenceLabel(event);

  let range;
  if (event.start === null && event.end === null) range = tUI('timeline.dateTba');
  else if (event.end === null) range = `${fmt(event.start)} — ${tUI('timeline.noEnd')}`;
  else if (event.start === null) range = `— ${fmt(event.end)}`;
  else range = `${fmt(event.start)} — ${fmt(event.end)}`;

  // The badge already says "Every 2 weeks" when there is no countdown to show.
  return repeat && event.daysLeft !== null ? `${range} · ${repeat}` : range;
};
</script>

<style scoped>
.event-list {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.event-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 36px;
}

.group-head.is-toolbar-only {
  justify-content: flex-end;
}

.group-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--ui-text);
}

/* cards fill the width: three across at 1440, one on a phone */
.event-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 400px), 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

/* the row is the panel; the link and the complete button sit inside it */
.event-row {
  position: relative;
  display: flex;
  align-items: center; /* cover, text and the complete button on one middle line */
  gap: 12px;
  min-width: 0;
  padding: 12px;
  background: var(--ui-panel);
  border: 1px solid var(--ui-line);
  border-radius: 12px;
}

/* an event colour picked in the sheet: a stripe on the left edge */
.event-row.has-tint {
  box-shadow: inset 3px 0 0 var(--event-color);
}

.event-row.is-link:hover {
  border-color: var(--ui-accent);
}

/* over, or ticked off: the picture fades and the name goes grey, still readable */
.event-row.is-completed .card-cover,
.event-card.is-ended .card-cover {
  opacity: 0.5;
}

.event-row.is-completed .card-name,
.event-card.is-ended .card-name {
  color: var(--ui-muted);
}

.event-card {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--ui-text);
  font-weight: 400;
  text-decoration: none;
  border-radius: 8px;
}

.event-card:hover {
  text-decoration: none;
}

a.event-card:hover .card-name {
  text-decoration: underline;
}

.card-check {
  flex-shrink: 0;
  color: var(--ui-muted);
}

.card-check:hover:not(:disabled) {
  color: var(--ui-ok);
  border-color: var(--ui-ok-bar);
}

/* done: green fill (green means done) */
.card-check.is-on,
.ui .card-check.is-on {
  color: var(--ui-go-ink);
  background: var(--ui-go-fill);
  border-color: var(--ui-go-fill);
}

.card-cover {
  width: 56px;
  height: 56px;
  font-size: 18px;
}

.is-compact .card-cover {
  width: 48px;
  height: 48px;
}

.card-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.card-head {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-height: 22px;
}

/* up to two lines: a phone card has no room for a long name on one */
.card-name {
  min-width: 0;
  padding-top: 1px;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--ui-text);
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  /* break between words; only a word wider than the card breaks inside */
  word-break: keep-all;
  overflow-wrap: anywhere;
}

.card-ext {
  /* part of the name: stays with its last word when it wraps */
  margin-left: 6px;
  vertical-align: -2px;
  color: var(--ui-muted);
}

.card-last {
  white-space: nowrap;
}

.card-badge {
  flex-shrink: 0;
  margin-left: auto;
}

.card-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--ui-muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* how far through its window the event is: neutral, or the event's own colour */
.progress-track {
  height: 4px;
  border-radius: 999px;
  background: var(--ui-band);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--event-color, var(--ui-muted));
  transition: width 0.3s;
}

.card-dates {
  font-size: 12.5px;
  color: var(--ui-muted);
  font-variant-numeric: tabular-nums;
  /* wrap between words (오전 04:59), never inside one */
  word-break: keep-all;
}

@media (max-width: 700px) {
  .card-cover {
    width: 48px;
    height: 48px;
  }

  /* the button in the corner, level with the name: the dates below it use the whole width */
  .event-card {
    align-items: flex-start;
  }
  .card-check {
    position: absolute;
    top: 12px;
    right: 12px;
  }
  .event-list:not(.is-compact) .card-head {
    min-height: 44px;
    align-items: center;
    padding-right: 52px;
  }
}
</style>
