import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { usePlannerStore } from '@/store/planner';
import { useInventoryStore } from '@/store/inventory';
import { useUserProfileStore } from '@/store/userProfile';
import { usePlannerModel } from '@/composables/usePlannerModel';
import EstimatePanel from '@/components/planner/EstimatePanel.vue';

/**
 * The Planner page's path for a test: goals and stock go into the real stores, the real model
 * (usePlannerModel — what PlannerView provides to its panels) computes the plan, and the real
 * EstimatePanel renders the estimate.
 *
 * The test file mocks '@/store/game' (current game = its `current.game`) and '@/composables/useLocale'.
 *
 * @param {Object} game     the game plugin the test made current
 * @param {Object} opts.needs  { materialId | expCategory: qty } — one goal's materials
 * @param {Array}  opts.goals  several goals instead: [{ needs, type?, index? }], in priority order
 * @param {Object} opts.owned  the inventory
 * @param {Object} opts.dungeonLevels  { content: stage } set in the profile first
 */
export const plannerFor = async (game, { needs, goals, owned = {}, dungeonLevels = {} } = {}) => {
  const profile = useUserProfileStore();
  Object.entries(dungeonLevels).forEach(([content, level]) => profile.setDungeonLevel(content, level));
  const inventory = useInventoryStore();
  inventory.currentGameId = game.id;
  inventory.inventory = { ...owned };

  const characters = Object.values(game.getData('characters') || {});
  const weapons = Object.values(game.getData('weapons') || {});
  const planner = usePlannerStore();
  planner.currentGameId = game.id;
  planner.goals = (goals || [{ needs }]).map((g, i) => {
    const type = g.type || 'character';
    const info = (type === 'character' ? characters : weapons)[g.index ?? i];
    return { id: info.game_id, type, materials: { ...g.needs }, isHidden: false };
  });

  const m = usePlannerModel();
  const panel = mount(EstimatePanel, { global: { provide: { planner: m } } });
  await nextTick();
  return { m, panel, planner, inventory, profile };
};

/** The estimate of one subcategory, and the page totals. */
export const estOf = (m, sub) => m.total.est.bySub[sub];
export const totalsOf = (m) => m.total.est.totals;
