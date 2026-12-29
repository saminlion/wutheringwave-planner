import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, RouterLinkStub, flushPromises } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * The Inventory page: every material of the game as the Planner's tiles, a version fold per
 * version inside the categories that have them (newest open), each material exactly once, and
 * the Planner's editor + undo for entering what was received.
 */
const { current } = vi.hoisted(() => {
  // Node 25's own global localStorage shadows happy-dom's and does not work without a file.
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
  return { current: { game: null } };
});

vi.mock('@/composables/useLocale', async () => {
  const { ui } = (await import('@/locales/en.json')).default;
  return { useLocale: () => ({ tUI: (k) => ui[k] ?? k, tMaterial: (_i, n) => n, tCharacter: (_i, n) => n, tWeapon: (_i, n) => n, locale: { value: 'en' } }) };
});
vi.mock('@/store/game', () => ({
  useGameStore: () => ({
    get currentGameId() { return current.game.id; },
    get currentGameConfig() { return current.game.config; },
    get currentGame() { return current.game; },
    get formFields() { return current.game.config.formFields; },
    getData: (t) => current.game.getData(t),
    getComponent: () => null,
  }),
}));

import { getGame } from '@/games';
import { useInventoryStore } from '@/store/inventory';
import { usePlannerStore } from '@/store/planner';
import { resetPlannerHistory } from '@/composables/usePlannerHistory';
import { resetStockDrafts } from '@/composables/useStockDrafts';
import InventoryView from '@/views/InventoryView.vue';

const ww = getGame('wutheringwave');
const wwMaterials = ww.getData('materials');
// a game with made-up materials (no tiers, no goals)
const fake = (materials) => ({ ...ww, id: 'ww', getData: (t) => (t === 'materials' ? materials : t === 'tiers' ? {} : ww.getData(t)) });
const m = (game_id, Category, version) => ({ game_id, label: String(game_id), Category, SubCategory: Category, version, tier: 1 });

let wrapper;
const open = async () => {
  wrapper = mount(InventoryView, { attachTo: document.body, global: { stubs: { RouterLink: RouterLinkStub } } });
  await flushPromises();
  await nextTick();
  return wrapper;
};
const tileIds = (w) => w.findAll('.tile[data-tile]').map((t) => t.attributes('data-tile'));
const foldsOf = (w, category) => w.findAll('.fold').filter((f) => f.attributes('data-fold').startsWith(`${category}::`));
const inFolds = (w) => w.findAll('.cards[data-in] .tile').map((t) => t.attributes('data-tile'));
const expandAll = async (w) => { await w.findAll('.fold-all')[0].trigger('click'); };
const settle = async () => { await nextTick(); await nextTick(); await new Promise((r) => setTimeout(r, 0)); await nextTick(); };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  setActivePinia(createPinia());
  resetPlannerHistory();
  resetStockDrafts();
  usePlannerStore().currentGameId = 'ww';
  useInventoryStore().currentGameId = 'ww';
});
afterEach(() => { wrapper?.unmount(); wrapper = null; document.body.innerHTML = ''; });

describe('Inventory — version folds per category', () => {
  it('no Version values at all → no folds, no expand/collapse buttons, every material once', async () => {
    current.game = fake({ credit: { c: m('credit', 'credit') }, common: { a: m(1, 'common'), b: m(2, 'common') } });
    const w = await open();
    expect(w.findAll('.fold')).toHaveLength(0);
    expect(w.findAll('.fold-all')).toHaveLength(0);
    expect(tileIds(w).sort()).toEqual(['1', '2', 'credit']);
  });

  it('credits / boss show once and never inside a fold; only the versioned category folds', async () => {
    current.game = fake({
      credit: { c: m('credit', 'credit') },
      common: { a: m(1, 'common', '1'), b: m(2, 'common', '2'), c: m(3, 'common', '3') },
      boss: { x: m('boss', 'boss') },
    });
    const w = await open();
    expect(foldsOf(w, 'credit')).toHaveLength(0);
    expect(foldsOf(w, 'boss')).toHaveLength(0);
    expect(foldsOf(w, 'common').map((f) => f.find('.fold-name').text())).toEqual(['Ver. 3', 'Ver. 2', 'Ver. 1']); // newest first
    // default: only the newest (3) open
    expect(tileIds(w).sort()).toEqual(['3', 'boss', 'credit']);
    expect(inFolds(w)).toEqual(['3']);

    await expandAll(w);
    expect(tileIds(w).sort()).toEqual(['1', '2', '3', 'boss', 'credit']);
    expect(inFolds(w)).toEqual(['3', '2', '1']);
  });

  it('toggling one fold persists per category and survives a remount', async () => {
    current.game = fake({
      common: { a: m(1, 'common', '1'), b: m(2, 'common', '2') },
      forgery: { a: m(11, 'forgery', '1'), b: m(12, 'forgery', '2') },
    });
    const w = await open();
    await foldsOf(w, 'common')[1].trigger('click'); // common v1
    expect(tileIds(w)).toEqual(['2', '1', '12']);
    expect(JSON.parse(localStorage.getItem('gameplanner_inventory_groups')).ww).toEqual({ 'common::1': true });
    w.unmount(); wrapper = null;
    expect(tileIds(await open())).toEqual(['2', '1', '12']);
  });

  it('collapse all hides every fold but keeps versionless categories', async () => {
    current.game = fake({ credit: { c: m('credit', 'credit') }, common: { a: m(1, 'common', '1') } });
    const w = await open();
    await w.findAll('.fold-all')[1].trigger('click');
    expect(tileIds(w)).toEqual(['credit']);
    expect(w.findAll('.fold')).toHaveLength(1); // the fold itself stays, closed
  });

  it('searching opens the folds that hold a match, for as long as the search lasts', async () => {
    current.game = fake({ common: { a: m('alpha', 'common', '1'), b: m('beta', 'common', '2') } });
    const w = await open();
    expect(tileIds(w)).toEqual(['beta']);
    await w.find('input.search').setValue('alp');
    await settle();
    expect(tileIds(w)).toEqual(['alpha']);
    expect(w.findAll('.fold').map((f) => f.attributes('data-fold'))).toEqual(['common::1']);
    await w.find('input.search').setValue('');
    await settle();
    expect(tileIds(w)).toEqual(['beta']); // nothing saved
  });
});

