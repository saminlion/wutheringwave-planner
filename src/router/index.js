import { createRouter, createWebHistory } from 'vue-router';
import HomeView from '../views/HomeView.vue';
import PlannerView from '../views/PlannerView.vue';
import TimelineView from '../views/TimelineView.vue';
import CharacterView from '../views/CharacterView.vue';
import InventoryView from '../views/InventoryView.vue';
import WeaponView from '../views/WeaponView.vue';
import SettingsView from '../views/SettingsView.vue';

const routes = [
  {
    path: '/',
    name: 'home',
    component: HomeView,
  },
  {
    path: '/timeline',
    name: 'timeline',
    component: TimelineView,
  },
  {
    path: '/planner',
    name: 'planner',
    component: PlannerView,
  },
  {
    path: '/inventory',
    name: 'inventory',
    component: InventoryView,
  },
  {
    path: '/character',
    name: 'character',
    component: CharacterView,
  },
  {
    path: '/weapon',
    name: 'weapon',
    component: WeaponView,
  },
  {
    path: '/settings',
    name: 'settings',
    component: SettingsView,
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  // Back / Forward: where the page was left; a link opens its page at the top
  scrollBehavior: (_to, _from, saved) => saved || { top: 0 },
});

export default router;
