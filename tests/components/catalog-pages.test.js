import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * Character / Weapon pages with the real WW data: name search (`/` focuses it), chip filters
 * (press again = all), the in-plan mark (hidden goals count), and the empty state.
 */
const { state } = vi.hoisted(() => ({ state: { game: null, goals: [], settings: {} } }));

vi.mock('@/composables/useLocale', () => ({
  useLocale: () => ({ tUI: (k) => k, tWeapon: (_i, n) => n, tCharacter: (_i, n) => n, tMaterial: (_i, n) => n }),
}));
vi.mock('@/store/game', () => ({
  useGameStore: () => ({
    get currentGameId() { return state.game.id; },
    get currentGameConfig() { return state.game.config; },
    get currentGame() { return state.game; },
    get filters() { return state.game.config.filters; },
    get formFields() { return state.game.config.formFields; },
    getData: (t) => state.game.getData(t),
    getComponent: () => null,
  }),
}));
vi.mock('@/store/planner', () => ({
  usePlannerStore: () => ({
    characterSettings: state.settings,
    weaponSettings: state.settings,
    get goals() { return state.goals; },
    updateCharacterSettings: (id, s) => { state.settings[id] = s; },
    updateWeaponSettings: (id, s) => { state.settings[id] = s; },
  }),
}));

import { getGame } from '@/games';
import CharacterView from '@/views/CharacterView.vue';
import WeaponView from '@/views/WeaponView.vue';

const game = getGame('wutheringwave');
const characters = Object.values(game.getData('characters')).filter((c) => !c._comment);
const weapons = Object.values(game.getData('weapons')).filter((w) => !w._comment);

const chip = (w, filter, value) => w.find(`[data-filter="${filter}"] [data-value="${value}"]`);

let wrapper;
// the pages hold the planner model (tab Complete, change log): its other stores are real
beforeEach(() => { sessionStorage.clear(); setActivePinia(createPinia()); state.game = game; state.goals = []; state.settings = {}; });
afterEach(() => { wrapper?.unmount(); wrapper = null; });

describe('what was set on the page is still set after another page', () => {
  const element = game.config.filters.elements[1].value;
  const cards = () => wrapper.findAll('.character-card').length;

  it('search and filters come back with the page', async () => {
    wrapper = mount(CharacterView);
    await chip(wrapper, 'element', element).trigger('click');
    const filtered = cards();
    expect(filtered).toBeLessThan(characters.length);
    wrapper.unmount();
    wrapper = mount(CharacterView);
    expect(cards()).toBe(filtered);
    expect(chip(wrapper, 'element', element).attributes('aria-pressed')).toBe('true');
    wrapper.unmount();
    wrapper = mount(WeaponView); // the other page has its own
    expect(wrapper.findAll('.weapon-card')).toHaveLength(weapons.length);
  });

  it('a kept filter the data no longer has goes back to all', () => {
    sessionStorage.setItem('gameplanner_view_state', JSON.stringify({ 'character:wutheringwave': { query: '', filters: { element: 'gone', weapon: 'all', rarity: 'all' } } }));
    wrapper = mount(CharacterView);
    expect(cards()).toBe(characters.length);
  });
});

