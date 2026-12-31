import rawMaterials from './materials.json';

export { default as characters } from './character.json';
export { default as weapons } from './weapon.json';

// NTE tier 1 starts at green in every category. Preserve tier for crafting.
const rarityByTier = { 1: 2, 2: 3, 3: 4, 4: 5 };
function withRarity(items) {
  return Object.fromEntries(Object.entries(items).map(([key, item]) => [
    key, { ...item, rarity: item.rarity ?? rarityByTier[item.tier] },
  ]));
}

export const materials = Object.fromEntries(
  Object.entries(rawMaterials).map(([category, items]) => [category, withRarity(items)]),
);

export { default as costs } from './costs.json';
export { default as events } from './events.json';
export { default as boxes } from './boxes.json';
export { default as farmingRates } from './farmingRates.json';
export { tieredMaterials, tieredMaterialsByGameId } from './tiers.js';
