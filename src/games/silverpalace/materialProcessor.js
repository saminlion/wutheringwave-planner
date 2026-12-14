/**
 * Silver Palace Material Processor
 *
 * Cost keys in costs.json (built by LocalOnly/silverpalace/gen_costs.py):
 *   common            [qty, tier]  enemy material series      — character.common (SubCategory)
 *   forgery           [qty, tier]  Identity book               — character/Motive .forgery (SubCategory)
 *   ascension         qty          element concentrate         — character.ascension (game_id)
 *   gathering         qty          break material (gathering zones / Curio Exchange) — character.gathering (game_id)
 *   weeklyBoss        qty          Method (skill boss) material — character.weeklyBoss (game_id)
 *   twin_argent       qty          Twin Argent Strands (Method 9→10), same for everyone
 *   unrevealed_record qty          Motive 7th break, the record matching the Motive's rarity
 *
 * Shared materials are looked up by SubCategory/rarity in materials.json, never by a
 * game_id written here. A lookup that finds nothing is warned about and skipped.
 */
import { findMaterial, getMaterialField } from '@/services/materialHelper/dbUtils';
import { useGameStore } from '@/store/game';
import logger from '@/utils/logger';

/** Cost key -> category + the entity field holding its SubCategory. */
const TIERED_KEYS = {
  common: { category: 'common', subCategoryField: 'common' },
  forgery: { category: 'forgery', subCategoryField: 'forgery' },
};

/** Keys whose value is a game_id stored on the character (looked up in the same category). */
const DIRECT_ID_KEYS = ['ascension', 'gathering', 'weeklyBoss'];

/** Untiered material that is the same for every character. */
const FIXED_KEYS = {
  twin_argent: { category: 'special', subCategory: 'twin_argent' },
};

const RECORD = { category: 'special', subCategory: 'unrevealed_record' };

export const SUPPORTED_KEYS = [
  ...Object.keys(TIERED_KEYS),
  ...DIRECT_ID_KEYS,
  ...Object.keys(FIXED_KEYS),
  'unrevealed_record',
];

const addMaterial = (materials, material, qty) => {
  const gameId = getMaterialField(material, 'game_id');
  if (gameId) {
    materials[gameId] = (materials[gameId] || 0) + qty;
  }
};

/** The Unrevealed Record whose rarity matches the Motive's. */
const findRecord = (rarity) => {
  const materials = useGameStore().getData('materials') || {};
  return Object.values(materials[RECORD.category] || {}).find(
    (m) => m.SubCategory === RECORD.subCategory && Number(m.rarity) === Number(rarity),
  ) ?? null;
};

/**
 * @param {Object} materials - accumulator, keyed by game_id
 * @param {string} key - cost key
 * @param {any} value - [qty, tier] or qty
 * @param {Object} entityInfo - character or Motive metadata
 * @returns {boolean} true when handled
 */
export const processMaterial = (materials, key, value, entityInfo) => {
  const tiered = TIERED_KEYS[key];
  if (tiered) {
    const [qty, tier] = value;
    const subCategory = entityInfo?.[tiered.subCategoryField];
    const material = subCategory ? findMaterial(tiered.category, subCategory, tier) : null;
    if (material) addMaterial(materials, material, qty);
    else logger.warn(`[SilverPalace] ${key} T${tier} not found for ${entityInfo?.display_name} (${subCategory})`);
    return true;
  }

  if (DIRECT_ID_KEYS.includes(key)) {
    const gameId = entityInfo?.[key];
    const material = gameId ? findMaterial(key, gameId, null, true) : null;
    if (material) addMaterial(materials, material, value);
    else logger.warn(`[SilverPalace] ${key} ${gameId} not found for ${entityInfo?.display_name}`);
    return true;
  }

  const fixed = FIXED_KEYS[key];
  if (fixed) {
    const material = findMaterial(fixed.category, fixed.subCategory, null);
    if (material) addMaterial(materials, material, value);
    else logger.warn(`[SilverPalace] ${fixed.category}/${fixed.subCategory} not found`);
    return true;
  }

  if (key === 'unrevealed_record') {
    // Two 4★ Motives stop at the 6th break (sheet checkbox `no_break7`): nothing to pay
    if (entityInfo?.no_break7) return true;
    const material = findRecord(entityInfo?.rarity);
    if (material) addMaterial(materials, material, value);
    else logger.warn(`[SilverPalace] Unrevealed Record ${entityInfo?.rarity}★ not found for ${entityInfo?.display_name}`);
    return true;
  }

  return false; // credit / player_exp / weapon_exp fall through to core.js
};

export default {
  SUPPORTED_KEYS,
  processMaterial,
};
