/**
 * Weekly bosses are capped per week, not by stamina, and the cap differs per game
 * (3 clears a week, 1, more…). The planner therefore counts them in weeks and keeps
 * them out of the stamina-based day estimate: "N days / M weeks".
 *
 * Detection is by name because every game's sheet spells it differently:
 *   WW            Category `weekly`     SubCategory `weeklyboss`
 *   NTE           Category `weeklyBoss` SubCategory `weeklyBoss`
 *   Silver Palace Category `weeklyBoss` SubCategory `skill_boss`
 *   DNA           Category `weeklyBoss` SubCategory `ring`
 * so the Category *or* the SubCategory matching `weekly` / `weeklyboss` (case, `_`, `-`
 * and spaces ignored) marks a weekly boss material.
 */

const WEEKLY_NAMES = new Set(['weekly', 'weeklyboss']);

const normalize = (name) => String(name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Clears per week when the game config doesn't say (WW's cap). */
export const DEFAULT_WEEKLY_LIMIT = 3;

/** True when a Category / SubCategory pair is a weekly boss. */
export const isWeeklyBoss = (categoryName, subCategoryName) =>
  WEEKLY_NAMES.has(normalize(categoryName)) || WEEKLY_NAMES.has(normalize(subCategoryName));

/** Weekly boss clears per week, shared by every weekly boss of the game: `stamina.weeklyLimit`. */
export const weeklyLimitOf = (staminaConfig) => {
  const limit = Number(staminaConfig?.weeklyLimit);
  return Number.isFinite(limit) && limit > 0 ? limit : DEFAULT_WEEKLY_LIMIT;
};

/** Weeks needed for `runs` weekly boss clears ("" / 0 / invalid → 0). */
export const weeksForRuns = (runs, weeklyLimit) => {
  const n = Number(runs);
  return Number.isFinite(n) && n > 0 ? Math.ceil(n / weeklyLimit) : 0;
};
