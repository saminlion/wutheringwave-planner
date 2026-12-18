import { defineStore } from 'pinia';
import { useInventoryStore } from './inventory.js'; // Inventory Store 가져오기
import { useGameStore } from './game.js';
import { getGame } from '@/games';
import { getWeaponField } from '../services/weaponHelper.js';

/**
 * 現在のゲームのデータを取得するヘルパー
 */
const getGameData = (type) => {
  const gameStore = useGameStore();
  return gameStore.getData(type) || {};
};
import {
  calculateCharacterMaterials,
  calculateLevelMaterials,
  calculateSkillMaterials,
  calculatePassiveMaterials
} from '@/services/materialHelper/character';

import { calculateWeaponMaterials } from '@/services/materialHelper/weapon';

import { calculateMaterials } from '@/services/materialHelper/plannerCalc';
import logger from '@/utils/logger';
import errorHandler from '@/utils/errorHandler';

const GLOBAL_STORAGE_KEY = 'gameplanner';

const sameMaterials = (a = {}, b = {}) => {
  const keysA = Object.keys(a || {});
  const keysB = Object.keys(b || {});
  return keysA.length === keysB.length && keysA.every((key) => a[key] === b[key]);
};

export const usePlannerStore = defineStore('planner', {
  state: () => ({
    goals: [], // [{ name: 'CharacterName', type: 'character', materials: { mora: 100000, itemA: 20 } }]
    selectedCharacter: null, // 현재 선택된 캐릭터
    selectedWeapon: null,
    characterSettings: {}, // { characterId: { currentLevel, targetLevel, activeSkills, passiveSkills } }
    weaponSettings: {},
    materialsCache: {}, // 캐시된 재료 데이터
    currentGameId: 'wutheringwave', // 현재 선택된 게임 ID
  }),

  getters: {
    // 표시할 목표만 반환
    visibleGoals: (state) => state.goals.filter((goal) => !goal.isHidden),

    getMaterialNeeds: (state) => {
      const inventoryStore = useInventoryStore(); // Inventory Store 참조
      const inventory = inventoryStore.inventory;

      return state.goals.reduce((needs, goal) => {
        Object.entries(goal.materials).forEach(([material, quantity]) => {
          needs[material] = (needs[material] || 0) + quantity - (inventory[material] || 0);
        });
        return needs;
      }, {});
    },
  },
  actions: {
    getStorageKey(prefix, gameId) {
      if (!gameId) return null;
      if (!prefix) return `${GLOBAL_STORAGE_KEY}_goals_${gameId}`;

      return `${GLOBAL_STORAGE_KEY}_${prefix}_${gameId}`;
    },

    addGoal(goal) {
      const existingGoalIndex = this.goals.findIndex((g) => g.id === goal.id && g.type === goal.type);

      logger.debug('Check Goal:', goal);

      if (existingGoalIndex !== -1) {
        logger.debug(`Found existing goal with id: ${goal.id} and type: ${goal.type}`);
        // 기존 goal을 새로운 객체로 교체하여 반응성 트리거
        // isHidden은 기존 상태를 보존 (재계산/업데이트 시 숨김 해제 방지)
        this.goals[existingGoalIndex] = {
          ...this.goals[existingGoalIndex],
          materials: goal.materials,
        };
      } else {
        this.goals.push({ ...goal, isHidden: false });
      }

      this.saveGoals(this.currentGameId); // 저장
    },

    revealGoal(goalId, goalType) {
      this.goals = this.goals.map((g) =>
        g.id === goalId && g.type === goalType
          ? { ...g, isHidden: false }
          : g
      );
      this.saveGoals(this.currentGameId);
    },

    removeGoal(goalId, goalType) {
      this.goals = this.goals.filter((goal) => !(goal.id === goalId && goal.type === goalType));
      this.saveGoals(this.currentGameId);
    },

    hideGoal(goalId, goalType) {
      this.goals = this.goals.map((g) =>
        g.id === goalId && g.type === goalType
          ? { ...g, isHidden: true }
          : g
      );
      this.saveGoals(this.currentGameId);
    },

    moveGoalUp(goalId, goalType) {
      const idx = this.goals.findIndex((g) => g.id === goalId && g.type === goalType);
      if (idx <= 0) return;
      const newGoals = [...this.goals];
      [newGoals[idx - 1], newGoals[idx]] = [newGoals[idx], newGoals[idx - 1]];
      this.goals = newGoals;
      this.saveGoals(this.currentGameId);
    },

    moveGoalDown(goalId, goalType) {
      const idx = this.goals.findIndex((g) => g.id === goalId && g.type === goalType);
      if (idx === -1 || idx >= this.goals.length - 1) return;
      const newGoals = [...this.goals];
      [newGoals[idx], newGoals[idx + 1]] = [newGoals[idx + 1], newGoals[idx]];
      this.goals = newGoals;
      this.saveGoals(this.currentGameId);
    },

    moveGoalToIndex(fromIndex, toIndex) {
      if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
      if (fromIndex >= this.goals.length || toIndex >= this.goals.length) return;
      const newGoals = [...this.goals];
      const [moved] = newGoals.splice(fromIndex, 1);
      newGoals.splice(toIndex, 0, moved);
      this.goals = newGoals;
      this.saveGoals(this.currentGameId);
    },

    // 저장 부분
    async saveGoals(gameId) {
      if (!gameId) return;
      try {
        const storageKey = this.getStorageKey('goals', gameId);
        localStorage.setItem(storageKey, JSON.stringify(this.goals));
        logger.debug(`Goals saved for ${gameId}:`, this.goals);
      } catch (error) {
        errorHandler.handle(error, 'saveGoals');
      }
    },

    async loadGoals(gameId) {
      if (!gameId) return;
      try {
        const storageKey = this.getStorageKey('goals', gameId);
        const storedGoals = localStorage.getItem(storageKey);
        if (storedGoals) {
          this.goals = JSON.parse(storedGoals);
          logger.debug(`Goals loaded for ${gameId}:`, this.goals);
        } else {
          this.goals = [];
        }
      } catch (error) {
        errorHandler.handle(error, 'loadGoals');
        this.goals = [];
      }
    },

    saveSettings(gameId) {
      if (!gameId) return;
      const charStorageKey = this.getStorageKey('character', gameId);
      const weaponStorageKey = this.getStorageKey('weapon', gameId);

      localStorage.setItem(charStorageKey, JSON.stringify(this.characterSettings));
      localStorage.setItem(weaponStorageKey, JSON.stringify(this.weaponSettings));
    },

    loadSettings(gameId) {
      if (!gameId) return;
      const charStorageKey = this.getStorageKey('character', gameId);
      const weaponStorageKey = this.getStorageKey('weapon', gameId);

      const storedCharacterSettings = localStorage.getItem(charStorageKey);
      const storedWeaponSettings = localStorage.getItem(weaponStorageKey);

      this.characterSettings = storedCharacterSettings ? JSON.parse(storedCharacterSettings) : {};
      this.weaponSettings = storedWeaponSettings ? JSON.parse(storedWeaponSettings) : {};

      // A plugin may rewrite saved settings its data no longer supports (e.g. a level option
      // that was removed). Runs before recalculateGoals(), so goals see the fixed settings.
      const migrate = getGame(gameId)?.migrateSettings;
      if (migrate?.({ characterSettings: this.characterSettings, weaponSettings: this.weaponSettings })) {
        this.saveSettings(gameId);
      }
    },

    hydrate(gameId = null) {
      // gameStoreのcurrentGameIdを優先的に使用
      const gameStore = useGameStore();
      const targetGameId = gameId ?? gameStore.currentGameId ?? this.currentGameId;
      this.currentGameId = targetGameId;
      this.loadGoals(targetGameId);
      this.loadSettings(targetGameId);
      this.recalculateGoals();
    },

    /**
     * Re-derive every goal's materials from the game data that is loaded now.
     *
     * A goal stores the material ids it resolved to when it was saved. If the
     * sheet later fixes a missing or placeholder material, that snapshot keeps
     * pointing at the old id (or at nothing) until the goal is recomputed — so
     * this runs on every hydrate: boot, game switch, and cloud download.
     * Goals whose character/weapon or settings are gone are left untouched.
     */
    recalculateGoals() {
      let changed = false;
      this.goals = this.goals.map((goal) => {
        if (!this.canCalculate(goal)) return goal;
        try {
          const materials = this.calculateAllMaterials(goal.id, goal.type) || {};
          if (sameMaterials(goal.materials, materials)) return goal;
          changed = true;
          return { ...goal, materials };
        } catch (error) {
          logger.warn(`recalculateGoals - ${goal.type} ${goal.id} failed, kept as saved:`, error);
          return goal;
        }
      });
      if (changed) this.saveGoals(this.currentGameId);
    },

    canCalculate(goal) {
      const isCharacter = goal.type === 'character';
      const settings = isCharacter ? this.characterSettings[goal.id] : this.weaponSettings[goal.id];
      if (!settings) return false;
      const data = getGameData(isCharacter ? 'characters' : 'weapons');
      const exists = Object.values(data).some((item) => String(item.game_id) === String(goal.id));
      // Without a rarity the weapon calc returns {} — that would wipe the goal, not refresh it
      return exists && (isCharacter || !!getWeaponField(goal.id, 'rarity'));
    },

    calculateCharacterMaterials(characterId) {
      const settings = this.characterSettings[characterId];
      const characterData = getGameData('characters');
      // Compare as strings: goal ids round-tripped through localStorage or bound
      // from the DOM arrive as strings, and a strict miss here returns {} — which
      // recalculateAllGoals() treats as "nothing to update", silently preserving a
      // stale goal snapshot instead of recomputing it.
      const characterInfo = Object.values(characterData).find(
        (char) => String(char.game_id) === String(characterId),
      );
      if (!settings || !characterInfo) return {};

      const result = calculateCharacterMaterials(settings, characterInfo);
      this.materialsCache[characterId] = result;
      return result;
    },
    calculateWeaponMaterials(weaponId) {
      const settings = this.weaponSettings[weaponId];
      const weaponData = getGameData('weapons');
      const weaponInfo = Object.values(weaponData).find((w) => String(w.game_id) === String(weaponId));
      const rarity = getWeaponField(weaponId, 'rarity');

      logger.debug('calculateWeaponMaterials - settings:', settings);
      logger.debug('calculateWeaponMaterials - weaponInfo:', weaponInfo);
      logger.debug('calculateWeaponMaterials - rarity:', rarity);

      if (!settings || !weaponInfo || !rarity) {
        logger.warn('calculateWeaponMaterials - missing data:', { settings: !!settings, weaponInfo: !!weaponInfo, rarity });
        return {};
      }

      const result = calculateWeaponMaterials(settings, weaponInfo, rarity);
      logger.debug('calculateWeaponMaterials - result:', result);
      this.materialsCache[weaponId] = result;
      return result;
    },
    /**
     * The same materials as calculateAllMaterials, split by upgrade part
     * (`character.level` / `character.skill` / `character.passive` / `weapon.level`).
     * Substitutes may be limited to some parts (services/materialHelper/substitutes.js).
     */
    // Pure: called from computeds, so it must not touch materialsCache.
    calculateMaterialParts(id, type) {
      if (type === 'weapon') {
        const settings = this.weaponSettings[id];
        const weaponInfo = Object.values(getGameData('weapons')).find((w) => String(w.game_id) === String(id));
        const rarity = getWeaponField(id, 'rarity');
        if (!settings || !weaponInfo || !rarity) return {};
        return { 'weapon.level': calculateWeaponMaterials(settings, weaponInfo, rarity) || {} };
      }
      const settings = this.characterSettings[id];
      const characterInfo = Object.values(getGameData('characters')).find(
        (char) => String(char.game_id) === String(id),
      );
      if (!settings || !characterInfo) return {};
      return {
        'character.level': calculateLevelMaterials(settings, characterInfo) || {},
        'character.skill': calculateSkillMaterials(settings, characterInfo) || {},
        'character.passive': calculatePassiveMaterials(settings, characterInfo) || {},
      };
    },
    calculateAllMaterials(id, type) {
      if (type == "character") {
        return this.calculateCharacterMaterials(id);
      }

      else if (type == "weapon") {
        return this.calculateWeaponMaterials(id);
      }
    },
    selectCharacter(character) {
      this.selectedCharacter = character;
    },

    selectedWeapon(weapon) {
      this.selectedWeapon = weapon;
    },

    updateWeaponSettings(weaponId, updatedSettings) {
      // 전체 settings 객체를 새로운 객체로 교체하여 반응성 트리거
      this.weaponSettings = {
        ...this.weaponSettings,
        [weaponId]: {
          ...(this.weaponSettings[weaponId] || {}),
          ...updatedSettings,
        }
      };

      this.saveSettings(this.currentGameId);
    },

    updateCharacterSettings(characterId, updatedSettings) {
      // 전체 settings 객체를 새로운 객체로 교체하여 반응성 트리거
      this.characterSettings = {
        ...this.characterSettings,
        [characterId]: {
          ...(this.characterSettings[characterId] || {}),
          ...updatedSettings,
        }
      };
      this.saveSettings(this.currentGameId);
    },
  },
});
