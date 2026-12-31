import rawMaterials from './materials.json';

export { default as characters } from './character.json';
export { default as weapons } from './weapon.json';
// NTE EXP tiers start at green. Keep the original tier for calculations.
const expRarity = { 1: 2, 2: 3, 3: 4 };
function expItems(items) {
  return Object.fromEntries(Object.entries(items).map(([key, item]) => [
    key, { ...item, rarity: item.rarity ?? expRarity[item.tier] },
  ]));
}

export const materials = {
  ...rawMaterials,
  player_exp: expItems(rawMaterials.player_exp),
  weapon_exp: expItems(rawMaterials.weapon_exp),
};

export { default as costs } from './costs.json';
export { default as events } from './events.json';
export { default as boxes } from './boxes.json';
export { default as farmingRates } from './farmingRates.json';
export { tieredMaterials, tieredMaterialsByGameId } from './tiers.js';
