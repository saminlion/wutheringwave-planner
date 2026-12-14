/**
 * Silver Palace tiered materials for synthesis.
 *
 * Empty on purpose: the game's synthesis (whether enemy materials or Identity
 * books convert between tiers, and at what ratio) has not been confirmed yet.
 * Declaring a recipe the game doesn't have would make the planner hide real
 * shortages behind crafts that can't happen.
 *
 * When it is confirmed, add entries keyed by the materials.json `SubCategory`
 * (`metal_blooded_claw`, `hero`, …) with tier numbers equal to each material's
 * `tier`, copying the game_ids from materials.json. data-integrity.test.js checks
 * every id against the data.
 */
export const tieredMaterials = {};

export const tieredMaterialsByGameId = {};