describe('Inventory — real WW data', () => {
  const all = Object.values(wwMaterials).flatMap((c) => Object.values(c)).filter((x) => x?.game_id != null);
  beforeEach(() => { current.game = ww; });

  it('all folds open → every material on the page exactly once', async () => {
    const w = await open();
    await expandAll(w);
    const ids = tileIds(w);
    expect(ids.length).toBe(all.length);
    expect(new Set(ids).size).toBe(all.length);
  });

  it('folds only where the sheet has versions; credit / boss / ascension have none', async () => {
    const w = await open();
    for (const category of Object.keys(wwMaterials)) {
      const versions = new Set(Object.values(wwMaterials[category]).map((x) => x.version).filter((v) => v && !['통합', '공통', 'all', 'common'].includes(String(v).toLowerCase())));
      expect(foldsOf(w, category).length, category).toBe(versions.size);
    }
    for (const category of ['credit', 'boss', 'ascension']) {
      if (wwMaterials[category]) expect(foldsOf(w, category)).toHaveLength(0);
    }
  });

  it.each([[360, true], [360, false], [1280, true], [1280, false]])('uses the touch pad at width %i (coarse=%s)', async (width, coarse) => {
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('innerHeight', 800);
    vi.stubGlobal('navigator', { maxTouchPoints: 5, platform: navigator.platform, userAgent: 'Android' });
    vi.stubGlobal('matchMedia', () => ({ matches: coarse, addEventListener() {}, removeEventListener() {} }));
    try {
      const w = await open();
      const tile = w.find('.cards .fam:not(.single) .tile');
      const id = tile.attributes('data-tile');
      const inventory = useInventoryStore();
      inventory.inventory = { [id]: 1234 };
      await settle();
      await tile.trigger('click');
      await settle();
      const field = document.activeElement;
      expect(field.readOnly).toBe(true);
      expect(field.getAttribute('inputmode')).toBe('none');
      const keys = [...document.querySelectorAll('.ed-pad button')];
      expect(keys).toHaveLength(12);
      expect(!!field.closest('.sideways')).toBe(width > 700);
      expect(keys.map(b => b.textContent).join('')).toBe(width > 700 ? '789456123⌫0↵' : '12345⌫67890↵');
      for (const key of ['5','0','⌫','8','↵']) {
        keys.find(b => b.textContent === key).click();
        await nextTick();
      }
      expect(field.value).toBe('58');
      if (width > 700) {
        for (const w of [640, width]) {
          vi.stubGlobal('innerWidth', w);
          window.dispatchEvent(new Event('resize'));
          await nextTick();
          expect(!!field.closest('.sideways')).toBe(w > 700);
          expect(field.value).toBe('58');
        }
      }
      expect(document.activeElement).toBe(document.querySelectorAll('.ed-row input')[1]);
      expect(inventory.inventory[id]).toBe(1234);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('a tile opens the editor on its owned count; typing over it + Save sets the count, ⌘Z takes it back', async () => {
    const inventory = useInventoryStore();
    const w = await open();
    const tile = w.find('.cards .fam:not(.single) .tile');
    const id = tile.attributes('data-tile');
    inventory.inventory = { [id]: 1234 };
    await settle();
    await tile.trigger('click');
    await settle();
    const box = document.activeElement;
    expect(box.readOnly).toBe(false);
    expect(box.matches('.pl-editor input.ed-set')).toBe(true);
    expect(box.dataset.id).toBe(id);
    expect(box.value).toBe('1,234');
    expect(document.querySelectorAll('.pl-editor .ed-add, .pl-editor .ed-mode')).toHaveLength(0); // no "received", no switch
    box.value = '1220';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await settle();
    expect(document.activeElement).not.toBe(box); // on to the next box
    expect(box.value).toBe('1,220');
    expect(inventory.inventory[id]).toBe(1234); // not saved yet
    document.querySelector('.pl-editor .ss-save').click();
    await settle();
    expect(inventory.inventory[id]).toBe(1220); // the count itself, not 1234 + 1220
    expect(document.querySelector('.pl-toast').textContent).toContain('1,234 → 1,220');
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true }));
    await settle();
    expect(inventory.inventory[id]).toBe(1234);
  });

  it('the count box: blank or Esc keeps the count, 0 clears it, a typo is refused with the reason', async () => {
    const inventory = useInventoryStore();
    const w = await open();
    const tile = w.find('.cards .fam:not(.single) .tile');
    const id = tile.attributes('data-tile');
    inventory.inventory = { [id]: 50 };
    await settle();
    await tile.trigger('click');
    await settle();
    const box = document.querySelector(`.pl-editor input[data-id="${id}"]`);
    const type = async (text, key = 'Enter') => {
      box.focus();
      box.value = text;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
      const preview = box.closest('.ed-row').querySelector('.ed-need').textContent.trim();
      box.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await settle();
      return preview;
    };
    await type('');
    expect([inventory.inventory[id], box.value]).toEqual([50, '50']);
    await type('7', 'Escape');
    expect([inventory.inventory[id], box.value]).toEqual([50, '50']);
    expect(document.querySelector('.pl-editor')).not.toBeNull(); // the first Esc only restores
    for (const typo of ['-3', '1.5', 'abc', '+20']) {
      expect(await type(typo), typo).not.toBe('');
      expect(inventory.inventory[id], typo).toBe(50);
      expect(document.activeElement, typo).toBe(box);
      await type(typo, 'Escape');
    }
    expect(await type('0')).toContain('50 → 0');
    document.querySelector('.pl-editor .ss-save').click();
    await settle();
    expect(inventory.inventory[id] || 0).toBe(0);
  });

  it('every material card stands on the page columns: name on top, four tile columns, big groups across', async () => {
    const w = await open();
    await expandAll(w);
    for (const fam of w.findAll('.fam')) {
      const label = fam.attributes('data-fam');
      expect(fam.classes('full'), label).toBe(true); // a single material too, or it shifts the ones after it
    }
    // a section's only card doesn't repeat the section's name
    const boss = w.findAll('.fam.wide').find((f) => f.attributes('data-fam').startsWith('boss::'));
    expect(boss.find('.fam-name').exists()).toBe(false);
  });

  it('shows the stock only: no shortage bands, goals or estimates on the board or in the editor', async () => {
    const planner = usePlannerStore();
    const char = Object.values(ww.getData('characters')).find((c) => c.rarity === 5);
    planner.updateCharacterSettings(char.game_id, { ...ww.config.createCharacterInitialSettings(), targetLevel: ww.config.formFields.characterLevelItems.at(-1).value });
    planner.addGoal({ id: char.game_id, type: 'character', materials: planner.calculateAllMaterials(char.game_id, 'character') });
    expect(Object.keys(planner.goals[0].materials).length).toBeGreaterThan(0);
    const w = await open();
    expect(w.find('.mats').classes()).toContain('plain');
    expect(w.findAll('.band')).toHaveLength(0);
    expect(w.findAll('.users-bar')).toHaveLength(0);
    expect(w.findAll('.fam-state')).toHaveLength(0);
    expect(w.findAll('.fam.unused')).toHaveLength(0);
    expect(w.findAll('.legend')).toHaveLength(0);
    await w.find('.cards .fam:not(.single) .tile').trigger('click');
    await settle();
    const ed = document.querySelector('.pl-editor');
    expect(ed.classList.contains('plain')).toBe(true);
    for (const sel of ['ul.users', '.ed-sub', '.ed-flow', '.fam-state']) expect(ed.querySelector(sel), sel).toBeNull();
    const box = document.activeElement;
    box.value = '20';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    const row = box.closest('.ed-row');
    expect(row.textContent).toContain('0 → 20');
  });

  it('a big group of untiered materials is one card across the row, not one card each', async () => {
    const w = await open();
    const bossCount = Object.values(wwMaterials.boss || {}).length;
    const byCategory = Object.fromEntries(Object.entries(wwMaterials).flatMap(([cat, items]) => Object.values(items).map((x) => [String(x.game_id), cat])));
    const bossCard = w.findAll('.fam.group').find((f) => f.findAll('.tile').length === bossCount);
    expect(bossCard).toBeTruthy();
    expect(bossCard.classes()).toContain('wide');
    // one category, one heading: never the names of several joined
    const heading = bossCard.element.closest('.cards').previousElementSibling;
    expect(heading.matches('h3.sec')).toBe(true);
    w.findAll('.sec-box').forEach((box) => {
      const key = box.find('h3.sec').attributes('data-sec');
      box.findAll('.tile').forEach((t) => expect(byCategory[t.attributes('data-tile')], key).toBe(key));
    });
  });
});
