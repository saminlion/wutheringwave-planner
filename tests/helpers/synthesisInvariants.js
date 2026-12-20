/**
 * Rules every planner result must keep in a game WITHOUT decomposition. Shared by the engine
 * test (a made-up 3:1 chain) and the real-data test (each game's own tiers.js).
 *
 * `chain` is the tier list bottom first: `[{ game_id, count }]`, where `count` is how many of
 * that tier make one of the next tier (the top entry's count is unused). The chain must have no
 * cross-subcategory `extra` ingredients, which take part in the flow from outside the chain.
 *
 * `net` crafts into a tier = what forward() crafted into it minus what backward() sent back down.
 *  1. net >= 0            — nothing goes down that this plan did not craft (owned stock is never
 *                           decomposed)
 *  2. flow                — stock left = owned + net crafted in − used by the tier above − used
 *                           by its own need, so no unit appears or vanishes
 *  3. 0 <= short <= need  — and no negative stock
 *  4. no idle crafts      — a tier with stock left over has no crafted units in it: keeping one
 *                           would leave a higher tier spare while the tier it came from is short
 *                           (the old "upper tier left, lower tier short" bug)
 *  5. top tier            — never crafted beyond its own need
 *
 * Returns the broken rules as strings; empty means the result is fine.
 */
export function noDecompositionViolations(chain, owned, needs, result) {
  const errors = [];
  const value = (map, i) => Number(map?.[chain[i].game_id] ?? 0);
  const net = chain.map((_, i) =>
    value(result.synthesized_per_game_id, i) - value(result.decomposed_consumed_per_game_id, i));

  chain.forEach((tier, i) => {
    const name = `tier ${i + 1} (${tier.game_id})`;
    const need = value(needs, i);
    const short = value(result.final_needs, i);
    const left = value(result.final_inventory, i);
    const usedAbove = i + 1 < chain.length ? tier.count * net[i + 1] : 0;
    const expected = value(owned, i) + net[i] - usedAbove - (need - short);

    if (net[i] < 0) errors.push(`${name}: ${-net[i]} more sent down than was crafted`);
    if (left !== expected) errors.push(`${name}: stock ${left}, flow gives ${expected}`);
    if (short < 0 || short > need) errors.push(`${name}: shortage ${short} outside 0..${need}`);
    if (left < 0) errors.push(`${name}: negative stock ${left}`);
    if (i > 0 && left > 0 && net[i] > 0) errors.push(`${name}: ${net[i]} crafted left idle (stock ${left})`);
  });

  const top = chain.length - 1;
  if (net[top] > value(needs, top)) {
    errors.push(`top tier crafted ${net[top]} beyond its need ${value(needs, top)}`);
  }
  return errors;
}

/** Deterministic integers 0..max, so a failing random case can be replayed. */
export function seededRandom(seed) {
  let state = seed >>> 0;
  return (max) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state % (max + 1);
  };
}
