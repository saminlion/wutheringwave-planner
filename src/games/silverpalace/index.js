/**
 * Silver Palace Game Plugin Entry Point
 */
import tasks from './data/tasks.json';
import config from './config.js';
import {
  characters,
  weapons,
  materials,
  costs,
  events,
  boxes,
  tieredMaterials,
  tieredMaterialsByGameId,
} from './data/index.js';

import CharacterDialog from './components/CharacterDialog.vue';
import * as materialProcessor from './materialProcessor.js';

const dataCache = {
  tasks,
  characters,
  weapons,
  materials,
  costs,
  events,
  boxes,
  tiers: tieredMaterials,
};

const silverPalacePlugin = {
  id: 'silverpalace',
  name: 'Silver Palace',
  displayName: 'Silver Palace',
  version: '1.0.0',

  config,

  components: {
    CharacterDialog,
  },

  materialProcessor,

  materials: {
    database: materials,
    tiers: tieredMaterials,
    tiersByGameId: tieredMaterialsByGameId,
    synthesis: {
      ratio: 3,
      tierLevels: 4,
      supportsDecomposition: false,
    },
  },
  costs,
  data: {
    characters,
    weapons,
  },

  async install() {
    return Promise.resolve();
  },
  async uninstall() {
    return Promise.resolve();
  },
  getData(type) {
    return dataCache[type] ?? null;
  },

  /**
   * Motives once offered "80A" (a 7th break the game does not have). A weapon saved at
   * 80A — the MAX button picked it — would match no cost row and lose its whole level
   * plan, so it is read as 80. Returns true when something changed (the store re-saves).
   */
  migrateSettings({ weaponSettings }) {
    let changed = false;
    for (const settings of Object.values(weaponSettings || {})) {
      for (const key of ['currentLevel', 'targetLevel']) {
        if (settings?.[key] === '80A') {
          settings[key] = '80';
          changed = true;
        }
      }
    }
    return changed;
  },
};

export default silverPalacePlugin;
