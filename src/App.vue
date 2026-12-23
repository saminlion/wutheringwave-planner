<template>
  <!-- index.html mounts this into #app: no second id="app" (its padding used to apply twice) -->
  <div class="app-shell">
    <!-- one row on a desktop: title and pages on the left, games and theme on the right -->
    <header>
      <div class="header-content">
        <span class="app-title">{{ tUI('app.title') }}</span>
        <nav :aria-label="tUI('nav.label')">
          <router-link v-for="p in pages" :key="p.to" :to="p.to">{{ tUI(p.label) }}</router-link>
        </nav>
        <span class="header-spacer" />
        <GameSelector compact @gameChanged="onGameChanged" />
        <button class="theme-toggle" @click="toggleTheme" :title="themeLabel" :aria-label="themeLabel">
          <Icon :name="theme === 'light' ? 'sun' : theme === 'dark' ? 'moon' : 'monitor'" :size="18" />
        </button>
      </div>
    </header>
    <main>
      <router-view />
    </main>
    <ConfirmDialog />
    <StockSaveBar />
    <SyncIndicator />
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import { usePlannerStore } from './store/planner.js';
import { useInventoryStore } from './store/inventory.js';
import { useGameStore } from './store/game.js';
import { useUserProfileStore } from './store/userProfile.js';
import { useLocale } from '@/composables/useLocale';
import { useTheme } from '@/composables/useTheme';
import GameSelector from './components/common/GameSelector.vue';
import ConfirmDialog from './components/common/ConfirmDialog.vue';
import StockSaveBar from './components/common/StockSaveBar.vue';
import SyncIndicator from './components/common/SyncIndicator.vue';
import Icon from './components/common/Icon.vue';
import logger from '@/utils/logger';

const plannerStore = usePlannerStore();
const inventoryStore = useInventoryStore();
const gameStore = useGameStore();
const userProfileStore = useUserProfileStore();
const { initLocale, loadGameLocales, tUI } = useLocale();
const { theme, toggleTheme, initTheme } = useTheme();

const themeLabel = computed(() => tUI(`settings.theme.${theme.value}`));
const pages = [
  { to: '/', label: 'nav.home' },
  { to: '/timeline', label: 'nav.timeline' },
  { to: '/planner', label: 'nav.planner' },
  { to: '/inventory', label: 'nav.inventory' },
  { to: '/character', label: 'nav.character' },
  { to: '/weapon', label: 'nav.weapon' },
  { to: '/settings', label: 'nav.settings' },
];

// Phone: the pages and the games are rows that scroll sideways — keep the current one in sight
const route = useRoute();
const showCurrent = () => nextTick(() => {
  document.querySelectorAll('.app-shell nav a.router-link-exact-active, .app-shell .game-tab.active').forEach((el) => {
    const row = el.parentElement;
    if (row && row.scrollWidth > row.clientWidth) row.scrollLeft = el.offsetLeft - row.offsetLeft - (row.clientWidth - el.offsetWidth) / 2;
  });
});
watch(() => [route.path, gameStore.currentGameId], showCurrent, { flush: 'post' });

// Before any page is set up. It used to wait for the locale files: a number entered until then had no
// game to be saved under, and was replaced by the load that followed.
plannerStore.hydrate();
inventoryStore.hydrate(gameStore.currentGameId);
userProfileStore.hydrate(gameStore.currentGameId);

const onGameChanged = (gameId) => {
  logger.debug(`[App] Game changed to: ${gameId}`);
};

onMounted(async () => {
  initTheme();

  const allGameIds = gameStore.enabledGames.map(g => g.id);
  await initLocale(allGameIds);

  const gameId = gameStore.currentGameId || 'wutheringwave';
  await loadGameLocales(gameId);
  showCurrent();

  logger.debug(`[App] Data loaded for game: ${gameId}`);
});
</script>

<style>
#app {
  font-family: Inter, system-ui, Avenir, Helvetica, Arial, sans-serif;
  color: var(--ui-text);
  margin-top: 0;
  min-height: 100vh;
  background-color: var(--ui-bg);
}

/* The band runs the window's full width (out of #app's 1rem 2rem padding); what stands in it lines up
   with the pages' content (48px at a desktop). */
header {
  position: sticky;
  top: 0;
  /* Above every page's own layering, below the dialogs (1000+) that cover it on purpose. */
  z-index: 500;
  margin: -1rem -2rem 0;
  padding: 0 calc(2rem + 16px);
  background-color: var(--ui-header);
  border-bottom: 1px solid var(--ui-line);
}
.header-content {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  min-height: 52px;
  padding: 8px 0;
}
.app-title {
  margin-right: 8px;
  font-size: 16px;
  font-weight: 700;
  color: var(--ui-text);
  white-space: nowrap;
}
header .header-spacer { flex: 1; }
nav { display: flex; align-items: center; gap: 2px; }
nav a {
  display: inline-flex;
  align-items: center;
  height: 36px;
  padding: 0 10px;
  border-radius: 8px;
  color: var(--ui-text-2);
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}
nav a:hover { color: var(--ui-text); background: var(--ui-panel-2); opacity: 1; }
/* the page you are on: gold underline (the accent means "selected") */
nav a.router-link-exact-active { color: var(--ui-text); box-shadow: inset 0 -2px 0 var(--ui-accent-fill); border-radius: 8px 8px 0 0; }
nav a:focus-visible, .theme-toggle:focus-visible { outline: 2px solid var(--ui-accent); outline-offset: 1px; }
.theme-toggle {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid var(--ui-line-2);
  border-radius: 8px;
  background: var(--ui-panel);
  color: var(--ui-text-2);
  cursor: pointer;
  flex-shrink: 0;
}
.theme-toggle:hover { border-color: var(--ui-accent); color: var(--ui-text); }

main {
  /* 1200px 캡 제거 — 넓은 화면에서 양옆 여백 낭비를 없애고 가로를 꽉 채움 */
  padding: 16px;
}

/* Phone: the header scrolls away with the page and takes three short rows — title + theme,
   the game tabs, the pages — each scrolling sideways instead of wrapping into a tall column.
   (`.header-content` in the tab selectors outranks GameSelector's scoped `.game-tabs[data-v]`.) */
@media (max-width: 700px) {
  body #app { padding: 0; }
  header { position: static; margin: 0; padding: 0 12px; }
  .header-content { gap: 6px 8px; padding: 6px 0 0; }
  .app-title { order: 1; }
  header .header-spacer { order: 2; }
  .theme-toggle { order: 3; width: 44px; height: 44px; }
  header .header-content .game-tabs { order: 4; flex: 1 1 100%; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  header .header-content .game-tab { flex: none; min-height: 44px; }
  /* the seven pages fit a 360px screen, first and last name on the page's own edges; longer names (English) scroll */
  nav { order: 5; flex: 1 1 100%; justify-content: space-between; gap: 0; margin: 0 -6px; overflow-x: auto; scrollbar-width: none; }
  nav a { flex: none; height: 44px; padding: 0 6px; }
  main { padding: 12px; }
}
</style>
