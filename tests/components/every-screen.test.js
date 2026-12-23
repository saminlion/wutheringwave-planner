import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, RouterLinkStub, flushPromises } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * Every page but the material boards (material-categories.test.js reads those), as a Korean player of
 * each game sees it: real data, the real useLocale. What was on screen and no test looked at
 * (2026-12-23): `9402990040.desc` as an event's description, "Ongoing 3" over 21 events, banners in the
 * events' track, English element and weapon names in the filters, another game's stamina name.
 */
const { current } = vi.hoisted(() => {
  class MemoryStorage {
    map = new Map();
    get length() { return this.map.size; }
    key(i) { return [...this.map.keys()][i] ?? null; }
    getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
    setItem(k, v) { this.map.set(k, String(v)); }
    removeItem(k) { this.map.delete(k); }
    clear() { this.map.clear(); }
  }
  globalThis.localStorage = new MemoryStorage();
  localStorage.setItem('gameplanner_locale', JSON.stringify('ko')); // read once, when useLocale loads
  return { current: { game: null } };
});
vi.mock('@/store/game', () => ({
  useGameStore: () => ({
    get currentGameId() { return current.game.id; },
    get currentGameConfig() { return current.game.config; },
    get currentGame() { return current.game; },
    get formFields() { return current.game.config.formFields; },
    get filters() { return current.game.config.filters; },
    getData: (t) => current.game.getData(t),
    hydrate: () => {},
    getComponent: (name) => current.game.components?.[name] ?? null,
  }),
}));

import { getGame, supportedGames } from '@/games';
import { usePlannerStore } from '@/store/planner';
import { useInventoryStore } from '@/store/inventory';
import { useLocale } from '@/composables/useLocale';
import HomeView from '@/views/HomeView.vue';
import TimelineView from '@/views/TimelineView.vue';
import CharacterView from '@/views/CharacterView.vue';
import WeaponView from '@/views/WeaponView.vue';
import CatalogCard from '@/components/catalog/CatalogCard.vue';
import StaminaSetting from '@/components/settings/StaminaSetting.vue';

