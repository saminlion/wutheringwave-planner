import tasks from './data/tasks.json';
import config, { wutheringWaveConfig } from './config';
import {
  characters as characterData,
  weapons as weaponData,
  materials as inventoryMaterials,
  costs as costData,
  events as eventData,
  boxes as boxData,
  tieredMaterials,
  tieredMaterialsByGameId,
} from './data';

// Game-specific components
import CharacterDialog from './components/CharacterDialog.vue';

// Game-specific material processor
import * as materialProcessor from './materialProcessor';

const dataCache = {
  characters: characterData,
  weapons: weaponData,
  materials: inventoryMaterials,
  costs: costData,
  events: eventData,
  tasks,
  boxes: boxData,
  tiers: tieredMaterials,
};

export const wutheringWavePlugin = {
  id: wutheringWaveConfig.id,
  name: wutheringWaveConfig.name,
  version: wutheringWaveConfig.version,
  config: wutheringWaveConfig,

  // Game-specific components
  components: {
    CharacterDialog,
  },

  // Game-specific material processor
  materialProcessor,

  async install() {
    return Promise.resolve();
  },
  async uninstall() {
    return Promise.resolve();
  },
  getData(type) {
    return dataCache[type] ?? null;
  },
};

export default wutheringWavePlugin;
export {
  config,
  wutheringWaveConfig,
  characterData,
  weaponData,
  inventoryMaterials,
  costData,
  eventData,
  tieredMaterials,
  tieredMaterialsByGameId,
};

