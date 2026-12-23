<template>
  <div class="ui ui-page settings">
    <PageHead :title="tUI('nav.settings')">
      <span class="sub">{{ tUI('settings.data.description') }}</span>
    </PageHead>

    <!-- One grid, not columns of their own: the panels of a row start and end on the same lines.
         Columns: what the app shows · what the estimates use · the data. One column on a phone,
         in this order. -->
    <div class="settings-grid">
      <LanguageSelector class="s-lang" />
      <GameVisibility class="s-games" />
      <StaminaSetting v-if="hasStamina" class="s-stamina" />
      <FarmingStageSetting class="s-stage" />
      <CloudSync class="s-cloud" />
      <DataBackup class="s-backup" />
    </div>
  </div>
</template>

<script setup>
import PageHead from '@/components/common/PageHead.vue';
import DataBackup from '@/components/common/DataBackup.vue';
import CloudSync from '@/components/settings/CloudSync.vue';
import LanguageSelector from '@/components/settings/LanguageSelector.vue';
import GameVisibility from '@/components/settings/GameVisibility.vue';
import StaminaSetting from '@/components/settings/StaminaSetting.vue';
import FarmingStageSetting from '@/components/settings/FarmingStageSetting.vue';
import { computed } from 'vue';
import { useGameStore } from '@/store/game';
import { useLocale } from '@/composables/useLocale';

const { tUI } = useLocale();
const gameStore = useGameStore();
// Games with no stamina resource (config.stamina = null) have nothing to set
const hasStamina = computed(() => Boolean(gameStore.currentGame?.config?.stamina));
</script>

<style scoped>
.settings-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

@media (min-width: 901px) {
  .settings-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-areas: "lang stamina" "games stage" "cloud backup";
  }
  /* a game without farming stages: the games take that place too */
  .settings-grid:not(:has(> .s-stage)) { grid-template-areas: "lang stamina" "games games" "cloud backup"; }
  /* a game without stamina (it has no stages either) */
  .settings-grid:not(:has(> .s-stamina)) { grid-template-areas: "lang cloud" "games backup"; }
  .s-lang { grid-area: lang; }
  .s-games { grid-area: games; }
  .s-stamina { grid-area: stamina; }
  .s-stage { grid-area: stage; }
  .s-cloud { grid-area: cloud; }
  .s-backup { grid-area: backup; }
}

@media (min-width: 1300px) {
  .settings-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-template-areas: "lang stamina cloud" "games stage backup";
  }
  .settings-grid:not(:has(> .s-stage)) { grid-template-areas: "lang stamina cloud" "games games backup"; }
  .settings-grid:not(:has(> .s-stamina)) { grid-template-areas: "lang lang cloud" "games games backup"; }
}
</style>