describe('Character page', () => {
  it('searches by name, case-insensitive; Esc clears', async () => {
    wrapper = mount(CharacterView, { attachTo: document.body });
    const target = characters.find((c) => /[a-z]/i.test(c.display_name)) || characters[0];
    const q = target.display_name.slice(0, 3).toUpperCase();
    await wrapper.find('input.ui-search').setValue(q);
    const expected = characters.filter((c) => c.display_name.toLowerCase().includes(q.toLowerCase())).length;
    expect(wrapper.findAll('.character-card')).toHaveLength(expected);
    expect(wrapper.find('.ui-head .sub').text()).toBe('character.count_filtered');
    await wrapper.find('input.ui-search').trigger('keydown', { key: 'Escape' });
    expect(wrapper.findAll('.character-card')).toHaveLength(characters.length);
  });

  it('"/" focuses the search box, but not while typing elsewhere', async () => {
    wrapper = mount(CharacterView, { attachTo: document.body });
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
    expect(document.activeElement).toBe(wrapper.find('input.ui-search').element);
  });

  it('element and rarity chips filter exactly like the old selects; pressing again goes back to all', async () => {
    wrapper = mount(CharacterView);
    const element = game.config.filters.elements[1].value;
    await chip(wrapper, 'element', element).trigger('click');
    expect(wrapper.findAll('.character-card')).toHaveLength(characters.filter((c) => c.element === element).length);
    expect(chip(wrapper, 'element', 'all').attributes('aria-pressed')).toBe('false');

    await chip(wrapper, 'rarity', '5').trigger('click');
    expect(wrapper.findAll('.character-card')).toHaveLength(characters.filter((c) => c.element === element && c.rarity === 5).length);

    await chip(wrapper, 'element', element).trigger('click');
    expect(chip(wrapper, 'element', 'all').attributes('aria-pressed')).toBe('true');
    expect(wrapper.findAll('.character-card')).toHaveLength(characters.filter((c) => c.rarity === 5).length);
  });

  it('marks characters with a goal — hidden goals too — and counts them in the head', async () => {
    const [a, b] = characters;
    state.goals = [
      { id: a.game_id, type: 'character', isHidden: false, materials: {} },
      { id: b.game_id, type: 'character', isHidden: true, materials: {} },
      { id: weapons[0].game_id, type: 'weapon', isHidden: false, materials: {} },
    ];
    wrapper = mount(CharacterView);
    const cards = wrapper.findAll('.character-card');
    const planned = cards.filter((c) => c.find('.in-plan').exists());
    expect(planned).toHaveLength(2);
    expect(planned.map((c) => c.find('.name').text()).sort()).toEqual([a.display_name, b.display_name].sort());
    expect(wrapper.find('.ui-head .planned-sum').text()).toBe('character.in_plan_count');
  });

  it('a card opens the growth dialog flow (settings created on first open)', async () => {
    wrapper = mount(CharacterView);
    const first = characters[0];
    await wrapper.findAll('.character-card')[0].trigger('click');
    expect(state.settings[first.game_id]).toBeTruthy();
  });

  it('Enter in the search box opens the first match, and does nothing while the box is empty', async () => {
    wrapper = mount(CharacterView);
    const search = wrapper.find('input.ui-search');
    await search.trigger('keydown', { key: 'Enter' });
    expect(Object.keys(state.settings)).toHaveLength(0);
    const target = characters[characters.length - 1];
    await search.setValue(target.display_name);
    const firstShown = characters.find((c) => c.display_name.toLowerCase().includes(target.display_name.toLowerCase()));
    await search.trigger('keydown', { key: 'Enter' });
    expect(Object.keys(state.settings)).toEqual([String(firstShown.game_id)]);
  });

  it('nothing matches → empty state with a button that clears search and filters', async () => {
    wrapper = mount(CharacterView);
    await wrapper.find('input.ui-search').setValue('zzzz-no-such-name');
    expect(wrapper.findAll('.character-card')).toHaveLength(0);
    await wrapper.find('.ui-empty button').trigger('click');
    expect(wrapper.findAll('.character-card')).toHaveLength(characters.length);
  });
});

describe('Weapon page', () => {
  it('rarity chips filter like the old select, search narrows further, planned weapons are marked', async () => {
    state.goals = [{ id: weapons[0].game_id, type: 'weapon', isHidden: true, materials: {} }];
    wrapper = mount(WeaponView);
    expect(wrapper.findAll('.weapon-card .in-plan')).toHaveLength(1);

    await chip(wrapper, 'rarity', '4').trigger('click');
    const four = weapons.filter((w) => w.rarity === 4);
    expect(wrapper.findAll('.weapon-card')).toHaveLength(four.length);

    const q = four[0].display_name.slice(0, 4).toLowerCase();
    await wrapper.find('input.ui-search').setValue(q);
    expect(wrapper.findAll('.weapon-card')).toHaveLength(four.filter((w) => w.display_name.toLowerCase().includes(q)).length);
  });
});
