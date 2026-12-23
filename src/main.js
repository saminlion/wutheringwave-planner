import { createApp } from 'vue';
// Global CSS first: views and components load after it, so their own rules win a tie with ui.css
import 'vue3-toastify/dist/index.css';
import './style.css';
import './styles/ui.css';
import App from './App.vue';
import { createPinia } from 'pinia';
import Toast from 'vue3-toastify';
import router from './router';
import { setupGlobalErrorHandler } from './utils/errorHandler';
import LoadingSpinner from './components/common/LoadingSpinner.vue';

// Game plugins
import wutheringwavePlugin from './games/wutheringwave';
import endfieldPlugin from './games/endfield';
import gfl2Plugin from './games/gfl2';
import ntePlugin from './games/nte';
import mongilstardivePlugin from './games/mongilstardive';
import dnaPlugin from './games/dna';
import silverpalacePlugin from './games/silverpalace';
import { useGameRegistryStore } from './store/gameRegistry';
import { initCloudSync } from './services/cloudSync';
import { initImageCache } from './services/imageCache';
import { measureScrollbar } from './utils/scrollbar';
import { hideBrokenImages } from './utils/brokenImages';

const app = createApp(App);

// Global error handler
setupGlobalErrorHandler(app);

// Global components
app.component('LoadingSpinner', LoadingSpinner);

// State management
const pinia = createPinia();
app.use(pinia);

// Register games in the registry
const gameRegistry = useGameRegistryStore();
gameRegistry.registerGame(wutheringwavePlugin);
gameRegistry.registerGame(endfieldPlugin);
gameRegistry.registerGame(gfl2Plugin);
gameRegistry.registerGame(ntePlugin);
gameRegistry.registerGame(mongilstardivePlugin);
gameRegistry.registerGame(dnaPlugin);
gameRegistry.registerGame(silverpalacePlugin);
gameRegistry.hydrate(); // Restore last selected game

// Router
app.use(router);

// Toast notifications
app.use(Toast, {
    autoClose: 3000,
    position: 'bottom-left',
    pauseOnFocusLoss: false,
});

measureScrollbar(); // --ui-sbw, before the first paint
hideBrokenImages();
app.mount('#app');

// Google Drive sync — inert until the user signs in once in Settings
initCloudSync();

// Icons from the game CDNs: cached by a service worker, current game downloaded up front
initImageCache();
