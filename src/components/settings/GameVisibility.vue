<template>
  <section class="ui-panel" aria-labelledby="settings-games">
    <div class="ui-panel-head">
      <Icon name="gamepad" :size="18" />
      <h2 id="settings-games">{{ tUI('settings.games') }}</h2>
      <span class="ui-spacer" />
      <span class="ui-badge num">{{ gameStore.visibleGames.length }} / {{ gameStore.enabledGames.length }}</span>
    </div>
    <p class="ui-desc games-desc">{{ tUI('settings.games.description') }}</p>
    <!-- A pressed chip = shown in the header tabs. The last shown one can't be turned off. -->
    <div class="ui-chips games" role="group" :aria-label="tUI('settings.games.shown')">
      <button
        v-for="game in gameStore.enabledGames"
        :key="game.id"
        type="button"
        class="ui-chip game"
        :class="{ 'has-icon': getGameIcon(game) }"
        :aria-pressed="isVisible(game.id)"
        :disabled="isLastVisible(game.id)"
        :title="isLastVisible(game.id) ? tUI('settings.games.lastOne') : ''"
        @click="toggle(game.id, !isVisible(game.id))"
      >
        <img v-if="getGameIcon(game)" :src="getGameIcon(game)" @error="iconFailed(game)" class="game-icon" alt="" />
        <span class="game-name">{{ getGameName(game) }}</span>
        <Icon :name="isVisible(game.id) ? 'check' : 'eyeOff'" :size="14" :class="isVisible(game.id) ? 'game-on' : 'game-off'" />
      </button>
    </div>
    <p v-if="gameStore.visibleGames.length === 1" class="ui-desc games-last">
      <Icon name="info" :size="14" />
      {{ tUI('settings.games.lastOne') }}
    </p>
  </section>
</template>

<script setup>
import Icon from '@/components/common/Icon.vue';
import { useGameStore } from '@/store/game';
import { useLocale } from '@/composables/useLocale';
import { useGameSwitch } from '@/composables/useGameSwitch';
import { useGameIcon } from '@/composables/useGameIcon';

const gameStore = useGameStore();
const { tUI } = useLocale();
const { switchTo } = useGameSwitch();

const isVisible = (gameId) => !gameStore.hiddenGameIds.includes(gameId);
// The last shown game can't be hidden: the app always needs a current game.
const isLastVisible = (gameId) => isVisible(gameId) && gameStore.visibleGames.length === 1;

const getGameName = (game) => {
  const translated = tUI(`game.name.${game.id}`);
  return translated === `game.name.${game.id}` ? game.name : translated;
};

// no icon when the sheet has none or its host refuses it (see useGameIcon)
const { iconOf: getGameIcon, iconFailed } = useGameIcon();

async function toggle(gameId, visible) {
  if (!gameStore.setGameHidden(gameId, !visible)) return;
  // Hiding the game on screen moves the app to the first one still shown
  if (!visible && gameStore.currentGameId === gameId) {
    await switchTo(gameStore.visibleGames[0].id);
  }
}
</script>

<style scoped>
.games-desc {
  margin-bottom: 10px;
}

.games {
  gap: 8px;
}

/* .ui-chip.game: ui.css loads after the views, so a tie on specificity would go to it */
.ui-chip.game {
  height: 36px;
  padding: 0 12px;
  color: var(--ui-muted);
}

.ui-chip.game.has-icon {
  padding-left: 7px;
}

.ui-chip.game[aria-pressed="true"] {
  color: var(--ui-text);
}

/* the last shown game: still reads as shown, only the pointer says it can't change */
.ui-chip.game:disabled {
  cursor: not-allowed;
}

.game-icon {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 5px;
  object-fit: cover;
}

/* a hidden game's icon steps back with its name */
.game[aria-pressed="false"] img.game-icon {
  opacity: 0.55;
  filter: grayscale(0.6);
}

.game-on {
  color: var(--ui-accent);
}

.game-off {
  color: var(--ui-muted);
}

.games-last {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
}

@media (max-width: 700px) {
  .ui-chip.game {
    height: 44px;
    padding-right: 14px;
  }
}
</style>
