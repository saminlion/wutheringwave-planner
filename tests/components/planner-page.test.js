import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, RouterLinkStub, flushPromises } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * The Planner page on the real WutheringWaves data, seeded the way a player sets goals up
 * (every target at MAX): the goal rail, the material cards and the editor, driven like a user —
 * click a tile, type what was received, Enter, undo.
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
    getComponent: (name) => current.game.components?.[name] ?? null,
  }),
}));

import { getGame } from '@/games';
import { usePlannerStore } from '@/store/planner';
import { useInventoryStore } from '@/store/inventory';
import { resetPlannerHistory } from '@/composables/usePlannerHistory';
import { resetStockDrafts } from '@/composables/useStockDrafts';
import { useConfirm } from '@/composables/useConfirm';
import PlannerView from '@/views/PlannerView.vue';
import { compactNum } from '@/composables/usePlannerModel';

const ww = getGame('wutheringwave');
const ff = ww.config.formFields;
const realChars = Object.values(ww.getData('characters')).filter((c) => c.rarity && c.weapon_type !== 'unknown');

// what the growth dialog's MAX button sets
const maxSettings = () => {
  const s = ww.config.createCharacterInitialSettings();
  s.targetLevel = ff.characterLevelItems.at(-1).value;
  ff.characterActiveSkills.forEach((k) => { s.activeSkills[`${k.model_value}_target_level`] = 10; });
  ff.characterPassiveSkills.forEach((k) => { s.passiveSkills[`${k.model_value}_target_level`] = k.max ?? 2; });
  return s;
};

let planner; let inventory; let wrapper;
const seed = (n, owned = {}) => {
  realChars.slice(0, n).forEach((c) => {
    planner.updateCharacterSettings(c.game_id, maxSettings());
    planner.addGoal({ id: c.game_id, type: 'character', materials: planner.calculateAllMaterials(c.game_id, 'character') });
  });
  inventory.inventory = { ...owned };
};
const open = async () => {
  wrapper = mount(PlannerView, { attachTo: document.body, global: { stubs: { RouterLink: RouterLinkStub } } });
  await flushPromises();
  await nextTick();
  return wrapper;
};
const key = (target, k, mods = {}) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods }));
const typeInto = async (el, text) => { el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); await nextTick(); };
const settle = async () => { await nextTick(); await nextTick(); await new Promise((r) => setTimeout(r, 0)); await nextTick(); };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  setActivePinia(createPinia());
  resetPlannerHistory();
  resetStockDrafts();
  current.game = ww;
  planner = usePlannerStore();
  planner.currentGameId = 'wutheringwave';
  inventory = useInventoryStore();
  inventory.currentGameId = 'wutheringwave';
});
afterEach(() => { wrapper?.unmount(); wrapper = null; document.body.innerHTML = ''; });

