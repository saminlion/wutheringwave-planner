import { describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useGameStore } from '@/store/game';
import { getEnabledGames, getGame } from '@/games';
import { getMaterialIcon } from '@/services/materialHelper/dbUtils';

/**
 * Growth dialogs list a cost row's materials by key. EXP comes back as its category key with
 * the total (`{ player_exp: 2438000 }`), so an id lookup found no icon and the dialog showed a
 * bare number next to the credit icon. Real data for every game.
 */

const games = getEnabledGames().map(({ id }) => [id, getGame(id)]);

describe.each(games)('%s material icons', (gameId, game) => {
  const materials = game.getData('materials') || {};

  beforeEach(() => {
    setActivePinia(createPinia());
    useGameStore().switchGame(gameId);
  });

  const expCategories = Object.entries(materials).filter(([, items]) =>
    Object.values(items || {}).some((item) => item?.icon && typeof item.value === 'number' && item.value > 0)
  );

  it.each(expCategories.length ? expCategories : [[null, null]])(
    'EXP category %s shows its highest-value item icon',
    (category, items) => {
      if (!category) return;
      const best = Object.values(items)
        .filter((item) => item?.icon && typeof item.value === 'number' && item.value > 0)
        .reduce((max, item) => (item.value > max.value ? item : max));
      expect(getMaterialIcon(category)).toBe(best.icon);
    }
  );

  it('a plain game_id still resolves to its own icon', () => {
    const item = Object.values(materials)
      .flatMap((items) => Object.values(items || {}))
      .find((m) => m?.icon && m.game_id != null);
    if (!item) return;
    expect(getMaterialIcon(item.game_id)).toBe(item.icon);
  });
});

it('WW character EXP has an icon (player_exp)', () => {
  setActivePinia(createPinia());
  useGameStore().switchGame('wutheringwave');
  expect(getMaterialIcon('player_exp')).toBeTruthy();
});
