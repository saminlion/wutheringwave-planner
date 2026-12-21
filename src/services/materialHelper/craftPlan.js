import { MaterialCalculator } from '@/core/engine/calculator';

/**
 * The crafting a set of needs actually takes: what to synthesise, what to break down, and how
 * the inventory changes. One plan for everything that acts on it — goal / tab Complete, the
 * Crafting Plan list and the cards' synthesis / decomposition badges.
 *
 * 1. Synthesis: the engine with decomposition off. Forward crafts only each tier's deficit, top
 *    tier first; backward sends back down what it crafted but could not use.
 * 2. Decomposition (games that have it, `supportsDecomposition` unset counts as on, as in the
 *    engine): a tier still short takes from the nearest higher tier with spare stock, breaking
 *    down only as many units as it needs; higher tiers are served first, as they have fewer
 *    sources. The engine's own decomposition pass breaks down *every* spare unit, so its
 *    inventory is not a plan anyone should carry out; its shortages are the same as this plan's.
 * 3. Per adjacent tier pair the crafts and breakdowns net out into one count: a unit crafted
 *    and broken down again cancels.
 *
 * Shortages match the planner engine run with the game's own setting (tested), so Complete
 * passes exactly when the cards show nothing missing.
 *
 * @param {Object} inventory - { game_id: owned }
 * @param {Object} needs - { game_id: qty }; no EXP category keys (they are paid by value)
 * @param {Object} tieredMaterials - the game's tiers.js
 * @param {{ database?: Object, synthesis?: Object, logger?: Object }} options
 * @returns {{
 *   shortages: Object,          // { game_id: still missing } for every need key (> 0 only)
 *   delta: Object,              // inventory change the crafting makes, before needs are paid
 *   steps: Array<{ type: 'synthesis'|'decomposition', fromId, toId, fromQty, toQty, extra? }>,
 *   synthesized: Object,        // units crafted into a tier
 *   synthesisConsumed: Object,  // units a tier (or an extra ingredient) gave to crafting
 *   decomposedConsumed: Object, // units of a tier broken down
 *   decomposedGained: Object,   // units a tier received from a breakdown
 * }}
 */
