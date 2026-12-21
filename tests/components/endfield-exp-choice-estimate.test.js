import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { createPinia, setActivePinia } from 'pinia';

/**
 * Endfield's EXP dungeon drops early (Combat Record, Lv.1-60) and, from Lv.3, late (Cognitive
 * Carrier, Lv.61-90) EXP: the planner shows one combined estimate split per choice. On the real
 * Endfield config, materials and dungeon data:
 * - the split is switched on (it never was: the handler read `this.sharedDungeonCategories`
 *   with `this` = uiHandlers)
 * - owned EXP items count, each only towards its own category (they are level-bound)
 * - when early needs nothing more, the late card carries the estimate and the day total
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

vi.mock('@/composables/useLocale', () => ({
  useLocale: () => ({
    // keys echo back, except the notice whose {level} placeholder is under test
    tUI: (k) => (k === 'final.exp_requires_dungeon_level' ? 'from dungeon Lv.{level}' : k),
    tMaterial: (_i, n) => n,
    locale: { value: 'en' },
  }),
}));
vi.mock('@/store/game', () => ({
  useGameStore: () => ({
    get currentGameId() { return current.game.id; },
    get currentGameConfig() { return current.game.config; },
    get currentGame() { return current.game; },
    getData: (t) => current.game.getData(t),
  }),
}));

import { getGame } from '@/games';
import { useInventoryStore } from '@/store/inventory';
import { useUserProfileStore } from '@/store/userProfile';
import FinalMaterialNeeds from '@/components/planner/FinalMaterialNeeds.vue';

const endfield = getGame('endfield');
const dungeon = (lv) => endfield.config.dungeonData.player_exp[lv];
// The 10,000-EXP item of an EXP category (looked up, not hard-coded)
const item10k = (category) => String(Object.values(endfield.getData('materials')[category])
  .find((m) => m.value === 10000).game_id);
const EARLY = item10k('player_exp_early');
const LATE = item10k('player_exp_late');

// PlannerView's entries for EXP categories: the EXP total as `need`, nothing else
const expNeeds = (early, late) => Object.fromEntries(
  [['player_exp_early', early], ['player_exp_late', late]]
    .filter(([, need]) => need > 0)
    .map(([id, need]) => [id, { need, owned: 0, shortage: 0, synthesize: 0 }]),
);

const render = async (needs, owned, level = 5) => {
  useUserProfileStore().setDungeonLevel('forgery_skill', level);
  useInventoryStore().inventory = owned;
  const wrapper = mount(FinalMaterialNeeds, {
    props: { materials: needs },
    global: { stubs: { ItemDialog: true } },
  });
  await nextTick();
  return wrapper;
};

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  current.game = endfield;
});

describe('Endfield EXP — early/late split estimate', () => {
  it('is switched on for both EXP categories', () => {
    const { useChoiceSeparatedEstimates } = endfield.config.uiHandlers;
    expect(endfield.config.uiHandlers.useChoiceSeparatedEstimates({ name: 'player_exp_early' })).toBe(true);
    expect(endfield.config.uiHandlers.useChoiceSeparatedEstimates({ name: 'player_exp_late' })).toBe(true);
    expect(useChoiceSeparatedEstimates({ name: 'forgery' })).toBe(false);
  });

  it('Lv.5: owned early EXP is subtracted from the early need only', async () => {
    // Need 1,000,000 + 1,000,000, own 50 × 10,000 early → early 500,000, late 1,000,000
    const { early, late, stamina } = dungeon(5);
    const wrapper = await render(expNeeds(1000000, 1000000), { [EARLY]: 50 });

    expect(wrapper.find('.early-estimate .tier-label').text()).toContain('500,000 EXP');
    expect(wrapper.find('.late-estimate .tier-label').text()).toContain('1,000,000 EXP');
    const runs = Math.ceil(500000 / early) + Math.ceil(1000000 / late);
    expect(wrapper.find('.tier-total').text()).toContain(`final.total: ${runs} final.runs, ${runs * stamina}`);

    const days = Math.ceil((runs * stamina) / useUserProfileStore().dailyStamina);
    expect(wrapper.find('.total-days').text()).toBe(`${days} final.days`);
  });

  it('owned late items never cover the early need', async () => {
    const wrapper = await render(expNeeds(1000000, 0), { [LATE]: 500 });
    expect(wrapper.find('.early-estimate .tier-label').text()).toContain('1,000,000 EXP');
  });

  it('early fully owned: the late card carries the estimate and the day total counts it', async () => {
    const { late, stamina } = dungeon(5);
    const wrapper = await render(expNeeds(200000, 1000000), { [EARLY]: 20 });

    expect(wrapper.find('.early-estimate').exists()).toBe(false);
    expect(wrapper.find('.late-estimate .tier-label').text()).toContain('1,000,000 EXP');
    const runs = Math.ceil(1000000 / late);
    const days = Math.ceil((runs * stamina) / useUserProfileStore().dailyStamina);
    expect(wrapper.find('.total-days').text()).toBe(`${days} final.days`);
  });

  it('Lv.2 (no choice yet): one estimate from early drops, owned EXP subtracted', async () => {
    // Need 200,000 early, own 10 × 10,000 → 100,000 to farm
    const { early } = dungeon(2);
    expect(dungeon(2).late).toBeUndefined();
    const wrapper = await render(expNeeds(200000, 0), { [EARLY]: 10 }, 2);
    expect(wrapper.text()).toContain(`final.estimated_runs: ${Math.ceil(100000 / early)}`);
  });

  it('Lv.2 with late EXP needed: late gets the dungeon-level notice, the total is early only', async () => {
    // Lv.1-2 drop Combat Record only, which can't level 61-90: late is not farmable here,
    // where it used to be counted as early drops ((early + late) ÷ early drops).
    const { early, stamina } = dungeon(2);
    const wrapper = await render(expNeeds(200000, 500000), { [EARLY]: 10 }, 2);

    const lateCard = wrapper.find('.late-estimate');
    expect(lateCard.find('.tier-label').text()).toContain('500,000 EXP');
    expect(lateCard.find('.estimate-note').text()).toBe('from dungeon Lv.3');
    expect(lateCard.text()).not.toContain('final.runs');

    const runs = Math.ceil(100000 / early);
    expect(wrapper.find('.early-estimate').text()).toContain(`final.runs: ${runs}`);
    expect(wrapper.find('.tier-total').text()).toContain(`final.total: ${runs} final.runs, ${runs * stamina}`);
    const days = Math.ceil((runs * stamina) / useUserProfileStore().dailyStamina);
    expect(wrapper.find('.total-days').text()).toBe(`${days} final.days`);
  });

  it('Lv.2 with only late EXP needed: just the notice, no run total', async () => {
    const wrapper = await render(expNeeds(0, 500000), {}, 2);
    expect(wrapper.find('.late-estimate .estimate-note').text()).toBe('from dungeon Lv.3');
    expect(wrapper.find('.tier-total').exists()).toBe(false);
    expect(wrapper.find('.total-days').text()).toBe('0 final.days');
  });

  it('Lv.3 (first level with late drops): late gets a run count again', async () => {
    const { late } = dungeon(3);
    const wrapper = await render(expNeeds(0, 500000), {}, 3);
    expect(wrapper.find('.late-estimate .estimate-note').exists()).toBe(false);
    expect(wrapper.find('.late-estimate').text()).toContain(`final.runs: ${Math.ceil(500000 / late)}`);
  });
});
