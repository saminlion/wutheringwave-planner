<template>
  <section class="ui-panel data-backup" aria-labelledby="settings-backup">
    <div class="ui-panel-head">
      <Icon name="archive" :size="18" />
      <h2 id="settings-backup">{{ tUI('settings.backup.title') }}</h2>
    </div>

    <div v-if="storageInfo" class="storage">
      <div class="storage-line">
        <span class="storage-label">{{ tUI('settings.backup.storage') }}</span>
        <span class="num">{{ storageInfo.gameplannerMB }} MB / {{ storageInfo.totalMB }} MB · {{ storageInfo.percentage.toFixed(1) }}%</span>
      </div>
      <div
        class="storage-bar"
        role="progressbar"
        :aria-label="tUI('settings.backup.storage')"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="Math.round(storageInfo.percentage)"
      >
        <div
          class="storage-fill"
          :class="{ warning: storageInfo.percentage > 80, danger: storageInfo.percentage > 90 }"
          :style="{ width: `${Math.min(storageInfo.percentage, 100)}%` }"
        />
      </div>
    </div>

    <!-- one row per action: what it does on the left, the button on the right -->
    <ul class="actions">
      <li class="action">
        <p class="action-desc">{{ tUI('settings.backup.downloadDesc') }}</p>
        <button type="button" class="ui-btn" :disabled="isProcessing" @click="handleBackup">
          <Icon name="download" />
          {{ isProcessing ? tUI('settings.backup.working') : tUI('settings.backup.download') }}
        </button>
      </li>
      <li class="action">
        <p class="action-desc">{{ tUI('settings.backup.restoreDesc') }}</p>
        <!-- a real button (a styled <label> can't be reached with Tab) that opens the file picker -->
        <button type="button" class="ui-btn" :disabled="isProcessing" @click="fileInput?.click()">
          <Icon name="upload" />
          {{ isProcessing ? tUI('settings.backup.working') : tUI('settings.backup.restore') }}
        </button>
        <input
          ref="fileInput"
          type="file"
          accept=".json"
          hidden
          :disabled="isProcessing"
          @change="handleRestore"
        />
      </li>
      <li class="action">
        <p class="action-desc">{{ tUI('settings.backup.clearDesc') }}</p>
        <button type="button" class="ui-btn danger" :disabled="isProcessing" @click="handleClear">
          <Icon name="trash" />
          {{ isProcessing ? tUI('settings.backup.working') : tUI('settings.backup.clear') }}
        </button>
      </li>
    </ul>
  </section>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { toast } from 'vue3-toastify';
import Icon from '@/components/common/Icon.vue';
import storage from '@/utils/storage';
import { useConfirm } from '@/composables/useConfirm';
import { useLocale } from '@/composables/useLocale';
import logger from '@/utils/logger';

const { confirmDialog } = useConfirm();
const { tUI } = useLocale();

const storageInfo = ref(null);
const isProcessing = ref(false);
const fileInput = ref(null);

const dangerConfirm = (confirmKey) => ({
  confirmText: tUI(confirmKey),
  cancelText: tUI('common.cancel'),
  danger: true,
});

const loadStorageInfo = () => {
  storageInfo.value = storage.getStorageInfo();
};

const handleBackup = async () => {
  isProcessing.value = true;
  try {
    const success = storage.backupData();
    if (success) {
      toast.success(tUI('settings.backup.downloaded'));
      logger.info('Data backup created');
    } else {
      toast.error(tUI('settings.backup.downloadFailed'));
    }
  } catch (error) {
    toast.error(tUI('settings.backup.downloadFailed'));
    logger.error('Backup error:', error);
  } finally {
    isProcessing.value = false;
  }
};

const handleRestore = async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  if (!(await confirmDialog(tUI('settings.backup.confirmRestore'), dangerConfirm('settings.backup.restore')))) {
    event.target.value = '';
    return;
  }

  isProcessing.value = true;
  try {
    const success = await storage.restoreData(file);
    if (success) {
      toast.success(tUI('settings.backup.restored'));
      logger.info('Data restored from backup');
      setTimeout(() => {
        window.location.reload();
      }, 1500);
    } else {
      toast.error(tUI('settings.backup.restoreFailed'));
    }
  } catch (error) {
    toast.error(tUI('settings.backup.restoreFailed'));
    logger.error('Restore error:', error);
  } finally {
    isProcessing.value = false;
    event.target.value = '';
  }
};

const handleClear = async () => {
  if (!(await confirmDialog(tUI('settings.backup.confirmClear'), dangerConfirm('settings.backup.clear')))) {
    return;
  }

  if (!(await confirmDialog(tUI('settings.backup.confirmClear2'), dangerConfirm('settings.backup.clear')))) {
    return;
  }

  isProcessing.value = true;
  try {
    const success = storage.clearStorage();
    if (success) {
      toast.success(tUI('settings.backup.cleared'));
      logger.info('All data cleared');
      setTimeout(() => {
        window.location.reload();
      }, 1500);
    } else {
      toast.error(tUI('settings.backup.clearFailed'));
    }
  } catch (error) {
    toast.error(tUI('settings.backup.clearFailed'));
    logger.error('Clear error:', error);
  } finally {
    isProcessing.value = false;
  }
};

onMounted(() => {
  loadStorageInfo();
});
</script>

<style scoped>
.storage {
  margin-bottom: 4px;
}

.storage-line {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 13px;
  color: var(--ui-text-2);
}

.storage-label {
  color: var(--ui-muted);
  font-weight: 600;
}

.storage-bar {
  height: 6px;
  background: var(--ui-band);
  border-radius: 3px;
  overflow: hidden;
}

.storage-fill {
  height: 100%;
  background: var(--ui-ok-bar);
  transition: width 0.3s ease, background-color 0.3s ease;
}

.storage-fill.warning {
  background: var(--ui-warn-line);
}

.storage-fill.danger {
  background: var(--ui-bad);
}

.action {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 56px;
  padding: 10px 0;
  border-top: 1px solid var(--ui-line);
}

.action:first-child {
  margin-top: 12px;
}

.action:last-child {
  padding-bottom: 0;
}

.action-desc {
  min-width: 0;
  color: var(--ui-text-2);
  font-size: 13px;
}

.action .ui-btn {
  flex: none;
  min-width: 150px;
}

@media (max-width: 700px) {
  .action {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }

  .action .ui-btn {
    width: 100%;
  }
}
</style>
