<template>
  <section class="ui-panel cloud-sync" aria-labelledby="settings-cloud-sync">
    <div class="ui-panel-head">
      <Icon :name="state.connected && state.authorized ? 'cloud' : 'cloudOff'" :size="18" />
      <h2 id="settings-cloud-sync">{{ tUI('settings.cloud_sync') }}</h2>
      <template v-if="state.connected">
        <span class="ui-spacer" />
        <span :class="['ui-badge', status.tone]" role="status">{{ status.label }}</span>
      </template>
    </div>

    <!-- Not linked -->
    <div v-if="!state.connected" class="sync-body">
      <p>{{ tUI('settings.sync.intro') }}</p>
      <p class="ui-desc">{{ tUI('settings.sync.privacy') }}</p>
      <div class="sync-actions">
        <!-- Google's sign-in button keeps its own mark on a neutral button (brand rules) -->
        <button type="button" class="ui-btn google-btn" @click="handleConnect" :disabled="loading">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          {{ tUI('settings.sync.signIn') }}
        </button>
      </div>
    </div>

    <!-- Linked -->
    <div v-else class="sync-body">
      <div class="user">
        <img
          v-if="state.user?.photo"
          :src="state.user.photo"
          alt=""
          class="user-avatar"
          referrerpolicy="no-referrer"
        />
        <span v-else class="user-avatar none"><Icon name="user" :size="18" /></span>
        <div class="user-details">
          <span class="user-name">{{ state.user?.name }}</span>
          <span class="user-email">{{ state.user?.email }}</span>
        </div>
        <button type="button" class="ui-btn danger" @click="handleDisconnect" :disabled="loading">
          {{ tUI('settings.sync.signOut') }}
        </button>
      </div>

      <dl class="sync-facts">
        <dt>{{ tUI('settings.sync.lastSynced') }}</dt>
        <dd class="num">{{ formatDate(state.lastSyncedAt) }}</dd>
      </dl>
      <p v-if="state.status === 'error'" class="sync-error">
        <Icon name="alert" />
        <span>{{ state.error }}</span>
      </p>

      <!-- Both sides changed since the last sync: the user picks, nothing is guessed -->
      <div v-if="state.status === 'conflict'" class="ui-note conflict">
        <p>{{ tUI('settings.sync.conflict') }}</p>
        <p class="num">{{ tUI('settings.sync.driveSaved').replace('{date}', formatDate(conflict?.cloudUpdatedAt)) }}</p>
        <div class="sync-actions">
          <button type="button" class="ui-btn" @click="handleResolve('cloud')" :disabled="loading">
            <Icon name="download" />
            {{ tUI('settings.sync.useDrive') }}
          </button>
          <button type="button" class="ui-btn" @click="handleResolve('local')" :disabled="loading">
            <Icon name="upload" />
            {{ tUI('settings.sync.keepDevice') }}
          </button>
        </div>
      </div>

      <div v-else class="sync-actions">
        <button
          v-if="!state.authorized"
          type="button"
          class="ui-btn primary"
          @click="handleConnect"
          :disabled="loading"
        >
          {{ tUI('settings.sync.signInAgain') }}
        </button>
        <button
          v-else
          type="button"
          class="ui-btn primary"
          @click="handleSync"
          :disabled="loading || state.status === 'syncing'"
        >
          <Icon name="refresh" :class="{ spinning: state.status === 'syncing' }" />
          {{ state.status === 'syncing' ? tUI('settings.sync.state.syncing') : tUI('settings.sync.syncNow') }}
        </button>
      </div>

      <p class="ui-desc">{{ tUI('settings.sync.auto') }}</p>
    </div>

    <p v-if="message" :class="['sync-message', messageType]" role="alert">
      <Icon :name="messageType === 'error' ? 'alert' : 'info'" />
      <span>{{ message }}</span>
    </p>
  </section>
</template>

