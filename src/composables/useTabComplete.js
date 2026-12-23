import { toast } from 'vue3-toastify';
import { usePlannerStore } from '@/store/planner';
import { useInventoryStore } from '@/store/inventory';
import { useLocale } from '@/composables/useLocale';
import { useConfirm } from '@/composables/useConfirm';
import { partNeedsOf } from '@/services/materialHelper/substitutes';
import logger from '@/utils/logger';

/**
 * Tab Complete inside a growth dialog (level, or skills), the same wherever the dialog was opened
 * (Planner, Character, Weapon): the materials are checked against the stock with crafting and
 * substitutes, a confirm lists the steps, the stock pays them, current = target for that tab, and
 * the change is one entry in the undo stack / change log.
 *
 * @param {object} m  usePlannerModel()
 * @param {object} o
 * @param {() => ({ type: 'character'|'weapon', id: string }|null)} o.target  the dialog's subject
 * @param {(settings) => void} [o.onSettings]  the store's new settings object, for a view that
 *   holds its own reference to it (the dialog keeps editing that object)
 * @param {(label) => void} [o.onDone]  after it is applied (a view without the undo toast says so)
 */
export function useTabComplete(m, { target, onSettings, onDone } = {}) {
  const plannerStore = usePlannerStore();
  const inventoryStore = useInventoryStore();
  const { tUI } = useLocale();
  const { confirmDialog } = useConfirm();
  const { fill } = m;

  // Part breakdown of one dialog tab, for substitutes limited to some upgrade parts
  const tabPartNeeds = (type, tabType, materials, id) => {
    if (!m.hasOwnedSubstitute) return {};
    if (tabType === 'level') return partNeedsOf({ [`${type}.level`]: materials });
    const parts = { ...plannerStore.calculateMaterialParts(id, type) };
    delete parts[`${type}.level`];
    const split = partNeedsOf(parts);
    const matches = Object.entries(materials).every(([mid, qty]) => Object.values(split[String(mid)] || {}).reduce((s, n) => s + n, 0) === qty);
    return matches ? split : partNeedsOf({ [`${type}.skill`]: materials });
  };

  const stepLines = (validation) => [
    ...validation.craftSteps.map((s) => `\n• ${s.type === 'decomposition' ? tUI('final.crafting_decomp') : tUI('final.crafting_synth')} ${m.label(s.fromId)} ×${s.fromQty} → ${m.label(s.toId)} ×${s.toQty}`),
    ...validation.substitutesUsed.map((u) => `\n• ${m.label(u.substituteId)} ×${u.count} → ${m.label(u.materialId)} ×${u.covers}`),
  ].join('');

  return async ({ tabType, materials, settingsUpdate }) => {
    const subject = target();
    if (!subject?.id) return false;
    const { type, id } = subject;
    if (m.unsavedNote()) { // stock numbers typed on the Planner / Inventory and not saved yet
      toast.info(m.unsavedNote(), { position: 'top-center', autoClose: 4000 });
      return false;
    }
    const goal = m.allGoals.find((g) => g.key === `${type}_${id}`);
    const filtered = Object.fromEntries(Object.entries(materials || {}).filter(([k, v]) => k !== 'processed' && v > 0));
    if (!Object.keys(filtered).length) {
      toast.info(tUI('planner.tab.nothing'), { position: 'bottom-center', autoClose: 2000 });
      return false;
    }
    const validation = m.validate(filtered, inventoryStore.inventory, tabPartNeeds(type, tabType, filtered, id));
    if (!validation.canComplete) {
      const lines = validation.shortages.map((s) => `  • ${s.materialName}: ${fill('planner.tab.need_more', { n: s.needed })}`).join('\n');
      toast.error(`${tUI('planner.tab.insufficient')}\n\n${lines}`, { position: 'top-center', autoClose: 5000 });
      return false;
    }
    const tabLabel = tabType === 'level' ? tUI('planner.tab.level') : tUI('planner.tab.skills');
    const name = goal?.name || id;
    let message = fill('planner.tab.confirm', { tab: tabLabel, name });
    const steps = stepLines(validation);
    if (steps) message += `\n\n${tUI('planner.tab.crafting')}${steps}`;
    message += `\n\n${tUI('planner.tab.deducts')}`;
    if (!(await confirmDialog(message))) return false;

    // the dialog's own edits so far are their own entry, then this one
    m.flushEdit(true);
    const after = m.paidStock(filtered, inventoryStore.inventory, validation);
    const deltas = m.diff(inventoryStore.inventory, after);
    const settings = type === 'character' ? plannerStore.characterSettings[id] : plannerStore.weaponSettings[id];
    const updated = { ...settings, ...settingsUpdate };
    const copy = (v) => JSON.parse(JSON.stringify(v));
    const label = fill('planner.log.tab_complete', { tab: tabLabel, name });
    m.history.record(label, {
      deltas,
      goalOp: { kind: 'tab', key: `${type}_${id}`, type, id, settings: copy(settings), after: copy(updated), materials: goal ? copy(goal.materials) : {}, isHidden: false },
      touch: [{ type, id }],
    });
    inventoryStore.inventory = after;
    inventoryStore.saveInventory(inventoryStore.currentGameId);
    if (type === 'character') plannerStore.updateCharacterSettings(id, updated);
    else plannerStore.updateWeaponSettings(id, updated);
    onSettings?.(type === 'character' ? plannerStore.characterSettings[id] : plannerStore.weaponSettings[id]);
    plannerStore.addGoal({ id, type, materials: plannerStore.calculateAllMaterials(id, type) });
    // the dialog's later edits are a new entry; this Complete is logged already
    m.restartEdit();
    onDone?.(label);
    logger.info(`${tabType} completed for ${type} ${id}`);
    return true;
  };
}
