<template>
  <!-- 컴팩트 탭 모드 -->
  <div v-if="compact" class="game-tabs">
    <button
      v-for="game in visibleGames"
      :key="game.id"
      :class="['game-tab', { active: currentGameId === game.id }]"
      @click="selectGame(game.id)"
      :title="getGameName(game)"
    >
      <img v-if="getGameIcon(game)" :src="getGameIcon(game)" @error="iconFailed(game)" class="game-tab-icon-img" alt="" />
      <span class="game-tab-shortname">{{ game.shortName }}</span>
    </button>
  </div>

  <!-- 일반 카드 모드 -->
  <div v-else class="game-selector">
    <h2 class="selector-title">{{ tUI('home.selectGame') }}</h2>
    <div class="game-cards">
      <button
        v-for="game in visibleGames"
        :key="game.id"
        type="button"
        :class="['game-card', { active: currentGameId === game.id }]"
        :aria-pressed="currentGameId === game.id"
        @click="selectGame(game.id)"
      >
        <template v-if="getGameIcon(game)">
          <img :src="getGameIcon(game)" @error="iconFailed(game)" class="game-icon-img" :alt="getGameName(game)" />
        </template>
        <Icon v-else name="gamepad" :size="32" class="game-icon" />
        <span class="game-name">{{ getGameName(game) }}</span>
        <span v-if="currentGameId === game.id" class="selected-badge">
          {{ tUI('common.selected') }}
        </span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useGameStore } from '@/store/game';
import { useLocale } from '@/composables/useLocale';
import { useGameSwitch } from '@/composables/useGameSwitch';
import { useGameIcon } from '@/composables/useGameIcon';
import Icon from '@/components/common/Icon.vue';

const props = defineProps({
  compact: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits(['gameChanged']);

const gameStore = useGameStore();
const { tUI } = useLocale();
const { switchTo } = useGameSwitch();

const currentGameId = computed(() => gameStore.currentGameId);
// Games the user hid in Settings are left out of the tabs
const visibleGames = computed(() => gameStore.visibleGames);

const getGameName = (game) => {
  const translatedName = tUI(`game.name.${game.id}`);
  if (translatedName === `game.name.${game.id}`) {
    return game.name;
  }
  return translatedName;
};

// no icon when the sheet has none or its host refuses it (see useGameIcon)
const { iconOf: getGameIcon, iconFailed } = useGameIcon();

const selectGame = async (gameId) => {
  if (await switchTo(gameId)) emit('gameChanged', gameId);
};
</script>

<style scoped>
/* --- Compact Tab Mode --- */
.game-tabs {
  display: flex;
  gap: 4px;
  align-items: center;
  flex-wrap: wrap;
}

.game-tab {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--ui-line-2);
  border-radius: 8px;
  background: var(--ui-panel);
  color: var(--ui-text-2);
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
}

.game-tab:hover {
  border-color: var(--ui-accent);
  color: var(--ui-text);
}

/* the current game: the accent marks what is selected */
.game-tab.active {
  border-color: var(--ui-accent);
  background: var(--ui-accent-soft);
  color: var(--ui-text);
  box-shadow: inset 0 0 0 1px var(--ui-accent);
}
.game-tab:focus-visible { outline: 2px solid var(--ui-accent); outline-offset: 1px; }

.game-tab-icon-img {
  width: 16px;
  height: 16px;
  object-fit: contain;
}

.game-tab-shortname {
  line-height: 1;
}

/* --- Normal Card Mode --- (the design tokens: gold marks the selected game) */
.game-selector {
  text-align: left;
}

.selector-title {
  margin: 0 0 12px;
  font-size: 15px;
  font-weight: 700;
  color: var(--ui-text);
}

.game-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 12px;
}

.game-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 112px;
  margin: 0;
  padding: 16px 12px;
  border: 1px solid var(--ui-line-2);
  border-radius: 12px;
  background: var(--ui-panel);
  color: var(--ui-text);
  font: inherit;
  cursor: pointer;
}

.game-card:hover {
  border-color: var(--ui-accent);
}

.game-card:focus-visible {
  outline: 2px solid var(--ui-accent);
  outline-offset: 1px;
}

.game-card.active {
  border-color: var(--ui-accent);
  background: var(--ui-accent-soft);
  box-shadow: inset 0 0 0 1px var(--ui-accent);
}

.game-icon {
  color: var(--ui-muted);
}

.game-icon-img {
  width: 44px;
  height: 44px;
  object-fit: contain;
}

.game-name {
  font-size: 14px;
  font-weight: 600;
  color: var(--ui-text);
  text-align: center;
}

/* the gold fill takes the dark accent ink, never white */
.selected-badge {
  position: absolute;
  top: 8px;
  right: 8px;
  height: 22px;
  padding: 0 7px;
  border-radius: 6px;
  background: var(--ui-accent-fill);
  color: var(--ui-accent-ink);
  font-size: 12px;
  font-weight: 700;
  line-height: 22px;
}
</style>
