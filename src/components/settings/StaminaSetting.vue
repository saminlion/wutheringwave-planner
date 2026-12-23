<template>
  <section class="ui-panel" aria-labelledby="settings-stamina">
    <div class="ui-panel-head">
      <Icon name="zap" :size="18" />
      <h2 id="settings-stamina">{{ tUI('settings.stamina.title') }}</h2>
    </div>
    <p class="ui-desc stamina-desc">{{ fill('settings.stamina.description') }}</p>
    <label class="ui-label" for="settings-stamina-input">{{ fill('settings.stamina.label') }}</label>
    <div class="stamina-row">
      <input
        id="settings-stamina-input"
        type="number"
        inputmode="numeric"
        class="ui-input stamina-input num"
        :value="displayValue"
        :placeholder="String(defaultValue)"
        min="1"
        max="9999"
        aria-describedby="settings-stamina-hint"
        @input="onInput"
      />
      <span class="stamina-unit">{{ tUI('settings.stamina.perDay') }}</span>
      <button v-if="isCustom" type="button" class="ui-btn quiet" @click="reset">
        <Icon name="undo" />
        {{ tUI('settings.stamina.reset') }}
      </button>
    </div>
    <p id="settings-stamina-hint" class="ui-desc stamina-hint num">
      {{ (isCustom ? tUI('settings.stamina.default') : tUI('settings.stamina.usingDefault')).replace('{n}', defaultValue) }}
    </p>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import Icon from '@/components/common/Icon.vue';
import { useUserProfileStore } from '@/store/userProfile';
import { useGameStore } from '@/store/game';
import { useLocale } from '@/composables/useLocale';

const userProfileStore = useUserProfileStore();
const gameStore = useGameStore();
const { tUI, locale } = useLocale();

// The game's own word for it: the config's English one (Waveplates, Sanity…), in another language the
// sheet's `stamina.name` (플레이트), else that language's plain "stamina"
const staminaName = computed(() => (locale.value === 'en' ? userProfileStore.staminaName : tUI('stamina.name')));
const fill = (key) => tUI(key).replace('{name}', staminaName.value);

const defaultValue = computed(() => {
  return gameStore.currentGameConfig?.stamina?.dailyLimit ?? 240;
});

const isCustom = computed(() => {
  const custom = userProfileStore.currentProfile?.dailyStamina;
  return custom != null && custom > 0;
});

const displayValue = computed(() => {
  if (isCustom.value) {
    return userProfileStore.currentProfile.dailyStamina;
  }
  return '';
});

function onInput(event) {
  const val = parseInt(event.target.value, 10);
  if (!isNaN(val) && val > 0) {
    userProfileStore.setDailyStamina(val);
  } else if (event.target.value === '') {
    userProfileStore.setDailyStamina(null);
  }
}

function reset() {
  userProfileStore.setDailyStamina(null);
}
</script>

<style scoped>
.stamina-desc {
  margin-bottom: 12px;
}

.stamina-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.stamina-input {
  width: 120px;
}

/* the placeholder is the default: it must read as text, not as a hint at 2:1 */
.stamina-input::placeholder {
  color: var(--ui-muted);
  opacity: 1;
}

.stamina-unit {
  color: var(--ui-text-2);
}

.stamina-hint {
  margin-top: 6px;
}
</style>