const HANGUL = /[가-힣]/;
let wrapper;
const open = async (view, storage = {}) => {
  Object.entries(storage).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v)));
  wrapper = mount(view, { attachTo: document.body, global: { stubs: { RouterLink: RouterLinkStub } } });
  await flushPromises();
  await nextTick();
};
/** The list as read: a heading with its number, then the cards under it. */
const groups = () => {
  const out = [];
  document.querySelectorAll('.event-group .group-title, .event-group .event-card').forEach((el) => {
    if (el.matches('.event-card')) out.at(-1).cards += 1;
    else out.push({ count: Number(/\d+/.exec(el.textContent)[0]), cards: 0 });
  });
  return out;
};
const noKeys = (where) => {
  const text = document.body.textContent;
  expect(text, where).not.toMatch(/\d+\.desc/); // (no \b: the next element's text follows at once)
  expect(text, where).not.toMatch(/\b(category|filter|timeline|stamina|common|nav)\.[a-z]/);
  expect(text, where).not.toMatch(/undefined|NaN|\[object/);
};

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00+09:00') }); });
afterEach(() => { wrapper?.unmount(); wrapper = null; document.body.innerHTML = ''; vi.useRealTimers(); });

describe.each(supportedGames.map((g) => g.id))('every page in Korean — %s', (gameId) => {
  beforeEach(async () => {
    localStorage.clear();
    globalThis.sessionStorage?.clear();
    setActivePinia(createPinia());
    current.game = getGame(gameId);
    const { initLocale, loadGameLocales } = useLocale();
    await initLocale(supportedGames.map((g) => g.id));
    await loadGameLocales(gameId);
    usePlannerStore().currentGameId = gameId;
    useInventoryStore().currentGameId = gameId;
  });
  const hasEvents = () => (current.game.getData('events') || []).length > 0;

  it('Home: the title is Korean; a group says how many there are, not how many it shows', async () => {
    await open(HomeView);
    expect(wrapper.find('h1').text()).toMatch(HANGUL);
    noKeys('home');
    if (!hasEvents()) return;
    const short = groups();
    if (wrapper.find('.events-more').exists()) await wrapper.find('.events-more').trigger('click');
    await nextTick();
    const all = groups();
    expect(all.length).toBe(short.length);
    all.forEach((g, i) => { expect(g.cards).toBe(g.count); expect(short[i].count).toBe(g.count); });
  });

  it('Timeline: no key instead of a text, in the list with everything shown and in the chart', async () => {
    if (!hasEvents()) return;
    await open(TimelineView, { gameplanner_timeline_prefs: { view: 'list', showEnded: true, showCompleted: true } });
    noKeys('list');
    // what the list leaves out for now is still counted
    groups().forEach((g) => expect(g.count).toBeGreaterThanOrEqual(g.cards));
    wrapper.unmount();
    await open(TimelineView, { gameplanner_timeline_prefs: { view: 'gantt', showEnded: true, showCompleted: true } });
    expect(document.querySelectorAll('.gantt-bar').length).toBeGreaterThan(0);
    noKeys('chart');
  });

  it('Timeline chart: a bar half scrolled off keeps the start of its name', async () => {
    if (!hasEvents()) return;
    await open(TimelineView, { gameplanner_timeline_prefs: { view: 'gantt', showEnded: true } });
    // the label is as wide as the part of its bar on screen: from the bar's edges and how far the chart is scrolled
    const box = document.querySelector('.gantt-scroll');
    box.scrollLeft = 300;
    box.dispatchEvent(new Event('scroll'));
    await nextTick();
    expect(box.style.getPropertyValue('--seen')).toBe('300px');
    document.querySelectorAll('.gantt-bar').forEach((b) => {
      const px = (k) => parseFloat(b.style.getPropertyValue(k));
      expect(px('--to') - px('--from')).toBeCloseTo(parseFloat(b.style.width), 3);
    });
  });

  it('Timeline: what the sheet calls a banner is in the banners’ track', () => {
    (current.game.getData('events') || []).forEach((e) => {
      if (/\bbanner(\s+event)?$/i.test(String(e.description).trim())) expect(e.category, `${e.name} — ${e.description}`).toBe('banner');
    });
  });

  it('Timeline: a description that only says what kind of event it is, is said in Korean', async () => {
    if (!hasEvents()) return;
    await open(TimelineView, { gameplanner_timeline_prefs: { view: 'list', showEnded: true, showCompleted: true } });
    const all = wrapper.find('.group-toggle');
    if (all.exists() && all.attributes('aria-expanded') === 'false') await all.trigger('click');
    const said = wrapper.findAll('.event-card .card-desc').map((d) => d.text());
    expect(said.length).toBeGreaterThan(0);
    // "Event", "LoginEvent", "Weapon Banner Event", "Nitsa Banner" — a sentence of the sheet's is left alone
    said.forEach((d) => expect(d).not.toMatch(/^(\S+ ){0,3}\S*(event|banner)$/i));
  });

  it.each([['Character', CharacterView], ['Weapon', WeaponView]])('%s page: every filter is in Korean', async (name, view) => {
    await open(view);
    noKeys(name);
    const chips = wrapper.findAll('[data-filter] [data-value]').map((c) => c.text());
    expect(chips.length).toBeGreaterThan(1);
    // (the gun classes HG AR SMG… and the grades A S are written so in the Korean games too)
    chips.filter((c) => !/^([A-Z]{1,3}|\d.*)$/.test(c)).forEach((c) => expect(c).toMatch(HANGUL));
    // the art behind a picture is the rarity's and the element's colours, with no white band under it
    wrapper.findAllComponents(CatalogCard).forEach((c) => expect(JSON.stringify(c.props('art'))).not.toMatch(/white|#fff(fff)?\b/i));
  });

  it('a card whose picture is gone shows the first letter of the name', async () => {
    await open(CharacterView);
    const card = wrapper.find('.character-card');
    const name = card.find('.name').text();
    await card.find('.art img').trigger('error');
    expect(card.find('.art img').exists()).toBe(false);
    expect(card.find('.art').text()).toBe(name.charAt(0));
  });

  it('Settings: the stamina is called by this game’s Korean name', async () => {
    if (!current.game.config.stamina?.dailyLimit) return;
    await open(StaminaSetting);
    const { tUI } = useLocale();
    expect(tUI('stamina.name')).toMatch(HANGUL);
    expect(document.body.textContent).toContain(tUI('stamina.name'));
    expect(document.body.textContent).not.toContain(current.game.config.stamina.name);
  });
});
