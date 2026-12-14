<template>
  <div v-if="rows.length > 0" class="farming-stage-setting card">
    <div class="card-header">
      <span class="card-icon">🗺️</span>
      <h3>{{ tUI('settings.farming_stage') }}</h3>
    </div>
    <div class="card-content">
      <p class="setting-description">{{ tUI('settings.farming_stage.description') }}</p>
      <div v-for="row in rows" :key="row.key" class="stage-row">
        <label :for="`stage-${row.key}`">{{ row.label }}</label>
        <select
          :id="`stage-${row.key}`"
          :value="row.value"
          @change="(e) => userProfileStore.setDungeonLevel(row.key, Number(e.target.value))"
        >
          <option v-for="stage in row.options" :key="stage" :value="stage">
            {{ row.prefix }}{{ stage }}
          </option>
        </select>
      </div>
    </div>
  </div>
</template>

<script setup>
/**
 * Per-content farming stage / dungeon level. Two sources:
 * - games whose rates come from config.getDungeonRates (Endfield): one dungeon level,
 *   options from uiHandlers.getDungeonLevelOptions, stored under `forgery_skill`
 * - games whose FarmingRates tab has a `stage` column: one selector per content
 *   (src/services/farmingStages.js)
 * Both write userProfile.dungeonLevels, which FinalMaterialNeeds reads.
 */
import { computed } from 'vue';
import { useGameStore } from '@/store/game';
import { useUserProfileStore } from '@/store/userProfile';
import { useLocale } from '@/composables/useLocale';
import { stagedContents, selectedStage } from '@/services/farmingStages';

const gameStore = useGameStore();
const userProfileStore = useUserProfileStore();
const { tUI } = useLocale();

// tUI echoes the key back when there is no translation
const translated = (key, fallback) => {
  const text = tUI(key);
  return text === key ? fallback : text;
};

const rows = computed(() => {
  const config = gameStore.currentGame?.config;
  if (!config) return [];
  const levels = userProfileStore.dungeonLevels || {};
  const result = [];

  if (config.uiHandlers?.showDungeonLevelSelector) {
    const options = config.uiHandlers.getDungeonLevelOptions?.() || [1, 2, 3, 4, 5];
    result.push({
      key: 'forgery_skill',
      label: tUI('final.dungeon_level'),
      options,
      value: levels.forgery_skill ?? config.stamina?.defaultDungeonLevel ?? options[options.length - 1],
      prefix: 'Lv.',
    });
  }

  const farmingRates = config.stamina?.farmingRates || config.farmingRates || {};
  for (const content of stagedContents(farmingRates)) {
    const category = content.categories[0];
    result.push({
      key: content.key,
      label: content.content
        ? translated(`farming.content.${content.content}`, content.content)
        : translated(`category.${category}`, category),
      options: content.stages,
      value: selectedStage(category, farmingRates[category], levels),
      prefix: `${tUI('settings.farming_stage.stage')} `,
    });
  }
  return result;
});
</script>

<style scoped>
.farming-stage-setting {
  width: 100%;
  max-width: 480px;
  margin-bottom: 1rem;
}

.card {
  background: var(--bg-surface);
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
  overflow: hidden;
}

.card-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 1rem 1.25rem;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
}

.card-icon {
  font-size: 1.25rem;
}

.card-header h3 {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 600;
}

.card-content {
  padding: 1.25rem;
}

.setting-description {
  margin: 0 0 1rem;
  color: var(--text-muted);
  font-size: 0.9rem;
}

.stage-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.4rem 0;
}

.stage-row label {
  color: var(--text);
  font-weight: 600;
}

.stage-row select {
  padding: 0.45rem 0.75rem;
  border: 2px solid var(--border);
  border-radius: 8px;
  background: var(--input-bg);
  color: var(--text);
  font-size: 0.95rem;
  cursor: pointer;
}

.stage-row select:focus {
  outline: none;
  border-color: var(--primary);
}
</style>
