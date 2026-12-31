import rawMaterials from './materials.json';

export { default as characters } from './character.json';
export { default as weapons } from './weapon.json';
// NTE EXP and common material tiers start at green. Keep the original tier for calculations.
const tierRarity = item => ({ 1: 2, 2: 3, 3: 4 })[item.tier];
function withRarity(items, fallback) {
  return Object.fromEntries(Object.entries(items).map(([key, item]) => [
    key, { ...item, rarity: item.rarity ?? fallback(item) },
  ]));
}

export const materials = {
  ...rawMaterials,
  player_exp: withRarity(rawMaterials.player_exp, tierRarity),
  weapon_exp: withRarity(rawMaterials.weapon_exp, tierRarity),
  common: withRarity(rawMaterials.common, tierRarity),
  boss: withRarity(rawMaterials.boss, () => 4),
  weeklyBoss: withRarity(rawMaterials.weeklyBoss, () => 5),
};

export { default as costs } from './costs.json';
export { default as events } from './events.json';
export { default as boxes } from './boxes.json';
export { default as farmingRates } from './farmingRates.json';
export { tieredMaterials, tieredMaterialsByGameId } from './tiers.js';
