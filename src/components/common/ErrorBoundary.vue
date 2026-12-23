<template>
  <div v-if="error" class="ui error-boundary">
    <div class="ui-panel error-container" role="alert">
      <Icon name="alert" :size="40" class="error-icon" />
      <h2 class="error-title">{{ title || tUI('error.title') }}</h2>
      <p class="error-message">{{ message || tUI('error.message') }}</p>

      <div class="error-details" v-if="showDetails && errorDetails">
        <button type="button" class="ui-btn quiet toggle-btn" :aria-expanded="detailsExpanded" @click="toggleDetails">
          <Icon :name="detailsExpanded ? 'chevronUp' : 'chevronDown'" />
          {{ detailsExpanded ? tUI('error.hideDetails') : tUI('error.showDetails') }}
        </button>
        <div v-if="detailsExpanded" class="details-content">
          <pre>{{ errorDetails }}</pre>
        </div>
      </div>

      <div class="error-actions">
        <button type="button" class="ui-btn primary" @click="handleRetry">
          <Icon name="refresh" />
          {{ tUI('error.retry') }}
        </button>
        <button type="button" class="ui-btn" @click="handleReset">{{ tUI('error.reset') }}</button>
        <button v-if="showBackButton" type="button" class="ui-btn" @click="handleGoBack">
          <Icon name="arrowLeft" />
          {{ tUI('error.back') }}
        </button>
      </div>
    </div>
  </div>
  <slot v-else></slot>
</template>

<script setup>
import { ref, onErrorCaptured } from 'vue';
import { useRouter } from 'vue-router';
import Icon from '@/components/common/Icon.vue';
import { useLocale } from '@/composables/useLocale';
import logger from '@/utils/logger';
import errorHandler from '@/utils/errorHandler';

// title / message: blank = the translated default
const props = defineProps({
  title: {
    type: String,
    default: ''
  },
  message: {
    type: String,
    default: ''
  },
  showDetails: {
    type: Boolean,
    default: true
  },
  showBackButton: {
    type: Boolean,
    default: true
  },
  onRetry: {
    type: Function,
    default: null
  },
  onReset: {
    type: Function,
    default: null
  }
});

const emit = defineEmits(['error', 'retry', 'reset']);

const { tUI } = useLocale();
const router = useRouter();
const error = ref(null);
const errorDetails = ref('');
const detailsExpanded = ref(false);

onErrorCaptured((err, instance, info) => {
  error.value = err;
  errorDetails.value = `${err.message}\n\nComponent: ${instance?.$options?.name || 'Unknown'}\nInfo: ${info}\n\nStack:\n${err.stack}`;

  logger.error('Error captured in ErrorBoundary:', {
    error: err,
    component: instance?.$options?.name,
    info
  });

  errorHandler.handle(err, `ErrorBoundary - ${info}`);
  emit('error', err, instance, info);

  // true를 반환하여 에러 전파 중지
  return true;
});

const toggleDetails = () => {
  detailsExpanded.value = !detailsExpanded.value;
};

const handleRetry = async () => {
  if (props.onRetry) {
    try {
      await props.onRetry();
      error.value = null;
      errorDetails.value = '';
      detailsExpanded.value = false;
      emit('retry');
    } catch (err) {
      logger.error('Retry failed:', err);
    }
  } else {
    // 기본 동작: 페이지 새로고침
    window.location.reload();
  }
};

const handleReset = () => {
  if (props.onReset) {
    props.onReset();
  }
  error.value = null;
  errorDetails.value = '';
  detailsExpanded.value = false;
  emit('reset');
};

const handleGoBack = () => {
  router.back();
};
</script>

<style scoped>
.error-boundary {
  min-height: 400px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.error-container {
  max-width: 600px;
  width: 100%;
  padding: 28px 24px;
  text-align: center;
}

.error-icon {
  color: var(--ui-bad);
  margin-bottom: 12px;
}

.error-title {
  margin-bottom: 8px;
  font-size: 20px;
  font-weight: 700;
}

.error-message {
  margin-bottom: 20px;
  color: var(--ui-text-2);
}

.error-details {
  margin-bottom: 20px;
  text-align: left;
}

.toggle-btn {
  width: 100%;
}

.details-content {
  margin-top: 8px;
  padding: 12px;
  background: var(--ui-panel-2);
  border: 1px solid var(--ui-line);
  border-radius: 8px;
  max-height: 300px;
  overflow-y: auto;
}

.details-content pre {
  margin: 0;
  font-size: 12px;
  color: var(--ui-text);
  white-space: pre-wrap;
  word-break: break-word;
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
}

.error-actions {
  display: flex;
  gap: 8px;
  justify-content: center;
  flex-wrap: wrap;
}

@media (max-width: 700px) {
  .error-actions {
    flex-direction: column;
  }
}
</style>