describe('Planner page — real WW data', () => {
  it('no goals: the empty state links to adding a character or weapon', async () => {
    const w = await open();
    expect(w.find('.empty').exists()).toBe(true);
    expect(w.findAllComponents(RouterLinkStub).map((l) => l.props('to'))).toEqual(['/character', '/weapon']);
  });

  it('every material the goals need is one tile, its band the engine\'s shortage', async () => {
    seed(3);
    const w = await open();
    expect(w.findAll('.rail .goal').length).toBe(3);
    const needs = {};
    planner.goals.forEach((g) => Object.entries(g.materials).forEach(([id, q]) => { needs[id] = (needs[id] || 0) + q; }));
    const exp = Object.keys(needs).filter((id) => Number.isNaN(Number(id)));
    const ids = Object.keys(needs).filter((id) => !exp.includes(id));
    const tiles = w.findAll('.tile[data-tile]').map((t) => t.attributes('data-tile'));
    // each needed material once (tiered families also show their unneeded tiers)
    ids.forEach((id) => expect(tiles.filter((t) => t === id).length).toBe(1));
    expect(new Set(tiles).size).toBe(tiles.length);
    // nothing owned: every needed tile is short by exactly what the engine says
    const vm = w.vm.$.setupState.m;
    ids.forEach((id) => {
      const band = w.find(`.tile[data-tile="${id}"] .band`);
      const short = vm.total.shortages[id] || 0;
      if (short) expect(band.text()).toBe(`-${compactNum(short)}`); // the 64px tile shortens big numbers
    });
    // EXP is a card per category
    exp.forEach((cat) => expect(w.find(`[data-fam="${cat}"]`).exists()).toBe(true));
  });

  const boxOf = (id) => document.querySelector(`.pl-editor input.ed-add[data-id="${id}"]`);
  const totalOf = (id) => document.querySelector(`.pl-editor input.ed-set[data-id="${id}"]`);
  const switchTo = async (to) => { document.querySelector(`.pl-editor .ed-mode button[data-col="${to}"]`).click(); await settle(); };
  const saveBtn = () => document.querySelector('.pl-editor .ss-save');

  it('numbers typed in every box change nothing until Save; Save is one change, one undo', async () => {
    seed(2);
    const w = await open();
    const fam = w.findAll('.fam:not(.single)')[0];
    const tiles = fam.findAll('.tile[data-tile]');
    const ids = tiles.map((t) => t.attributes('data-tile'));
    await tiles[1].trigger('click');
    await settle();
    let box = document.activeElement;
    expect(box.matches('input.ed-add')).toBe(true);
    expect(box.dataset.id).toBe(ids[1]);
    expect(saveBtn().disabled).toBe(true); // nothing typed

    await typeInto(box, '20');
    expect(document.querySelector('.pl-editor .ed-need.live').textContent).toContain('0 → 20');
    key(box, 'Enter');
    await settle();
    expect(document.activeElement.dataset.id).toBe(ids[2]); // next tier
    await typeInto(document.activeElement, '7');
    // a slip is typed over: no undo needed
    box = boxOf(ids[1]);
    box.focus();
    expect(box.value).toBe('20'); // still there
    await typeInto(box, '25');
    expect(inventory.inventory).toEqual({});
    expect(w.vm.$.setupState.m.history.log()).toEqual([]);
    expect(fam.findAll('.own.pending').map((o) => o.text())).toEqual(['→25', '→7']);
    expect(saveBtn().textContent.trim()).toBe('Save 2');

    saveBtn().click();
    await settle();
    expect(inventory.inventory).toEqual({ [ids[1]]: 25, [ids[2]]: 7 });
    expect(document.querySelector('.pl-editor')).toBeNull(); // the entry is done
    expect(fam.findAll('.own.pending').length).toBe(0);
    expect(w.find('.pl-toast').text()).toContain('Saved 2 materials');
    expect(w.vm.$.setupState.m.history.log().length).toBe(1);

    await w.find('.undo-btn').trigger('click');
    await settle();
    expect(inventory.inventory).toEqual({});
  });

  it('every card opened starts on Received; switched to Total, Enter goes down the rows and ends in the last one, never on to another card', async () => {
    seed(2);
    const w = await open();
    const fams = w.findAll('.fam:not(.single)').filter((f) => f.findAll('.tile[data-tile]').length > 2);
    const ids = fams[0].findAll('.tile[data-tile]').map((t) => t.attributes('data-tile'));
    inventory.inventory = Object.fromEntries(ids.map((id, i) => [id, 1040 + i]));
    await settle();
    await fams[0].findAll('.tile')[1].trigger('click');
    await settle();
    const sides = () => [...document.querySelectorAll('.pl-editor .ed-mode button')].map((b) => [b.textContent, b.getAttribute('aria-pressed')]);
    const onReceived = [['Total', 'false'], ['Received', 'true']];
    expect(sides()).toEqual(onReceived);
    // one box a row, all of one kind (the stock beside it can't be typed in); the switch keeps the row
    expect(document.activeElement).toBe(boxOf(ids[1]));
    expect(document.querySelectorAll('.pl-editor .ed-row input')).toHaveLength(ids.length);
    expect(document.querySelectorAll('.pl-editor input.ed-set')).toHaveLength(0);
    await switchTo('set');
    expect(document.activeElement).toBe(totalOf(ids[1]));
    expect(document.querySelectorAll('.pl-editor .ed-row input')).toHaveLength(ids.length);
    expect(document.querySelectorAll('.pl-editor input.ed-add')).toHaveLength(0);
    expect(ids.map((id) => totalOf(id).value)).toEqual(ids.map((_, i) => (1040 + i).toLocaleString('en-US')));
    totalOf(ids[0]).focus();
    for (const [i, id] of ids.entries()) {
      expect(document.activeElement, `row ${i + 1}`).toBe(totalOf(id)); // no click in between
      await typeInto(document.activeElement, String(10 + i));
      key(document.activeElement, 'Enter');
      await settle();
    }
    // Enter in the last box ends the typing: the same card, no box and no button has the focus
    expect(document.activeElement.className).toBe('ed-foot');
    expect(totalOf(ids[0])).not.toBeNull();
    // a card clicked is a new one: Received again, also the same card after closing it
    await fams[1].find('.tile').trigger('click');
    await settle();
    expect(sides()).toEqual(onReceived);
    expect(document.activeElement.matches('input.ed-add')).toBe(true);
    await switchTo('set');
    key(document.activeElement, 'Escape');
    await settle();
    expect(document.querySelector('.pl-editor')).toBeNull();
    await fams[1].find('.tile').trigger('click');
    await settle();
    expect(sides()).toEqual(onReceived);
    expect(inventory.inventory[ids[0]]).toBe(1040); // nothing saved yet
    saveBtn().click();
    await settle();
    expect(ids.map((id) => inventory.inventory[id])).toEqual(ids.map((_, i) => 10 + i));
    expect(w.vm.$.setupState.m.history.log().length).toBe(1);
  });

  it('Enter in the last box ends the typing there: no other card, no Save, however often it is pressed', async () => {
    seed(2);
    const w = await open();
    const fam = w.findAll('.fam:not(.single)')[1]; // cards before and after it
    const ids = fam.findAll('.tile[data-tile]').map((t) => t.attributes('data-tile'));
    await fam.find('.tile').trigger('click');
    await settle();
    key(document.activeElement, 'Enter', { shiftKey: true }); // the first box: nothing above it
    await settle();
    expect(document.activeElement).toBe(boxOf(ids[0]));
    for (const text of ['', '3']) { // with nothing typed as well
      boxOf(ids.at(-1)).focus();
      if (text) await typeInto(boxOf(ids.at(-1)), text);
      for (let k = 0; k < 3; k++) { key(document.activeElement, 'Enter'); await settle(); }
      expect(document.activeElement.className).toBe('ed-foot');
      expect(boxOf(ids[0])).not.toBeNull();
    }
    expect(boxOf(ids.at(-1)).value).toBe('3');
    expect(saveBtn().textContent.trim()).toBe('Save 1');
    expect(inventory.inventory).toEqual({});
    key(document.activeElement, 'Escape'); // the keys still work from there
    await settle();
    expect(document.querySelector('.pl-editor')).toBeNull();
  });

  it('a switch never changes what a typed number means; an emptied box gives back what was typed before it', async () => {
    seed(1);
    const w = await open();
    const [id, next] = w.find('.fam:not(.single)').findAll('.tile[data-tile]').map((t) => t.attributes('data-tile'));
    inventory.inventory = { [id]: 40, [next]: 50 };
    await settle();
    await w.find(`.tile[data-tile="${id}"]`).trigger('click');
    await settle();
    const need = (x = id) => document.querySelector(`.pl-editor input[data-id="${x}"]`).closest('.ed-row').querySelector('.ed-need.live')?.textContent.trim();
    await typeInto(boxOf(id), '20');
    await switchTo('set');
    expect([need(), totalOf(id).value]).toEqual(['40 → 60', '60']); // 20 received, not a total of 20
    totalOf(next).focus();
    await typeInto(totalOf(next), '35');
    await switchTo('add');
    expect(boxOf(id).value).toBe('20');
    expect([need(next), boxOf(next).value, boxOf(next).placeholder]).toEqual(['50 → 35 (-15)', '', 'Total 35']); // not 35 received
    await typeInto(boxOf(next), '7');
    expect(need(next)).toBe('50 → 57'); // typed last
    await typeInto(boxOf(next), '');
    expect(need(next)).toBe('50 → 35 (-15)'); // a slip: the total typed before it is back
    saveBtn().click();
    await settle();
    expect(inventory.inventory).toMatchObject({ [id]: 60, [next]: 35 });
  });

  it('each side refuses the other\'s number; Fix shows it on the side it was typed on', async () => {
    seed(1);
    const w = await open();
    const [id, next] = w.find('.fam:not(.single)').findAll('.tile[data-tile]').map((t) => t.attributes('data-tile'));
    inventory.inventory = { [id]: 40 };
    await settle();
    await w.find(`.tile[data-tile="${id}"]`).trigger('click');
    await settle();
    const need = () => document.querySelector('.pl-editor .ed-need.live')?.textContent.trim();
    await typeInto(boxOf(id), '=339');
    expect([need(), boxOf(id).classList.contains('invalid')]).toEqual(['Numbers only', true]);
    await typeInto(boxOf(id), '-5');
    expect(need()).toContain('switch to Total');
    await switchTo('set'); // as it says: the count to type over, the refused number gone
    expect([document.activeElement, totalOf(id).value, need()]).toEqual([totalOf(id), '40', undefined]);
    await typeInto(totalOf(id), ''); // blank keeps the count, 0 clears it
    expect(need()).toBeUndefined();
    await typeInto(totalOf(id), '0');
    expect(need()).toBe('40 → 0 (-40)');
    await typeInto(totalOf(id), '1.5');
    expect(totalOf(id).classList.contains('invalid')).toBe(true);
    // left behind on another row, the switch the other way: Fix goes back to the side it can be read on
    totalOf(next).focus();
    await switchTo('add');
    expect(saveBtn().textContent.trim()).toBe('Fix');
    saveBtn().click();
    await settle();
    expect(document.activeElement).toBe(totalOf(id));
    expect(totalOf(id).value).toBe('1.5');
    await typeInto(totalOf(id), '36');
    saveBtn().click();
    await settle();
    expect(inventory.inventory[id]).toBe(36);
  });

  it('Esc puts back what the box held, then closes; what was typed stays for the next time', async () => {
    seed(1);
    const w = await open();
    const tile = w.find('.fam:not(.single) .tile[data-tile]');
    const id = tile.attributes('data-tile');
    await tile.trigger('click');
    await settle();
    await typeInto(document.activeElement, '20');
    key(document.activeElement, 'Enter');
    await settle();
    boxOf(id).focus();
    await typeInto(boxOf(id), '999');
    key(boxOf(id), 'Escape');
    await settle();
    expect(boxOf(id).value).toBe('20');
    key(boxOf(id), 'Escape');
    await settle();
    expect(document.querySelector('.pl-editor')).toBeNull();
    w.unmount();
    // another page, or a reload: still typed, still not in the stock
    const again = await open();
    expect(again.find(`.tile[data-tile="${id}"] .own`).text()).toBe('→20');
    expect(inventory.inventory).toEqual({});
  });

  it('with numbers unsaved, nothing else touches the stock: undo and Complete say to save first', async () => {
    seed(1);
    const w = await open();
    const vm = w.vm.$.setupState.m;
    const id = w.find('.fam:not(.single) .tile[data-tile]').attributes('data-tile');
    vm.drafts.put(id, '5');
    vm.drafts.save();
    vm.drafts.put(id, '9');
    await settle();
    key(document.body, 'z', { metaKey: true });
    await settle();
    expect(inventory.inventory[id]).toBe(5);
    expect(w.find('.pl-toast').text()).toBe('1 material is not saved yet. Save or cancel it first.');
    expect(w.find('.undo-btn').exists()).toBe(false);
    await w.findAll('.rail .goal')[0].trigger('click');
    await w.find('.rail .complete').trigger('click');
    await settle();
    const [first, second] = document.querySelectorAll('.done-menu .dm-opt');
    expect(first.tagName).toBe('DIV'); // not a button
    expect(first.textContent).toContain('Save or cancel it first');
    expect(second.textContent).toContain('Mark as done only');
  });

  it('a typo is refused on its own row, and Save goes to it instead of saving the rest', async () => {
    seed(1);
    const w = await open();
    const tiles = w.findAll('.fam:not(.single)')[0].findAll('.tile[data-tile]');
    const [id, next] = tiles.map((t) => t.attributes('data-tile'));
    await tiles[0].trigger('click');
    await settle();
    const box = document.activeElement;
    await typeInto(box, '-3');
    key(box, 'Enter');
    await settle();
    expect(document.activeElement).toBe(box); // stays
    expect(box.classList.contains('invalid')).toBe(true);
    expect(box.closest('.ed-row').textContent).toContain('To lower it, switch to Total above');
    boxOf(next).focus();
    await typeInto(boxOf(next), '4');
    expect(saveBtn().textContent.trim()).toBe('Fix');
    saveBtn().click();
    await settle();
    expect(inventory.inventory).toEqual({});
    expect(document.activeElement.dataset.id).toBe(id);
    await typeInto(boxOf(id), '3');
    saveBtn().click();
    await settle();
    expect(inventory.inventory).toEqual({ [id]: 3, [next]: 4 });
  });

  it('Tab goes through the boxes, Cancel, Save, close and the switch, and stays in the editor', async () => {
    seed(1);
    const w = await open();
    await w.findAll('.fam:not(.single)')[0].find('.tile').trigger('click');
    await settle();
    const boxes = [...document.querySelectorAll('.pl-editor .ed-row input')];
    expect(boxes.length).toBeGreaterThan(2);
    await typeInto(boxes[0], '1');
    // what Tab reaches, in order: close, the switch, the boxes with nothing between them, Cancel, Save
    const reach = [...document.querySelectorAll('.pl-editor button, .pl-editor input')].filter((el) => el.tabIndex !== -1 && !el.disabled);
    expect(reach).toEqual([
      document.querySelector('.pl-editor .ed-close'), ...document.querySelectorAll('.pl-editor .ed-mode button'),
      ...boxes, document.querySelector('.pl-editor .ss-cancel'), saveBtn(),
    ]);
    // the ends meet instead of leaving the editor
    const tab = (mods) => {
      const e = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, ...mods });
      document.activeElement.dispatchEvent(e);
      return e.defaultPrevented;
    };
    saveBtn().focus();
    expect(tab()).toBe(true);
    expect(document.activeElement).toBe(reach[0]);
    expect(tab({ shiftKey: true })).toBe(true);
    expect(document.activeElement).toBe(saveBtn());
    boxes[0].focus();
    expect(tab()).toBe(false); // between them: the browser's own order
  });

  it('clicking a goal shows only its materials; Complete offers deduct or mark-only', async () => {
    seed(3);
    const w = await open();
    const vm = w.vm.$.setupState.m;
    const [g0] = vm.goals;
    const own = Object.keys(g0.materials).filter((id) => !Number.isNaN(Number(id)));
    await w.findAll('.rail .goal')[0].trigger('click');
    await settle();
    const shown = new Set(w.findAll('.tile[data-tile]').map((t) => t.attributes('data-tile')));
    own.forEach((id) => expect(shown.has(id)).toBe(true));
    expect(w.find('.focus-bar').text()).toContain(g0.name);

    // give it everything: it is ready, and its complete button opens the two choices
    const owned = {};
    Object.entries(g0.materials).forEach(([id, q]) => {
      if (Number.isNaN(Number(id))) {
        const top = vm.expCats[id][0];
        owned[top.id] = Math.ceil(q / top.value);
      } else owned[id] = q;
    });
    inventory.inventory = owned;
    await settle();
    expect(vm.goalState(g0.key).ready).toBe(true);
    await w.find('.rail .goal .complete').trigger('click');
    await settle();
    const menu = document.querySelector('.done-menu');
    expect(menu).not.toBeNull();
    const opts = [...menu.querySelectorAll('.dm-opt')];
    expect(opts.map((o) => o.textContent)).toEqual([expect.stringContaining('Complete and use the materials'), expect.stringContaining('Mark as done only')]);
    opts[0].click();
    await settle();
    expect(Object.keys(inventory.inventory).length).toBe(0); // exactly what it needed, all used
    expect(vm.hiddenGoals.map((g) => g.key)).toEqual([g0.key]);
    expect(w.find('.hidden-toggle').text()).toContain('Hidden goals 1');
    await w.get('.hidden-toggle').trigger('click');
    expect(w.find('.rail.expanded .hidden-list').exists()).toBe(true);
    await w.get('.hidden-toggle').trigger('click');
    expect(w.find('.rail.expanded').exists()).toBe(false);
  });

  // selecting a row ignores its buttons for a moment (the second click of a double click)
  const pickRow = async (w, i) => {
    await w.findAll('.rail .goal')[i].trigger('click');
    await new Promise((r) => setTimeout(r, 380));
    await settle();
    return w.findAll('.rail .goal')[i];
  };

  it('the selected goal: one Complete, its actions in words under its name', async () => {
    seed(3);
    const w = await open();
    expect(w.findAll('.goal-acts').length).toBe(0);
    expect(w.findAll('.rail .complete').length).toBe(0); // nothing is ready
    const row = await pickRow(w, 1);
    expect(w.findAll('.rail .complete').length).toBe(1);
    expect(row.findAll('.complete').length).toBe(1);
    expect(w.findAll('.goal-acts').length).toBe(1);
    const buttons = row.findAll('.goal-acts button');
    expect(buttons.map((b) => b.text())).toEqual(['Edit', 'Hide', 'Delete', 'To top', '', '']);
    // the two arrows are the only icons; every button says which goal it acts on
    const name = row.find('.gname').text();
    buttons.forEach((b) => expect(b.attributes('aria-label')).toContain(name));
    // no other row has a second set
    expect(w.findAll('.rail .goal')[0].find('.goal-acts').exists()).toBe(false);
  });

  it('a double click on a goal presses none of the buttons that opened under it', async () => {
    seed(3);
    const w = await open();
    const row = w.findAll('.rail .goal')[0];
    await row.trigger('click');
    await row.findAll('.goal-acts button')[1].trigger('click'); // Hide, at once
    await settle();
    expect(planner.goals.every((g) => !g.isHidden)).toBe(true);
  });

  it('back to every goal: the list\'s first row, the button over the cards, or a click on nothing', async () => {
    seed(3);
    const w = await open();
    const focused = () => w.find('.focus-bar').exists();
    const pick = async () => { await w.findAll('.rail .goal')[1].trigger('click'); await settle(); expect(focused()).toBe(true); };
    const all = w.find('.rail-all');
    expect(all.text()).toBe('Materials of all 3 goals');
    expect(all.attributes('aria-pressed')).toBe('true');
    await pick();
    expect(all.attributes('aria-pressed')).toBe('false');
    await all.trigger('click');
    expect(focused()).toBe(false);
    await pick();
    await w.find('.fb-all').trigger('click');
    expect(focused()).toBe(false);
    for (const blank of ['.pl-head h1', '.layout', '.mats']) {
      await pick();
      await w.find(blank).trigger('pointerdown');
      await w.find(blank).trigger('click');
      expect(focused(), blank).toBe(false);
    }
    // a card is not nothing
    await pick();
    await w.find('.mats .tile').trigger('click');
    await settle();
    expect(focused()).toBe(true);
    // a click that closes the editor does only that
    await w.find('.pl-head h1').trigger('pointerdown');
    await w.find('.pl-head h1').trigger('click');
    await settle();
    expect(document.querySelector('.pl-editor')).toBeNull();
    expect(focused()).toBe(true);
  });

  it('what was set on the page is still set after another page: toggles, opened parts, the search', async () => {
    seed(3);
    let w = await open();
    await w.find('.pl-head .check input').setValue(true);
    await w.find('.rail .check input').setValue(true);
    await w.find('.summary').trigger('click');
    await w.find('input.search').setValue('a');
    w.unmount();
    w = await open();
    expect(w.find('.pl-head .check input').element.checked).toBe(true);
    expect(w.find('.rail .check input').element.checked).toBe(true);
    expect(w.find('.summary').attributes('aria-expanded')).toBe('true');
    expect(w.find('input.search').element.value).toBe('a');
  });

  it('every category has a heading of its own over its own cards, with "short only" and with one goal too', async () => {
    seed(3);
    const w = await open();
    const vm = w.vm.$.setupState.m;
    const categoryOf = (f) => vm.byId[f.querySelector('.tile').dataset.tile].Category;
    const check = () => {
      const boxes = [...document.querySelectorAll('.mats .sec-box')];
      expect(boxes.length).toBeGreaterThan(3);
      boxes.forEach((box) => {
        const key = box.querySelector('h3.sec').dataset.sec;
        const cards = [...box.querySelectorAll('.fam')];
        expect(cards.length, key).toBeGreaterThan(0); // no name without a card under it
        expect([...new Set(cards.map(categoryOf))], key).toEqual([key]);
      });
      const heads = boxes.map((b) => b.querySelector('h3.sec').dataset.sec);
      expect(new Set(heads).size).toBe(heads.length);
    };
    check();
    await w.find('.pl-head .check input').setValue(true);
    check();
    await w.find('.rail .goal').trigger('click');
    await settle();
    check();
  });

  it('every card says how long it takes, a section with several the total', async () => {
    seed(3);
    const w = await open();
    const vm = w.vm.$.setupState.m;
    const fam = w.findAll('.fam').find((f) => /^forgery::/.test(f.attributes('data-fam')));
    const e = vm.total.est.byCard[fam.attributes('data-fam')];
    expect(Number(e.run)).toBeGreaterThan(0);
    expect(fam.find('.fam-est').text()).toBe(`~${e.date} days · ${e.run} runs · ${e.resin.toLocaleString('en-US')} stamina`);
    const head = w.findAll('h3.sec').find((h) => h.attributes('data-sec').includes('forgery'));
    expect(head.find('.sec-est').text()).toMatch(/^~\d+ days$/);
    // each boss material has its own time, the weekly ones in weeks
    const weekly = w.findAll('.fam').filter((f) => /^weekly/.test(vm.byId[f.find('.tile').attributes('data-tile')]?.Category || ''));
    weekly.forEach((f) => expect(f.find('.fam-est').text()).toMatch(/wk/));
  });

  it('Hide, Undo, Cancel undo: each is one press and does what it says', async () => {
    seed(3);
    const w = await open();
    const vm = w.vm.$.setupState.m;
    const key0 = vm.goals[0].key;
    const row = await pickRow(w, 0);
    await row.findAll('.goal-acts button')[1].trigger('click');
    await settle();
    expect(vm.hiddenGoals.map((g) => g.key)).toEqual([key0]);
    expect(w.find('.focus-bar').exists()).toBe(false); // not another goal's materials instead
    expect(w.find('.redo-btn').exists()).toBe(false);

    await w.find('.undo-btn').trigger('click');
    await settle();
    expect(vm.goals[0].key).toBe(key0);
    expect(w.find('.redo-btn').text()).toBe('Cancel undo');
    await w.find('.redo-btn').trigger('click');
    await settle();
    expect(vm.hiddenGoals.map((g) => g.key)).toEqual([key0]);
    expect(w.find('.redo-btn').exists()).toBe(false);
    // the same from the keyboard
    key(document.body, 'z', { metaKey: true });
    await settle();
    expect(vm.hiddenGoals.length).toBe(0);
    key(document.body, 'z', { metaKey: true, shiftKey: true });
    await settle();
    expect(vm.hiddenGoals.map((g) => g.key)).toEqual([key0]);
  });

  it('Complete on a goal that is not selected leaves the board as it is', async () => {
    seed(1);
    const id = realChars[1].game_id;
    const boss = String(Object.values(ww.getData('materials').boss)[0].game_id);
    // settings that still cost nothing: ready from the start
    planner.updateCharacterSettings(id, ww.config.createCharacterInitialSettings());
    planner.addGoal({ id, type: 'character', materials: {} });
    inventory.inventory = { [boss]: 1 };
    const w = await open();
    const ready = w.findAll('.rail .goal').find((r) => r.classes('ready'));
    await ready.find('.complete').trigger('click');
    await settle();
    expect(document.querySelector('.done-menu')).not.toBeNull();
    expect(w.find('.focus-bar').exists()).toBe(false);
  });

  it('the growth dialog opens outside .pl (its own tile sizes) and Esc closes it, not the goal', async () => {
    seed(2);
    const w = await open();
    const row = await pickRow(w, 0);
    await row.findAll('.goal-acts button')[0].trigger('click'); // Edit
    await settle();
    const dialog = document.querySelector('.ui-dialog.dlg');
    expect(dialog).not.toBeNull();
    expect(dialog.closest('.pl')).toBeNull(); // .pl .art is the board's 64px tile
    expect(dialog.contains(document.activeElement)).toBe(true);
    key(document.activeElement, 'Escape');
    await settle();
    expect(document.querySelector('.ui-dialog.dlg')).toBeNull();
    expect(w.find('.focus-bar').exists()).toBe(true); // the goal behind it is still selected
  });

  it('the summary opens the estimate breakdown', async () => {
    seed(2);
    const w = await open();
    expect(w.find('.summary').text()).toContain('All 2 goals');
    expect(w.find('.summary .eta').exists()).toBe(true);
    expect(w.find('.est-panel').isVisible()).toBe(false);
    await w.find('.summary').trigger('click');
    expect(w.find('.est-panel').isVisible()).toBe(true);
    expect(w.findAll('.est-row').length).toBeGreaterThan(3);
  });

  // No sheet has a Boxes tab yet: a box and a substitute made up from two real WW materials
  const withBoxes = (boxes) => { current.game = { ...ww, getData: (t) => (t === 'boxes' ? boxes : ww.getData(t)) }; };
  const ids = () => {
    const boss = Object.values(ww.getData('materials').boss);
    return { box: String(boss[5].game_id), sub: String(boss[6].game_id) };
  };

  it('owned boxes: the plan says which to open; Open takes them and adds what they hold', async () => {
    seed(1);
    const bossIds = new Set(Object.values(ww.getData('materials').boss).map((m) => String(m.game_id)));
    const [bossId, qty] = Object.entries(planner.goals[0].materials).find(([id]) => bossIds.has(id));
    const { box } = ids();
    withBoxes({ [box]: { game_id: box, type: 'fixed', contents: [{ game_id: bossId, qty: 10 }] } });
    inventory.inventory = { [box]: 5 };
    const w = await open();
    const vm = w.vm.$.setupState.m;
    // the box is not counted as owned: the card still shows the shortage
    expect(vm.total.shortages[bossId]).toBe(qty);
    const row = w.find('.plan-panel .plan-row');
    expect(row.exists()).toBe(true);
    const count = Math.ceil(qty / 10);
    expect(row.text()).toContain(`×${count}`);
    expect(w.find(`.tile[data-tile="${bossId}"] .cover`).exists()).toBe(true);
    await row.find('.open-btn').trigger('click');
    await settle();
    expect(inventory.inventory[box] || 0).toBe(5 - count);
    expect(inventory.inventory[bossId]).toBe(count * 10);
    expect(vm.total.shortages[bossId]).toBeUndefined();
    expect(vm.history.log()[0].label).toContain(`×${count}`);
    // one undo puts both back
    vm.history.undo();
    expect(inventory.inventory).toEqual({ [box]: 5 });
  });

  it('owned substitutes cover a shortage: the goal can be completed, the card keeps its number', async () => {
    seed(1);
    const g = planner.goals[0];
    const bossIds = new Set(Object.values(ww.getData('materials').boss).map((m) => String(m.game_id)));
    const [bossId, qty] = Object.entries(g.materials).find(([id]) => bossIds.has(id));
    const { sub } = ids();
    withBoxes({ [sub]: { game_id: sub, type: 'substitute', contents: [{ game_id: bossId, cost: 1 }] } });
    // everything but the boss material
    const owned = {};
    const w0 = await open();
    const vm0 = w0.vm.$.setupState.m;
    Object.entries(g.materials).forEach(([id, q]) => {
      if (id === bossId) return;
      if (vm0.isExp(id)) { const top = vm0.expCats[id][0]; owned[top.id] = Math.ceil(q / top.value); } else owned[id] = q;
    });
    w0.unmount(); wrapper = null;
    inventory.inventory = { ...owned, [sub]: qty };
    const w = await open();
    const vm = w.vm.$.setupState.m;
    expect(vm.total.shortages[bossId]).toBe(qty); // the card still reports it
    expect(w.find('.plan-panel').text()).toContain(`×${qty}`);
    expect(vm.goalState(vm.goals[0].key).ready).toBe(true); // the game lets the upgrade through
    const done = vm.completionOf(vm.goals[0].key);
    expect(done.validation.canComplete).toBe(true);
    expect(done.validation.substitutesUsed).toEqual([expect.objectContaining({ substituteId: sub, count: qty })]);
    vm.completeGoal(vm.goals[0].key, true);
    expect(inventory.inventory[sub]).toBeUndefined(); // spent
  });

  it('a tab Complete in the growth dialog is its own entry; ⌘Z takes back exactly that, once', async () => {
    const c = realChars[0];
    const id = c.game_id;
    planner.updateCharacterSettings(id, { ...ww.config.createCharacterInitialSettings(), currentLevel: '1', targetLevel: '1' });
    planner.addGoal({ id, type: 'character', materials: {} });
    const w = await open();
    const page = w.vm.$.setupState;
    const vm = page.m;
    page.openDialog(`character_${id}`);
    await settle();
    // in the dialog: a new target, then Complete on its level tab
    page.currentSettings.targetLevel = '20';
    page.updateCharacter();
    const materials = planner.calculateAllMaterials(id, 'character');
    const owned = {};
    Object.entries(materials).forEach(([mid, q]) => {
      if (vm.isExp(mid)) { const top = vm.expCats[mid][0]; owned[top.id] = Math.ceil(q / top.value) + 1; } else owned[mid] = q + 1;
    });
    inventory.inventory = { ...owned };
    const pending = page.handleCompleteTab({ tabType: 'level', materials, settingsUpdate: { currentLevel: '20' } });
    await settle();
    useConfirm().accept();
    await pending;
    page.closeDialog();
    await settle();

    const labels = vm.history.log().map((e) => e.label);
    expect(labels).toEqual([expect.stringMatching(/: completed Level$/), expect.stringMatching(/^Edited .* targets$/)]);
    expect(planner.characterSettings[id].currentLevel).toBe('20');
    const spent = { ...inventory.inventory };

    key(document.body, 'z', { metaKey: true });
    await settle();
    expect(inventory.inventory).toEqual(owned); // the tab Complete, and only it
    expect(planner.characterSettings[id]).toMatchObject({ currentLevel: '1', targetLevel: '20' });
    const [tab] = vm.history.log();
    expect(tab.undone).toBe(true);
    expect(vm.revertEntry(tab.seq)).toBeNull(); // nothing refunded a second time
    expect(inventory.inventory).toEqual(owned);
    expect(spent).not.toEqual(owned);

    key(document.body, 'z', { metaKey: true });
    await settle();
    expect(planner.characterSettings[id]).toMatchObject({ currentLevel: '1', targetLevel: '1' });
  });
});

