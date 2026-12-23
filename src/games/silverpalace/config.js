import {
  characters,
  weapons,
  materials,
  costs,
  farmingRates,
  tieredMaterials,
  tieredMaterialsByGameId,
} from './data';

/**
 * Silver Palace plugin config.
 *
 * Planner terms → game terms: level = Insight, ascension = Potential Break,
 * skills = Methods, weapon = Motive, weapon_type = Identity.
 *
 * Costs come from the game data (v1.0.0.17) via LocalOnly/silverpalace/gen_costs.py.
 * Breaks happen at 20/30/40/50/60/70; characters and Motives both end at Lv80. (The game
 * data lists a 7th Motive break at 80 with an Unrevealed Record; it is not in the game.)
 *
 * Stamina is Vitality, 240 a day. Farming rates come from the sheet's FarmingRates tab
 * (per-stage rows; the player picks a stage per content in Settings).
 */
const LEVEL_STEPS = [20, 30, 40, 50, 60, 70];

const levelItems = (top) => [
  { value: '1', label: 'Level 1' },
  ...LEVEL_STEPS.flatMap((lv) => [
    { value: String(lv), label: `Level ${lv}` },
    { value: `${lv}A`, label: `Level ${lv} Ascended` },
  ]),
  ...top,
];

export const silverPalaceConfig = {
  id: 'silverpalace',
  name: 'Silver Palace',
  shortName: 'SP',
  version: '1.0.0',

  themeColors: {
    rarity: {
      3: '#3b82f680',
      4: '#6B60B5',
      5: '#C88844',
    },
    element: {
      ignis: '#FF7A4A',
      glacies: '#5DC2F2',
      fulmen: '#F5CF45',
      gravitas: '#A57BFF',
      radiatio: '#5CD08A',
      alba: '#ECE6D8',
      ferrugo: '#C98A55',
    },
  },

  filters: {
    elements: [
      { value: 'all', label: 'All' },
      { value: 'ignis', label: 'Ignis' },
      { value: 'glacies', label: 'Glacies' },
      { value: 'fulmen', label: 'Fulmen' },
      { value: 'gravitas', label: 'Gravitas' },
      { value: 'radiatio', label: 'Radiatio' },
      { value: 'alba', label: 'Alba' },
      { value: 'ferrugo', label: 'Ferrugo' },
    ],
    // Identities — the sheet's Characters.weapon_type / Weapons.Type values
    weaponTypes: [
      { value: 'all', label: 'All' },
      { value: 'hero', label: 'Hero' },
      { value: 'guardian', label: 'Guardian' },
      { value: 'outlaw', label: 'Outlaw' },
      { value: 'victim', label: 'Victim' },
      { value: 'saviour', label: 'Saviour' },
      { value: 'witness', label: 'Witness' },
    ],
    characterRarities: [
      { value: 'all', label: 'All' },
      { value: '4', label: '4' },
      { value: '5', label: '5' },
    ],
    weaponRarities: [
      { value: 'all', label: 'All' },
      { value: '3', label: '3' },
      { value: '4', label: '4' },
      { value: '5', label: '5' },
    ],
  },

  formFields: {
    characterLevelItems: levelItems([{ value: '80', label: 'Level 80' }]),
    weaponLevelItems: levelItems([{ value: '80', label: 'Level 80' }]),
    // Four Methods, Lv1 → 10, one shared cost table (costs.character.skill)
    // Left to right as the game draws the skill tree. `nodeChain` = the stat nodes stacked above
    // that skill, bottom first. passive_node_N is numbered by unlock level (Lv1, 10, 20 … 80), not by
    // position; the game data (hideoutgacha v1.0.0.17, LocalOnly/silverpalace/DATA, `stats[].parent`,
    // same for all 21 characters) hangs them as 1→6, 2→7→11, 3→8, 4→9→12 and passive 5→10.
    characterActiveSkills: [
      { label: 'Basic Attack', model_value: 'basic_attack', nodeChain: ['passive_node_1', 'passive_node_6'] },
      { label: 'Skill', model_value: 'skill', nodeChain: ['passive_node_2', 'passive_node_7', 'passive_node_11'] },
      { label: 'Ultimate', model_value: 'ultimate', nodeChain: ['passive_node_3', 'passive_node_8'] },
      { label: 'Tactical Assault', model_value: 'tactical_assault', nodeChain: ['passive_node_4', 'passive_node_9', 'passive_node_12'] },
    ],
    // One-time unlocks (0 → 1). model_value must start with "passive_": the engine
    // then charges costs.character.passive[model_value] once.
    characterPassiveSkills: [
      { label: 'Passive', model_value: 'passive_1', min: 0, max: 1, nodeChain: ['passive_node_5', 'passive_node_10'] },
      ...Array.from({ length: 12 }, (_, i) => ({
        label: `Stat Node ${i + 1}`,
        model_value: `passive_node_${i + 1}`,
        min: 0,
        max: 1,
      })),
    ],
  },

  stamina: {
    name: 'Vitality',
    dailyLimit: 240,
    farmingRates,
  },

  materials: {
    database: materials,
    tiers: tieredMaterials,
    tiersByGameId: tieredMaterialsByGameId,
    // Confirmed 2026-12-17: common + forgery craft up 3:1, no decomposition.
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

  uiHandlers: {
    showDungeonLevelSelector: false,
    getDungeonLevelOptions() {
      return [];
    },
    useTierSeparatedEstimates() {
      return false;
    },
    useDynamicFarmingRates: false,
  },

  createCharacterInitialSettings() {
    const activeSkillsSettings = this.formFields.characterActiveSkills.reduce((acc, skill) => {
      acc[`${skill.model_value}_current_level`] = 1;
      acc[`${skill.model_value}_target_level`] = 1;
      return acc;
    }, {});

    const passiveSkillsSettings = this.formFields.characterPassiveSkills.reduce((acc, skill) => {
      acc[`${skill.model_value}_current_level`] = skill.min ?? 0;
      acc[`${skill.model_value}_target_level`] = skill.min ?? 0;
      return acc;
    }, {});

    return {
      currentLevel: '1',
      targetLevel: '1',
      activeSkills: activeSkillsSettings,
      passiveSkills: passiveSkillsSettings,
    };
  },
};

export default silverPalaceConfig;
