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
  setActivePinia(createPinia());
  resetPlannerHistory();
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

  it('click a tile → its box has the cursor; a number + Enter adds it and moves on; undo puts it back', async () => {
    seed(2);
    const w = await open();
    const fam = w.findAll('.fam:not(.single)')[0];
    const tiles = fam.findAll('.tile[data-tile]');
    const id = tiles[1].attributes('data-tile');
    await tiles[1].trigger('click');
    await settle();
    expect(document.querySelector('.pl-editor')).not.toBeNull();
    let box = document.activeElement;
    expect(box.matches('input.ed-add')).toBe(true);
    expect(box.dataset.id).toBe(id);

    await typeInto(box, '20');
    expect(document.querySelector('.pl-editor .ed-need.live').textContent).toContain('+20 → 20');
    key(box, 'Enter');
    await settle();
    expect(inventory.inventory[id]).toBe(20);
    expect(document.activeElement.dataset.id).toBe(tiles[2].attributes('data-tile')); // next tier
    expect(w.find('.pl-toast').text()).toContain('+20 (0 → 20)');

    // "=N" overwrites
    box = document.querySelector(`.pl-editor input.ed-add[data-id="${id}"]`);
    box.focus();
    await typeInto(box, '=5');
    key(box, 'Enter');
    await settle();
    expect(inventory.inventory[id]).toBe(5);

    // ⌘Z / Ctrl+Z: the overwrite, then the add
    key(document.activeElement, 'z', { metaKey: true, ctrlKey: true });
    await settle();
    expect(inventory.inventory[id]).toBe(20);
    await w.find('.undo-btn').trigger('click');
    await settle();
    expect(inventory.inventory[id]).toBeUndefined();
  });

  it('a typo is refused on its own row and nothing is saved', async () => {
    seed(1);
    const w = await open();
    const tile = w.find('.fam .tile[data-tile]');
    const id = tile.attributes('data-tile');
    await tile.trigger('click');
    await settle();
    const box = document.activeElement;
    await typeInto(box, '-3');
    key(box, 'Enter');
    await settle();
    expect(document.activeElement).toBe(box); // stays
    expect(box.classList.contains('invalid')).toBe(true);
    expect(box.closest('.ed-row').textContent).toContain('To lower it, write the total after =');
    expect(inventory.inventory[id]).toBeUndefined();
  });

  it('Tab goes through the received boxes in order and stays in the editor', async () => {
    seed(1);
    const w = await open();
    const fam = w.findAll('.fam:not(.single)')[0];
    await fam.find('.tile').trigger('click');
    await settle();
    const boxes = [...document.querySelectorAll('.pl-editor input.ed-add')];
    expect(boxes.length).toBeGreaterThan(2);
    // the stock buttons are skipped by Tab: only boxes and the close button take focus
    expect([...document.querySelectorAll('.pl-editor .ed-own')].every((b) => b.tabIndex === -1)).toBe(true);
    // what Tab can reach inside the editor, in order: the close button, then box 1, 2, 3…
    const focusables = [...document.querySelectorAll('.pl-editor button, .pl-editor input')].filter((el) => el.tabIndex !== -1);
    expect(focusables).toEqual([document.querySelector('.pl-editor .ed-close'), ...boxes]);
    // after the last box Tab wraps round instead of leaving the editor, and Shift+Tab back
    boxes.at(-1).focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    boxes.at(-1).dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focusables[0]);
    const back = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    focusables[0].dispatchEvent(back);
    expect(back.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(boxes.at(-1));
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