export function planCrafting(inventory, needs, tieredMaterials, { database, synthesis = {}, logger } = {}) {
  const quiet = logger ?? { debug() {}, warn() {} };
  const ratio = synthesis?.ratio ?? 3;
  const decomposes = synthesis?.supportsDecomposition ?? true;
  const owned = { ...(inventory || {}) };
  const amount = (map, id) => Number(map?.[id]) || 0;

  // 1. Synthesis only
  const calculator = new MaterialCalculator({
    logger: quiet,
    materials: { database, synthesis: { ...(synthesis || {}), supportsDecomposition: false } },
  });
  const result = calculator.calculate({ ...owned }, tieredMaterials, { ...needs });
  const stock = { ...result.final_inventory }; // needs already paid from what was there
  const crafted = result.synthesized_per_game_id || {};
  const refunded = result.decomposed_consumed_per_game_id || {};

  const chains = chainsOf(tieredMaterials);
  const inChain = new Set(chains.flatMap((entries) => entries.map((e) => String(e.game_id))));
  const ratioAt = (entries, i) => entries[i]?.synthesizable?.count ?? ratio;

  const short = {};
  inChain.forEach((id) => {
    if (id in (needs || {})) short[id] = amount(result.final_needs, id);
  });

  // 2. Minimal breakdown of spare higher tiers into what is still short
  const brokenDown = {}; // { upperId: units broken into the tier below }
  const undone = {}; // { upperId: crafts from step 1 taken back after the breakdowns }
  if (decomposes) {
    for (const entries of chains) {
      const id = (i) => String(entries[i].game_id);
      for (let i = entries.length - 2; i >= 0; i -= 1) {
        while (amount(short, id(i)) > 0) {
          let from = -1;
          for (let j = i + 1; j < entries.length; j += 1) {
            if (extrasOf(entries[j - 1]).length > 0) break; // that craft used other materials: no undo
            if (amount(stock, id(j)) > 0) { from = j; break; }
          }
          if (from < 0) break;

          // Units of `from` that break into enough of tier i (nothing in between: it is the nearest)
          let units = amount(short, id(i));
          for (let j = i; j < from; j += 1) units = Math.ceil(units / ratioAt(entries, j));
          const k = Math.min(amount(stock, id(from)), units);
          stock[id(from)] = amount(stock, id(from)) - k;
          stock[id(from - 1)] = amount(stock, id(from - 1)) + k * ratioAt(entries, from - 1);
          brokenDown[id(from)] = amount(brokenDown, id(from)) + k;

          if (from - 1 === i) {
            const pay = Math.min(amount(short, id(i)), amount(stock, id(i)));
            short[id(i)] -= pay;
            stock[id(i)] -= pay;
          }
        }
      }
    }

    // A craft from step 1 can go idle once a breakdown covers its tier (own T1 ×6 + T3 ×1,
    // need T2 ×3: two T2 crafted from T1, then the T3 broken into three T2 anyway). Undo it,
    // top down, so nothing crafted sits spare and the lower stock stays where it was.
    for (const entries of chains) {
      const id = (i) => String(entries[i].game_id);
      for (let j = entries.length - 1; j >= 1; j -= 1) {
        if (extrasOf(entries[j - 1]).length > 0) continue;
        const stillCrafted = amount(crafted, id(j)) - amount(refunded, id(j))
          - amount(undone, id(j)) - amount(brokenDown, id(j));
        const idle = Math.min(amount(stock, id(j)), stillCrafted);
        if (idle > 0) {
          stock[id(j)] -= idle;
          stock[id(j - 1)] = amount(stock, id(j - 1)) + idle * ratioAt(entries, j - 1);
          undone[id(j)] = amount(undone, id(j)) + idle;
        }
      }
    }
  }

  // 3. Net flow per adjacent pair → steps, badges and the inventory change
  const delta = {};
  const add = (map, key, qty) => { if (qty) map[key] = amount(map, key) + qty; };
  const plan = {
    steps: [], synthesized: {}, synthesisConsumed: {}, decomposedConsumed: {}, decomposedGained: {},
  };
  // The order a player would do them in: every breakdown first, each chain top down, then the
  // crafts, each chain bottom up
  const breakdowns = [];
  const crafts = [];
  for (const entries of chains) {
    const chainBreakdowns = [];
    for (let i = 0; i + 1 < entries.length; i += 1) {
      const lower = String(entries[i].game_id);
      const upper = String(entries[i + 1].game_id);
      const r = ratioAt(entries, i);
      const net = amount(crafted, upper) - amount(refunded, upper)
        - amount(undone, upper) - amount(brokenDown, upper);
      if (net > 0) {
        const extra = {};
        extrasOf(entries[i]).forEach(([extraId, perCraft]) => {
          extra[extraId] = net * perCraft;
          add(delta, extraId, -net * perCraft);
          add(plan.synthesisConsumed, extraId, net * perCraft);
        });
        crafts.push({
          type: 'synthesis', fromId: lower, toId: upper, fromQty: net * r, toQty: net,
          ...(Object.keys(extra).length ? { extra } : {}),
        });
        add(delta, lower, -net * r);
        add(delta, upper, net);
        add(plan.synthesized, upper, net);
        add(plan.synthesisConsumed, lower, net * r);
      } else if (net < 0) {
        chainBreakdowns.push({ type: 'decomposition', fromId: upper, toId: lower, fromQty: -net, toQty: -net * r });
        add(delta, upper, net);
        add(delta, lower, -net * r);
        add(plan.decomposedConsumed, upper, -net);
        add(plan.decomposedGained, lower, -net * r);
      }
    }
    breakdowns.push(...chainBreakdowns.reverse());
  }
  plan.steps = [...breakdowns, ...crafts];

  const shortages = {};
  Object.entries(needs || {}).forEach(([id, need]) => {
    const missing = inChain.has(String(id))
      ? amount(short, String(id))
      : Math.max(0, (Number(need) || 0) - (amount(owned, id) + amount(delta, id)));
    if (missing > 0) shortages[id] = missing;
  });

  return { shortages, delta, ...plan };
}

/**
 * Inventory operations that apply a plan's `delta`: one per material, so no step can run
 * before the stock it needs exists (the store's `remove` stops at 0).
 */
export function deltaOperations(delta) {
  return Object.entries(delta || {})
    .filter(([, qty]) => qty)
    .map(([materialId, qty]) => ({
      materialId,
      quantity: Math.abs(qty),
      operation: qty > 0 ? 'add' : 'remove',
    }));
}

/**
 * Stock left once a plan is carried out and its needs are paid: `inventory` + `delta`, less
 * what each need took (need − shortage). What Complete leaves behind, and what the next goal
 * in priority order gets to use.
 */
export function stockAfter(inventory, needs, plan) {
  const stock = { ...(inventory || {}) };
  Object.entries(plan?.delta || {}).forEach(([id, qty]) => {
    stock[id] = (Number(stock[id]) || 0) + qty;
  });
  Object.entries(needs || {}).forEach(([id, need]) => {
    const paid = (Number(need) || 0) - (Number(plan?.shortages?.[id]) || 0);
    stock[id] = Math.max(0, (Number(stock[id]) || 0) - paid);
  });
  Object.keys(stock).forEach((id) => { if (!(stock[id] > 0)) delete stock[id]; });
  return stock;
}

// Chains as entry lists, bottom tier first (the engine's order: sorted tier numbers).
function chainsOf(tieredMaterials) {
  return Object.values(tieredMaterials || {})
    .map((chain) => Object.keys(chain || {})
      .map(Number)
      .filter((t) => !Number.isNaN(t))
      .sort((a, b) => a - b)
      .map((t) => chain[t])
      .filter((entry) => entry?.game_id != null))
    .filter((entries) => entries.length > 0);
}

function extrasOf(entry) {
  return Object.entries(entry?.synthesizable?.extra || {})
    .map(([id, qty]) => [id, Number(qty)])
    .filter(([, qty]) => Number.isFinite(qty) && qty > 0);
}

export default planCrafting;
