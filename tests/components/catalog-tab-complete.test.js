import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * Tab Complete inside the growth dialog does the same on the Character and Weapon pages as on the
 * Planner (real WW data, real stores, the real dialogs): the stock pays the tab's materials after a
 * confirm, current = target, and it is one entry in the change log. The Character page used to drop
 * the event (the button did nothing) and the Weapon page set the level without paying anything.
 */
const { current, toasts } = vi.hoisted(() => {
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
  return { current: { game: null }, toasts: [] };
});

vi.mock('vue3-toastify', () => ({
  toast: Object.assign((m) => toasts.push(['info', m]), {
    success: (m) => toasts.push(['success', m]), error: (m) => toasts.push(['error', m]), info: (m) => toasts.push(['info', m]),
  }),
}));
vi.mock('@/composables/useLocale', async () => {
  const { ui } = (await import('@/locales/en.json')).default;
  return { useLocale: () => ({ tUI: (k) => ui[k] ?? k, tMaterial: (_i, n) => n, tCharacter: (_i, n) => n, tWeapon: (_i, n) => n, tSkill: (_k, n) => n, loadGameLocales: async () => {}, locale: { value: 'en' } }) };
});
vi.mock('@/store/game', () => ({
  useGameStore: () => ({
    get currentGameId() { return current.game.id; },
    get currentGameConfig() { return current.game.config; },
    get currentGame() { return current.game; },
    get filters() { return current.game.config.filters; },
    get formFields() { return current.game.config.formFields; },
    getData: (t) => current.game.getData(t),
    getComponent: (name) => current.game.components?.[name] ?? null,
    switchGame: (id) => { current.game = getGame(id); return true; },
  }),
}));

import { getGame } from '@/games';
import { usePlannerStore } from '@/store/planner';
import { useInventoryStore } from '@/store/inventory';
import { resetStockDrafts } from '@/composables/useStockDrafts';
import { resetPlannerHistory, usePlannerHistory } from '@/composables/usePlannerHistory';
import { useConfirm } from '@/composables/useConfirm';
import { useGameSwitch } from '@/composables/useGameSwitch';
import CharacterView from '@/views/CharacterView.vue';
import WeaponView from '@/views/WeaponView.vue';

const ww = getGame('wutheringwave');
const ff = ww.config.formFields;
const char = Object.values(ww.getData('characters')).find((c) => c.rarity && c.weapon_type !== 'unknown');
const weapon = Object.values(ww.getData('weapons')).find((w) => w.rarity && w.weapon_type !== 'unknown');

let planner; let inventory; let wrapper;
const settle = async () => { await flushPromises(); await nextTick(); await new Promise((r) => setTimeout(r, 0)); await nextTick(); };
const log = () => usePlannerHistory().log().map((e) => e.label);
// enough of everything the materials ask for (EXP as its biggest item), one spare each
const stockFor = (materials) => {
  const out = {};
  const db = ww.getData('materials');
  Object.entries(materials).filter(([id]) => id !== 'processed').forEach(([id, q]) => {
    const exp = db[id] && Object.values(db[id]).filter((m) => m.value > 0).sort((a, b) => b.value - a.value)[0];
    if (exp) out[String(exp.game_id)] = Math.ceil(q / exp.value) + 1;
    else out[id] = q + 1;
  });
  return out;
};

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  resetPlannerHistory();
  resetStockDrafts();
  toasts.length = 0;
  current.game = ww;
  planner = usePlannerStore();
  planner.currentGameId = 'wutheringwave';
  inventory = useInventoryStore();
  inventory.currentGameId = 'wutheringwave';
});
afterEach(() => { wrapper?.unmount(); wrapper = null; document.body.innerHTML = ''; });

