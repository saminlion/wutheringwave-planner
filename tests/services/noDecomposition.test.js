import { describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useGameStore } from '@/store/game';
import { getEnabledGames, getGame } from '@/games';
import { calculateMaterials } from '@/services/materialHelper/plannerCalc';
import { noDecompositionViolations, seededRandom } from '../helpers/synthesisInvariants';

/**
 * A game declaring `supportsDecomposition: false` has no way to turn a higher tier back into
 * lower ones, so owned high-tier stock must never cover a low-tier shortage. Runs the planner's
 * own calculator on each such game's real tiers.js.
 */

const games = getEnabledGames()
  .map(({ id }) => [id, getGame(id)])
  .filter(([, game]) => game.config?.materials?.synthesis?.supportsDecomposition === false);

// First synthesized chain with at least three tiers: top and bottom are two crafts apart.
const chainOf = (game) => {
  const tiers = game.getData('tiers') || {};
  for (const [sub, chain] of Object.entries(tiers)) {
    const keys = Object.keys(chain).map(Number).sort((a, b) => a - b);
    if (keys.length >= 3 && keys.slice(0, -1).every((t) => chain[t].synthesizable && !chain[t].synthesizable.extra)) {
      return { sub, bottom: chain[keys[0]].game_id, top: chain[keys[keys.length - 1]].game_id };
    }
  }
  return null;
};

// Every chain the engine walks tier by tier: consecutive tiers, no cross-subcategory `extra`.
// Bottom first, with the real `count` each tier crafts up at (else the game's ratio).
const chainsOf = (game) => {
  const ratio = game.config?.materials?.synthesis?.ratio ?? 3;
  return Object.entries(game.getData('tiers') || {})
    .map(([sub, chain]) => {
      const keys = Object.keys(chain).map(Number).filter((t) => !Number.isNaN(t)).sort((a, b) => a - b);
      const consecutive = keys.every((t, i) => i === 0 || t === keys[i - 1] + 1);
      const noExtra = keys.every((t) => !chain[t].synthesizable?.extra);
      if (keys.length < 2 || !consecutive || !noExtra) return null;
      return { sub, tiers: keys.map((t) => ({ game_id: chain[t].game_id, count: chain[t].synthesizable?.count ?? ratio })) };
    })
    .filter(Boolean);
};

describe.each(games)('%s (no decomposition)', (gameId, game) => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useGameStore().switchGame(gameId);
  });

  const chain = chainOf(game);

  it.skipIf(!chain)('owned top-tier surplus leaves the bottom-tier shortage as it is', () => {
    const { top, bottom } = chain;
    const result = calculateMaterials({ [top]: 50 }, game.getData('tiers'), { [top]: 1, [bottom]: 30 });
    expect(result.final_needs[bottom]).toBe(30);
    expect(result.final_needs[top]).toBe(0);
    expect(result.final_inventory[top]).toBe(49);
  });

  const chains = chainsOf(game);

  it.skipIf(chains.length === 0)('random plans on the real chains keep the forward/backward rules', () => {
    // Owned stock on every tier and needs on every tier, through the planner's own calculator.
    const rand = seededRandom(gameId.length * 7919);
    for (const { sub, tiers } of chains) {
      for (let n = 0; n < 150; n += 1) {
        const owned = {};
        const needs = {};
        tiers.forEach(({ game_id }, i) => {
          const have = rand(i === 0 ? 60 : 8);
          const need = rand(i === 0 ? 20 : 4);
          if (have) owned[game_id] = have;
          if (need) needs[game_id] = need;
        });
        const result = calculateMaterials({ ...owned }, game.getData('tiers'), needs);
        expect(noDecompositionViolations(tiers, owned, needs, result), JSON.stringify({ sub, owned, needs })).toEqual([]);
      }
    }
  });
});

it('Silver Palace is covered (common + forgery synthesize, no decomposition)', () => {
  expect(games.map(([id]) => id)).toContain('silverpalace');
  expect(chainOf(getGame('silverpalace'))).not.toBeNull();
});
