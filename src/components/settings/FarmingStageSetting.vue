<template>
  <section v-if="rows.length > 0" class="ui-panel" aria-labelledby="settings-farming-stage">
    <div class="ui-panel-head">
      <Icon name="layers" :size="18" />
      <h2 id="settings-farming-stage">{{ tUI('settings.farming_stage') }}</h2>
    </div>
    <p class="ui-desc stage-desc">{{ tUI('settings.farming_stage.description') }}</p>
    <ul class="stage-rows">
      <li v-for="row in rows" :key="row.key" class="stage-row">
        <label :for="`stage-${row.key}`">{{ row.label }}</label>
        <select
          :id="`stage-${row.key}`"
          class="ui-select"
          :value="row.value"
          @change="(e) => userProfileStore.setDungeonLevel(row.key, Number(e.target.value))"
        >
          <option v-for="stage in row.options" :key="stage" :value="stage">
            {{ row.prefix }}{{ stage }}
          </option>
        </select>
      </li>
    </ul>
  </section>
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
import Icon from '@/components/common/Icon.vue';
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
.stage-desc {
  margin-bottom: 6px;
}

/* one row per content: its name on the left, the stage on the right */
.stage-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 48px;
  border-top: 1px solid var(--ui-line);
}

.stage-row:first-child {
  border-top: 0;
}

.stage-row label {
  min-width: 0;
  color: var(--ui-text);
  font-weight: 600;
}

.stage-row .ui-select {
  flex: none;
  min-width: 120px;
}
</style>