describe('tab Complete outside the Planner', () => {
  it('Character page: the level tab\'s Complete pays the stock, sets current = target and is logged', async () => {
    const target = ff.characterLevelItems[3].value;
    planner.updateCharacterSettings(char.game_id, { ...ww.config.createCharacterInitialSettings(), currentLevel: '1', targetLevel: target });
    planner.addGoal({ id: char.game_id, type: 'character', materials: planner.calculateAllMaterials(char.game_id, 'character') });
    const level = planner.calculateMaterialParts(char.game_id, 'character')['character.level'];
    const owned = stockFor(level);
    inventory.inventory = { ...owned };

    wrapper = mount(CharacterView, { attachTo: document.body });
    wrapper.vm.$.setupState.openDialog(char);
    await settle();
    const button = wrapper.find('.complete-tab-btn');
    expect(button.exists()).toBe(true);
    await button.trigger('click');
    await settle();
    useConfirm().accept();
    await settle();

    expect(planner.characterSettings[char.game_id].currentLevel).toBe(target);
    expect(inventory.inventory).not.toEqual(owned);
    Object.keys(level).filter((id) => typeof owned[id] === 'number').forEach((id) => expect(inventory.inventory[id] ?? 0).toBeLessThan(owned[id]));
    expect(log()).toEqual([expect.stringMatching(/: completed Level$/)]);
    expect(toasts).toContainEqual(['success', expect.stringMatching(/completed Level$/)]);
  });

  it('Weapon page: Complete pays the stock (it used to only set the level)', async () => {
    const target = ff.weaponLevelItems[3].value;
    planner.updateWeaponSettings(weapon.game_id, { currentLevel: '1', targetLevel: target });
    const materials = planner.calculateAllMaterials(weapon.game_id, 'weapon');
    planner.addGoal({ id: weapon.game_id, type: 'weapon', materials });
    const owned = stockFor(materials);
    inventory.inventory = { ...owned };

    wrapper = mount(WeaponView, { attachTo: document.body });
    wrapper.vm.$.setupState.openDialog(weapon);
    await settle();
    await wrapper.find('.complete-tab-btn').trigger('click');
    await settle();
    useConfirm().accept();
    await settle();

    expect(planner.weaponSettings[weapon.game_id].currentLevel).toBe(target);
    expect(inventory.inventory).not.toEqual(owned);
    expect(log()).toEqual([expect.stringMatching(/: completed Level$/)]);
  });

  it('Weapon page: without the stock nothing changes and the shortage is named', async () => {
    const target = ff.weaponLevelItems[3].value;
    planner.updateWeaponSettings(weapon.game_id, { currentLevel: '1', targetLevel: target });
    planner.addGoal({ id: weapon.game_id, type: 'weapon', materials: planner.calculateAllMaterials(weapon.game_id, 'weapon') });

    wrapper = mount(WeaponView, { attachTo: document.body });
    wrapper.vm.$.setupState.openDialog(weapon);
    await settle();
    await wrapper.find('.complete-tab-btn').trigger('click');
    await settle();

    expect(planner.weaponSettings[weapon.game_id].currentLevel).toBe('1');
    expect(log()).toEqual([]);
    expect(toasts.map(([kind]) => kind)).toEqual(['error']);
  });

  it('with stock numbers typed but not saved, Complete says to save them first and pays nothing', async () => {
    const target = ff.weaponLevelItems[3].value;
    planner.updateWeaponSettings(weapon.game_id, { currentLevel: '1', targetLevel: target });
    const materials = planner.calculateAllMaterials(weapon.game_id, 'weapon');
    planner.addGoal({ id: weapon.game_id, type: 'weapon', materials });
    const owned = stockFor(materials);
    inventory.inventory = { ...owned };
    wrapper = mount(WeaponView, { attachTo: document.body });
    const { m } = wrapper.vm.$.setupState;
    m.drafts.put(Object.keys(owned)[0], '=1');
    wrapper.vm.$.setupState.openDialog(weapon);
    await settle();
    await wrapper.find('.complete-tab-btn').trigger('click');
    await settle();
    expect(toasts).toEqual([['info', expect.stringContaining('Save or cancel them first')]]);
    expect(inventory.inventory).toEqual(owned);
    expect(planner.weaponSettings[weapon.game_id].currentLevel).toBe('1');
  });

  it('Character page: editing a goal already in the plan is one log entry, made on close', async () => {
    planner.updateCharacterSettings(char.game_id, { ...ww.config.createCharacterInitialSettings(), currentLevel: '1', targetLevel: '20' });
    planner.addGoal({ id: char.game_id, type: 'character', materials: planner.calculateAllMaterials(char.game_id, 'character') });

    wrapper = mount(CharacterView, { attachTo: document.body });
    const page = wrapper.vm.$.setupState;
    page.openDialog(char);
    await settle();
    page.currentSettings.targetLevel = ff.characterLevelItems.at(-1).value;
    page.updateCharacter();
    expect(log()).toEqual([]); // not while the dialog is open
    page.closeDialog();
    expect(log()).toEqual([expect.stringMatching(/^Edited .* targets$/)]);
  });

  // Enter in the search box behind an open dialog used to swap the dialog for the first match,
  // and the first character's edits never reached the log
  it('Character page: Enter in the search box does nothing while a dialog is open', async () => {
    const [a, b] = Object.values(ww.getData('characters')).filter((c) => c.rarity && c.weapon_type !== 'unknown');
    [a, b].forEach((c) => {
      planner.updateCharacterSettings(c.game_id, { ...ww.config.createCharacterInitialSettings(), currentLevel: '1', targetLevel: '20' });
      planner.addGoal({ id: c.game_id, type: 'character', materials: planner.calculateAllMaterials(c.game_id, 'character') });
    });
    wrapper = mount(CharacterView, { attachTo: document.body });
    const page = wrapper.vm.$.setupState;
    page.openDialog(a);
    await settle();
    page.currentSettings.targetLevel = ff.characterLevelItems.at(-1).value;
    page.updateCharacter();
    page.query = b.display_name;
    await settle();
    page.openFirst();
    await settle();
    expect(page.selectedCharacter.game_id).toBe(a.game_id);
    page.closeDialog();
    expect(log()).toEqual([expect.stringMatching(/^Edited .* targets$/)]);
  });

  // A game switch with a dialog open used to log the edit in the new game with the old game's
  // snapshot: ⌘Z there wrote the old game's stock and goals into the new one
  it('Weapon page: switching games with the dialog open logs its edits in the game they were made in', async () => {
    const target = ff.weaponLevelItems[3].value;
    planner.updateWeaponSettings(weapon.game_id, { currentLevel: '1', targetLevel: '20' });
    planner.addGoal({ id: weapon.game_id, type: 'weapon', materials: planner.calculateAllMaterials(weapon.game_id, 'weapon') });
    inventory.inventory = { ww_item: 5 };
    wrapper = mount(WeaponView, { attachTo: document.body });
    const page = wrapper.vm.$.setupState;
    page.openDialog(weapon);
    await settle();
    page.currentSettings.targetLevel = target;
    page.updateweapon();

    await useGameSwitch().switchTo('endfield');
    await settle();
    expect(page.dialogVisible).toBe(false);
    expect(usePlannerHistory().log()).toEqual([]); // Endfield's log: nothing
    expect(usePlannerHistory().undo()).toBeFalsy();
    expect(inventory.inventory.ww_item).toBeUndefined();

    await useGameSwitch().switchTo('wutheringwave');
    await settle();
    expect(log()).toEqual([expect.stringMatching(/^Edited .* targets$/)]);
  });
});
