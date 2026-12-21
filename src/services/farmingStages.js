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
 * Tiered stock left after the plan, `{ game_id: qty }`, from the calculator's `final_inventory`.
 * Only tiered materials: that is the stock settleStock() can carry up into a shortage.
 */
export function spareTierStock(tieredMaterials, finalInventory) {
  const stock = {};
  for (const chain of Object.values(tieredMaterials || {})) {
    for (const entry of Object.values(chain || {})) {
      const gameId = entry?.game_id;
      const left = Number(finalInventory?.[gameId]) || 0;
      if (gameId != null && left > 0) stock[gameId] = left;
    }
  }
  return stock;
}

/**
 * The shortage still to farm once the plan's spare stock has been put towards it.
 *
 * The planner reports a shortage at the tier where it is missing, and the stock left after the
 * plan separately. When a higher-tier craft could not be finished, the lower tiers it would be
 * made from usually have stock left, e.g. own T1 ×20, need T1 ×10 + T4 ×1: "T4 ×1 short, T1 ×10
 * left". That spare T1 still goes into the T4, so only 27 − 10 = 17 T1-worth is left to farm.
 * Synthesis only goes up: stock at tier t covers tier t's shortage, the rest carries up at
 * `ratio`, and it never covers a lower tier. Expected values (fractions), like the estimate.
 *
 * @param {Object<number, number>} shortage - missing count per tier
 * @param {Object<number, number>} stock - spare count per tier after the plan
 * @returns {Object<number, number>} missing count per tier still to farm (tiers left at 0 dropped)
 */
export function settleStock(shortage, stock, ratio = 3) {
  const amount = (map, t) => Math.max(0, Number(map?.[t]) || 0);
  const tiers = [...Object.keys(shortage || {}), ...Object.keys(stock || {})]
    .map(Number)
    .filter((t) => Number.isFinite(t));
  const out = {};
  if (tiers.length === 0) return out;

  let carry = 0;
  // Every tier in between, so stock is carried up one craft at a time.
  for (let t = Math.min(...tiers); t <= Math.max(...tiers); t += 1) {
    const need = amount(shortage, t);
    const have = amount(stock, t) + carry;
    const used = Math.min(need, have);
    if (need - used > 1e-9) out[t] = need - used;
    carry = (have - used) / ratio;
  }
  return out;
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
