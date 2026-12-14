/**
 * Farming stages: a content (dungeon) whose difficulty stages drop different tiers.
 *
 * The sync writes such a category as `{ content?, stages: { "1": rate, "4": rate, … } }`
 * (scripts/lib/farmingRates.js). The player picks their stage per content in Settings; the
 * choice lives in `userProfileStore.dungeonLevels[contentKey]`. Categories sharing a
 * `content` name share one choice. Without a choice the highest stage is used.
 */

export const stageKeyOf = (category, rate) => rate?.content || category;

const stageNumbers = (rate) =>
  Object.keys(rate?.stages || {}).map(Number).filter(Number.isFinite).sort((a, b) => a - b);

/**
 * Contents with stages, for the Settings selector.
 * @returns {{ key: string, content: string|null, categories: string[], stages: number[] }[]}
 */
export function stagedContents(farmingRates) {
  const byKey = new Map();
  for (const [category, rate] of Object.entries(farmingRates || {})) {
    if (!rate?.stages) continue;
    const key = stageKeyOf(category, rate);
    const entry = byKey.get(key) || { key, content: rate.content || null, categories: [], stages: [] };
    entry.categories.push(category);
    entry.stages = [...new Set([...entry.stages, ...stageNumbers(rate)])].sort((a, b) => a - b);
    byKey.set(key, entry);
  }
  return [...byKey.values()];
}

/** The stage the player picked for this content, or the highest one. */
export function selectedStage(category, rate, levels = {}) {
  const stages = stageNumbers(rate);
  if (stages.length === 0) return null;
  const picked = Number(levels[stageKeyOf(category, rate)]);
  return stages.includes(picked) ? picked : stages[stages.length - 1];
}

/**
 * The rate to use for a category: a staged category resolves to the picked stage's rate,
 * anything else is returned as is.
 */
export function resolveStagedRate(category, rate, levels = {}) {
  if (!rate?.stages) return rate;
  const stage = selectedStage(category, rate, levels);
  return stage == null ? rate : { ...rate.stages[String(stage)], stage };
}

/**
 * Fewest runs that cover a tiered shortage when one run drops `tierDrops` ({ tier: avg }).
 *
 * Synthesis only goes up (`ratio` of tier t → 1 of tier t+1), so a high-tier drop never
 * covers a low-tier need, while a stage that doesn't drop an upper tier can still cover it
 * by synthesising lower drops. After R runs, tiers are settled from the lowest: what a tier
 * has (its drops + what was synthesised into it) pays its need, the rest goes up at `ratio`.
 * Drops are averages, so this works in expected values (no rounding mid-way).
 *
 * @param {Object<number, number>} shortage - missing count per tier
 * @param {Object<number, number>} tierDrops - average drops per tier per run
 * @returns {{ runs: number|null, blockedTier: number|null, synthesizedTiers: number[] }}
 *   runs = null when a needed tier can't be reached at all (nothing at or below it drops)
 */
export function runsForTiers(shortage, tierDrops, ratio = 3) {
  const needed = Object.entries(shortage || {})
    .map(([t, n]) => [Number(t), Number(n) || 0])
    .filter(([, n]) => n > 0);
  if (needed.length === 0) return { runs: 0, blockedTier: null, synthesizedTiers: [] };

  const dropOf = (t) => Number(tierDrops?.[t]) || 0;
  const dropTiers = Object.keys(tierDrops || {}).map(Number).filter((t) => dropOf(t) > 0);
  const lowestDrop = dropTiers.length ? Math.min(...dropTiers) : Infinity;

  const neededTiers = needed.map(([t]) => t).sort((a, b) => a - b);
  const blocked = neededTiers.find((t) => t < lowestDrop);
  if (blocked !== undefined) return { runs: null, blockedTier: blocked, synthesizedTiers: [] };

  const synthesizedTiers = neededTiers.filter((t) => dropOf(t) <= 0);
  const minTier = Math.min(lowestDrop, neededTiers[0]);
  const maxTier = Math.max(...neededTiers);
  const need = Object.fromEntries(needed);

  const enough = (runs) => {
    let carry = 0;
    for (let t = minTier; t <= maxTier; t++) {
      const have = runs * dropOf(t) + carry;
      const left = have - (need[t] || 0);
      if (left < -1e-9) return false;
      carry = left / ratio;
    }
    return true;
  };

  let hi = 1;
  while (!enough(hi)) hi *= 2;
  let lo = hi / 2;
  if (enough(lo)) lo = 0;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (enough(mid)) hi = mid; else lo = mid;
  }
  return { runs: hi, blockedTier: null, synthesizedTiers };
}

/** Apply resolveStagedRate to every category of a farmingRates object. */
export function resolveStagedRates(farmingRates, levels = {}) {
  const out = {};
  for (const [category, rate] of Object.entries(farmingRates || {})) {
    out[category] = resolveStagedRate(category, rate, levels);
  }
  return out;
}
