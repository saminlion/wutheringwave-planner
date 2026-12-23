<template>
  <!-- Floating bottom-right pill for Google Drive sync; hidden until the user links an account.
       Not in the header: its right side fills up as more games are added. -->
  <router-link
    v-if="state.connected"
    to="/settings"
    class="sync-pill"
    :class="`is-${view.kind}`"
    :title="view.label"
    :aria-label="view.label"
  >
    <Icon :name="view.icon" :size="16" class="sync-icon" />
    <span class="sync-text" aria-hidden="true">{{ view.short }}</span>
  </router-link>
</template>

<script setup>
import { computed } from 'vue';
import Icon from '@/components/common/Icon.vue';
import { syncState as state } from '@/services/cloudSync';
import { useLocale } from '@/composables/useLocale';

const { tUI, locale } = useLocale();

function since(iso) {
  if (!iso) return '';
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return ` · ${tUI('settings.sync.ind.justNow')}`;
  if (minutes < 60) return ` · ${tUI('settings.sync.ind.minAgo').replace('{n}', minutes)}`;
  return ` · ${new Date(iso).toLocaleString(locale.value)}`;
}

const item = (kind, icon, shortKey, label) => ({ kind, icon, short: tUI(`settings.sync.pill.${shortKey}`), label });

// Most urgent first: a state the user must act on outranks routine progress.
const view = computed(() => {
  if (state.status === 'conflict') return item('conflict', 'alert', 'conflict', tUI('settings.sync.ind.conflict'));
  if (!state.authorized) return item('signed-out', 'cloudOff', 'signedOut', tUI('settings.sync.ind.signedOut'));
  if (state.status === 'error') {
    return item('error', 'alert', 'error', tUI('settings.sync.ind.error').replace('{error}', state.error));
  }
  if (state.status === 'syncing') return item('syncing', 'refresh', 'syncing', tUI('settings.sync.ind.syncing'));
  if (state.pending) return item('pending', 'cloud', 'pending', tUI('settings.sync.ind.pending'));
  return item('synced', 'cloud', 'synced', tUI('settings.sync.ind.synced') + since(state.lastSyncedAt));
});
</script>

<style scoped>
.sync-pill {
  position: fixed;
  right: 16px;
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  /* Over page content, under the header (500) and the dialogs (1000+) */
  z-index: 400;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 12px 0 10px;
  border: 1px solid var(--ui-line-2);
  border-radius: 999px;
  background: var(--ui-raise);
  box-shadow: 0 4px 16px #0000002e;
  color: var(--ui-text-2);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  text-decoration: none;
}

.sync-pill:hover {
  border-color: var(--ui-accent);
  color: var(--ui-text);
  text-decoration: none;
}

.sync-pill:focus-visible {
  outline: 2px solid var(--ui-accent);
  outline-offset: 2px;
}

/* the icon carries the state: green = on Drive, amber = needs the user, red = failed */
.sync-icon {
  color: var(--ui-muted);
}

.is-synced .sync-icon {
  color: var(--ui-ok);
}

.is-conflict .sync-icon {
  color: var(--ui-warn-ink);
}

.is-conflict {
  border-color: var(--ui-warn-line);
}

.is-error .sync-icon {
  color: var(--ui-bad);
}

.is-error {
  border-color: var(--ui-bad);
}

.is-syncing .sync-icon {
  animation: sync-spin 1s linear infinite;
}

@keyframes sync-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .is-syncing .sync-icon {
    animation: none;
  }
}

@media (max-width: 700px) {
  .sync-pill {
    height: 44px;
    padding: 0 14px 0 12px;
  }
}
</style>
