<template>
  <section class="ui-panel" aria-labelledby="settings-language">
    <div class="ui-panel-head">
      <Icon name="globe" :size="18" />
      <h2 id="settings-language">{{ tUI('settings.language') }}</h2>
    </div>
    <div class="ui-seg lang-seg" role="group" :aria-label="tUI('settings.language')">
      <button
        v-for="lang in supportedLocales"
        :key="lang.code"
        type="button"
        :lang="lang.code"
        :aria-pressed="locale === lang.code"
        @click="changeLanguage(lang.code)"
      >
        {{ lang.name }}
      </button>
    </div>
  </section>
</template>

<script setup>
import Icon from '@/components/common/Icon.vue';
import { useLocale } from '@/composables/useLocale';

const { locale, supportedLocales, setLocale, tUI } = useLocale();

const changeLanguage = async (langCode) => {
  await setLocale(langCode);
};
</script>

<style scoped>
.lang-seg {
  display: flex;
}

.lang-seg button {
  flex: 1;
  justify-content: center;
}
</style>