<script setup>
import { ref, computed } from 'vue';
import Icon from '@/components/common/Icon.vue';
import {
  syncState as state,
  connect,
  disconnect,
  syncNow,
  resolveConflict,
  getConflictInfo,
} from '@/services/cloudSync';
import { useConfirm } from '@/composables/useConfirm';
import { useLocale } from '@/composables/useLocale';

const { confirmDialog } = useConfirm();
const { tUI, locale } = useLocale();

const loading = ref(false);
const message = ref('');
const messageType = ref('info');

// getConflictInfo() is plain data; re-read it whenever the status flips.
const conflict = computed(() => (state.status === 'conflict' ? getConflictInfo() : null));

// The badge in the head: green = up to date, amber = needs the user, red = failed
const status = computed(() => {
  if (!state.authorized) return { label: tUI('settings.sync.state.signedOut'), tone: 'warn' };
  if (state.status === 'conflict') return { label: tUI('settings.sync.state.conflict'), tone: 'warn' };
  if (state.status === 'error') return { label: tUI('settings.sync.state.error'), tone: 'bad' };
  if (state.status === 'syncing') return { label: tUI('settings.sync.state.syncing'), tone: '' };
  if (state.pending) return { label: tUI('settings.sync.state.pending'), tone: '' };
  return { label: tUI('settings.sync.state.idle'), tone: 'ok' };
});

async function run(task, failKey) {
  loading.value = true;
  message.value = '';
  try {
    await task();
  } catch (error) {
    showMessage(`${tUI(failKey)}: ${error.message}`, 'error');
  } finally {
    loading.value = false;
  }
}

const confirmOpts = (confirmKey, danger = false) => ({
  confirmText: tUI(confirmKey),
  cancelText: tUI('common.cancel'),
  danger,
});

// Navigates away to Google; the result comes back as ?cloudsync= on return.
const handleConnect = () => connect();
const handleSync = () => run(() => syncNow({ force: true }), 'settings.sync.failed');

async function handleDisconnect() {
  if (!(await confirmDialog(tUI('settings.sync.confirmSignOut'), confirmOpts('settings.sync.signOut')))) return;
  await run(disconnect, 'settings.sync.signOutFailed');
}

async function handleResolve(keep) {
  const text = keep === 'cloud'
    ? tUI('settings.sync.confirmUseDrive')
    : tUI('settings.sync.confirmKeepDevice');
  const button = keep === 'cloud' ? 'settings.sync.useDrive' : 'settings.sync.keepDevice';
  if (!(await confirmDialog(text, confirmOpts(button, true)))) return;
  await run(() => resolveConflict(keep), 'settings.sync.failed');
}

function showMessage(msg, type = 'info') {
  message.value = msg;
  messageType.value = type;
  setTimeout(() => {
    message.value = '';
  }, 5000);
}

function formatDate(date) {
  if (!date) return tUI('settings.sync.never');
  return new Date(date).toLocaleString(locale.value);
}
</script>

<style scoped>
.sync-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sync-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.user {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  background: var(--ui-panel-2);
  border: 1px solid var(--ui-line);
  border-radius: 10px;
}

.user-avatar {
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: 50%;
}

.user-avatar.none {
  display: grid;
  place-items: center;
  background: var(--ui-panel);
  color: var(--ui-muted);
}

.user-details {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.user-name {
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-email {
  color: var(--ui-muted);
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sync-facts {
  display: flex;
  gap: 8px;
  margin: 0;
  font-size: 13px;
}

.sync-facts dt {
  color: var(--ui-muted);
}

.sync-facts dd {
  margin: 0;
  color: var(--ui-text-2);
}

.sync-error,
.sync-message {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 13px;
}

.sync-error .ic,
.sync-message .ic {
  margin-top: 2px;
}

.sync-error,
.sync-message.error {
  color: var(--ui-bad);
}

.sync-message {
  margin-top: 10px;
  color: var(--ui-text-2);
}

.conflict {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.conflict .sync-actions {
  margin-top: 4px;
}

.spinning {
  animation: sync-spin 1s linear infinite;
}

@keyframes sync-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .spinning {
    animation: none;
  }
}
</style>
