<template>
  <div class="ui ui-page home-view">
    <PageHead :title="gameName">
      <template v-if="hasEvents" #actions>
        <!-- one block: beside a long title on a phone both go to the next line, not only the last -->
        <div class="head-acts">
          <!-- Expands in place and folds back — it used to navigate away, which left
               no control on screen to return to the 3-per-group summary. -->
          <button
            v-if="canExpand"
            type="button"
            class="ui-btn events-more"
            :aria-expanded="expanded"
            @click="expanded = !expanded"
          >
            <Icon :name="expanded ? 'chevronUp' : 'chevronDown'" />{{ expanded ? tUI('home.eventsLess') : tUI('home.eventsMore') }}
          </button>
          <router-link to="/timeline" class="ui-btn events-link">
            <Icon name="gantt" />{{ tUI('nav.timeline') }}<Icon name="arrowRight" :size="14" />
          </router-link>
        </div>
      </template>
    </PageHead>

    <!-- 진행 중 / 예정 이벤트: the groups head themselves (Ongoing 3, Upcoming 3) -->
    <section v-if="hasEvents" class="home-events" :aria-label="tUI('home.events')">
      <EventList
        :events="homeEvents"
        compact
        :limit="expanded ? 0 : HOME_LIMIT"
        :show-ended="false"
      />
    </section>

    <!-- 사용 가이드 -->
    <section v-if="guide" class="ui-section guide-section">
      <h2>{{ guide.title }}</h2>

      <ol class="guide-steps">
        <li v-for="step in guide.steps" :key="step.step" class="ui-panel guide-step">
          <span class="step-number">{{ step.step }}</span>
          <div class="step-content">
            <h3 class="step-title">{{ step.title }}</h3>
            <p class="step-desc">{{ step.description }}</p>
          </div>
        </li>
      </ol>

      <div v-if="guide.notes && guide.notes.length" class="guide-notes">
        <p v-for="(note, i) in guide.notes" :key="i" class="guide-note">
          <Icon name="info" class="note-icon" />{{ note }}
        </p>
      </div>
    </section>

    <!-- 이벤트도 가이드도 없을 때 / 게임 미선택 시 안내 -->
    <p v-if="!hasEvents && !guide" class="ui-empty guide-placeholder">
      {{ gameStore.currentGameId ? tUI('timeline.empty') : tUI('home.selectGame') }}
    </p>
  </div>
</template>

<script setup>
import { computed, onMounted, toRef } from 'vue';
import { usePlannerStore } from '@/store/planner';
import { useInventoryStore } from '@/store/inventory';
import { useGameStore } from '@/store/game';
import { useUserProfileStore } from '@/store/userProfile';
import { useLocale } from '@/composables/useLocale';
import { useEvents } from '@/composables/useEvents';
import { useViewState } from '@/composables/useViewState';
import EventList from '@/components/timeline/EventList.vue';
import PageHead from '@/components/common/PageHead.vue';
import Icon from '@/components/common/Icon.vue';

const plannerStore = usePlannerStore();
const inventoryStore = useInventoryStore();
const gameStore = useGameStore();
const userProfileStore = useUserProfileStore();
const { tUI, loadGameLocales, currentTranslations } = useLocale();

const { endingSoon, upcoming, hasEvents } = useEvents();

const guide = computed(() => currentTranslations.value?.guide ?? null);

/** The page is the current game's: its name heads it (the translated one when there is one). */
const gameName = computed(() => {
  const game = gameStore.currentGame;
  if (!game) return tUI('nav.home');
  const key = `game.name.${game.id}`;
  const translated = tUI(key);
  return translated && translated !== key ? translated : (game.name || game.displayName || tUI('nav.home'));
});

// Ongoing first (soonest deadline), topped up with upcoming so the widget is
// never empty right after a patch ends.
const homeEvents = computed(() => [...endingSoon.value, ...upcoming.value]);

/** Cards per group in the folded summary. */
const HOME_LIMIT = 3;
// still open after another page or a reload; a new tab opens on the short summary
const expanded = toRef(useViewState('home', { expanded: false }, { keep: 'tab' }), 'expanded');
/** Only offer "View all" when folding actually hides something. */
const canExpand = computed(
  () => endingSoon.value.length > HOME_LIMIT || upcoming.value.length > HOME_LIMIT,
);

onMounted(async () => {
  gameStore.hydrate();
  const gameId = gameStore.currentGameId;
  plannerStore.hydrate(gameId);
  inventoryStore.hydrate(gameId);
  userProfileStore.hydrate(gameId);

  await loadGameLocales(gameId);
});
</script>

<style scoped>
.head-acts {
  display: flex;
  gap: 8px;
}

/* a link dressed as a button: the button's ink, not the link gold */
.events-link {
  color: var(--ui-text);
}

.guide-section {
  margin-top: 28px;
}

/* steps side by side at a desktop, one column on a phone */
.guide-steps {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
  gap: 12px;
}

.guide-step {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.step-number {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--ui-panel-2);
  border: 1px solid var(--ui-line-2);
  color: var(--ui-text);
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.step-content {
  flex: 1;
  min-width: 0;
}

.step-title {
  margin: 0 0 4px;
  font-size: 14px;
  font-weight: 700;
  color: var(--ui-text);
}

.step-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--ui-muted);
}

.guide-notes {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 12px;
  padding: 10px 14px;
  background: var(--ui-panel);
  border: 1px solid var(--ui-line);
  border-radius: 12px;
}

.guide-note {
  display: flex;
  gap: 8px;
  align-items: baseline;
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--ui-text-2);
}

.note-icon {
  color: var(--ui-muted);
  transform: translateY(2px);
}
</style>
