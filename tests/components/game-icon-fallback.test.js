import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';

/**
 * Game icons are URLs from the sheet (`game.icon.<id>`). A host that refuses hotlinks
 * (i.namu.wiki answers 403) left a broken-image glyph in the header tabs: the image is dropped
 * on error, in the tabs and in Settings alike, and the game's short name stays.
 */
const icons = { 'game.icon.aa': 'https://ok.example/aa.webp', 'game.icon.bb': 'https://refused.example/bb.webp' };
vi.mock('@/composables/useLocale', () => ({ useLocale: () => ({ tUI: (k) => icons[k] ?? k }) }));
vi.mock('@/composables/useGameSwitch', () => ({ useGameSwitch: () => ({ switchTo: async () => true }) }));
const games = [{ id: 'aa', name: 'Game A', shortName: 'GA' }, { id: 'bb', name: 'Game B', shortName: 'GB' }];
vi.mock('@/store/game', () => ({
  useGameStore: () => ({ currentGameId: 'aa', visibleGames: games, enabledGames: games, registeredGames: Object.fromEntries(games.map((g) => [g.id, g])), hiddenGameIds: [], setGameHidden: () => true }),
}));

import GameSelector from '@/components/common/GameSelector.vue';
import GameVisibility from '@/components/settings/GameVisibility.vue';

describe('game icons that fail to load', () => {
  it('the header tab drops the broken image and keeps the short name; Settings follows', async () => {
    const tabs = mount(GameSelector, { props: { compact: true } });
    const imgs = tabs.findAll('img');
    expect(imgs.map((i) => i.attributes('src'))).toEqual([icons['game.icon.aa'], icons['game.icon.bb']]);
    await imgs[1].trigger('error');
    await nextTick();
    expect(tabs.findAll('img').map((i) => i.attributes('src'))).toEqual([icons['game.icon.aa']]);
    expect(tabs.findAll('.game-tab')[1].text()).toBe('GB');

    const settings = mount(GameVisibility);
    expect(settings.findAll('img').map((i) => i.attributes('src'))).toEqual([icons['game.icon.aa']]);
  });
});
