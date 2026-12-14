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
 * Breaks happen at 20/30/40/50/60/70; a Motive also has a 7th break at Lv80
 * (Unrevealed Record), offered as "80A".
 *
 * `stamina: null` — the stamina name and daily cap are not confirmed yet, so the
 * stamina/days summary stays hidden; run counts still use `farmingRates`
 * (the sheet's FarmingRates tab, 30 stamina per run).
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
    // 80A = the Motive's 7th break. Motives flagged `no_break7` have none; the
    // processor charges them nothing for it.
    weaponLevelItems: levelItems([
      { value: '80', label: 'Level 80' },
      { value: '80A', label: 'Level 80 Break 7' },
    ]),
    // Four Methods, Lv1 → 10, one shared cost table (costs.character.skill)
    characterActiveSkills: [
      { label: 'Basic Attack', model_value: 'basic_attack' },
      { label: 'Skill', model_value: 'skill' },
      { label: 'Ultimate', model_value: 'ultimate' },
      { label: 'Tactical Assault', model_value: 'tactical_assault' },
    ],
    // One-time unlocks (0 → 1). model_value must start with "passive_": the engine
    // then charges costs.character.passive[model_value] once.
    characterPassiveSkills: [
      { label: 'Passive', model_value: 'passive_1', min: 0, max: 1 },
      ...Array.from({ length: 12 }, (_, i) => ({
        label: `Stat Node ${i + 1}`,
        model_value: `passive_node_${i + 1}`,
        min: 0,
        max: 1,
      })),
    ],
  },

  stamina: null,

  farmingRates,

  materials: {
    database: materials,
    tiers: tieredMaterials,
    tiersByGameId: tieredMaterialsByGameId,
    // Synthesis not confirmed; tieredMaterials is empty so nothing is synthesized.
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
