<template>
  <div class="ui ui-page settings">
    <PageHead :title="tUI('nav.settings')">
      <span class="sub">{{ tUI('settings.data.description') }}</span>
    </PageHead>

    <!-- Three stacks across the full width: what the app shows · what the estimates use · the data.
         One column on a phone, in the same order. -->
    <div class="ui-grid settings-grid">
      <div class="settings-stack">
        <LanguageSelector />
        <GameVisibility />
      </div>
      <!-- Hidden when the game has neither a stamina resource nor farming stages (:empty sees
           only the v-if comments then) -->
      <div class="settings-stack">
        <StaminaSetting v-if="hasStamina" />
        <FarmingStageSetting />
      </div>
      <div class="settings-stack">
        <CloudSync />
        <DataBackup />
      </div>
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
.settings-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.settings-stack:empty {
  display: none;
}

</style>
