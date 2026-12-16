import { describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useGameStore } from '@/store/game';
import { getEnabledGames, getGame } from '@/games';
import { calculateMaterials } from '@/services/materialHelper/plannerCalc';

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
});

it('Silver Palace is covered (common + forgery synthesize, no decomposition)', () => {
  expect(games.map(([id]) => id)).toContain('silverpalace');
  expect(chainOf(getGame('silverpalace'))).not.toBeNull();
});
