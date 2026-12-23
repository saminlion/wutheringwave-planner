import { resolveStagedRates, runsForTiers, settleStock } from '@/services/farmingStages';
import { isWeeklyBoss, weeklyLimitOf, weeksForRuns } from '@/services/weeklyBoss';

/**
 * Farming estimate for a set of material needs: runs, stamina and days per subcategory, and the
 * page totals ("N days / M weeks"). Pure — everything it reads is passed in — so the planner runs
 * it for the whole plan and again for each goal (its own shortage after the goals above it).
 *
 * Moved out of FinalMaterialNeeds.vue unchanged in its maths:
 * - tiered subcategories: the per-tier shortage less the plan's spare lower tiers (settleStock),
 *   then the picked farming stage (runsForTiers) or the pooled T2-equivalent rate;
 * - EXP categories: the EXP total less the value of the owned items of that category;
 * - weekly bosses: weeks at the game's weekly cap, kept out of the stamina days;
 * - Endfield: tier-separated forgery and the early/late EXP split of the shared dungeon.
 *
 * @param {Object} env
 * @param {Object} env.config        the game config (stamina, uiHandlers, getDungeon*, materials)
 * @param {Object} env.materialsDb   materials.json of the game
 * @param {Object} env.tiers         tiers.js of the game
 * @param {Object} env.dungeonLevels userProfile.dungeonLevels (stage / level per content)
 * @param {number} env.dailyStamina  the player's daily stamina (userProfile)
 * @param {(id: string, field: string) => any} env.fieldOf  material field by game_id
 */
export function createEstimator({ config = {}, materialsDb = {}, tiers = {}, dungeonLevels = {}, dailyStamina, fieldOf }) {
  const tieredSubCategories = config?.materials?.tiers || tiers || {};
  const ratio = config?.materials?.synthesis?.ratio || 3;
  const hasStamina = Boolean(config?.stamina);
  const selectedDungeonLevel = dungeonLevels?.forgery_skill ?? 5;

  // EXP categories: items with a value > 0 (value 0 is no EXP — e.g. MSD's forgery items)
  const expCategoryMaterials = {};
  Object.entries(materialsDb || {}).forEach(([categoryName, categoryData]) => {
    const firstItem = Object.values(categoryData || {})[0];
    if (firstItem && typeof firstItem.value === 'number' && firstItem.value > 0) {
      const mapping = {};
      Object.values(categoryData).forEach((material) => {
        if (material.game_id && material.value) mapping[material.game_id] = material.value;
      });
      expCategoryMaterials[categoryName] = mapping;
    }
  });
  const isExpCategory = (name) => name in expCategoryMaterials;
  const expMaterialsOf = (name) => expCategoryMaterials[name] || {};

  const staminaConfig = () => {
    const base = config?.stamina || {
      dailyLimit: 240,
      // Stamina-less games publish farmingRates at the config root — effort is counted in runs
      farmingRates: config?.farmingRates || {},
    };
    return { ...base, dailyLimit: dailyStamina || base.dailyLimit || 240 };
  };

  const farmingRates = () => {
    let rates = staminaConfig().farmingRates || {};
    if (config?.uiHandlers?.useDynamicFarmingRates && config?.getDungeonRates) {
      rates = config.getDungeonRates(selectedDungeonLevel);
    }
    // Contents with difficulty stages: the stage picked in Settings
    return resolveStagedRates(rates, dungeonLevels || {});
  };

  const dungeonDataFor = (subCategory) => (config?.getDungeonDataBySubCategory
    ? config.getDungeonDataBySubCategory(subCategory, selectedDungeonLevel)
    : null);

  /**
   * @param {Object} materials  PlannerView's formatted results: { id: { need, shortage, synthesize, … } }
   * @param {Object} opts.inventory  the stock these needs are paid from
   * @param {Object} opts.tierStock  tiered stock left after the plan ({ game_id: qty })
   */
  return function estimate(materials, { inventory = {}, tierStock = {} } = {}) {
    const qtyOf = (id) => inventory?.[id] ?? inventory?.[String(id)] ?? 0;
    const isTieredTask = (task) => task && task.subCategory != null && (task.subCategory in tieredSubCategories);

    // ── group by Category → SubCategory (insertion order of `materials`) ──
    const map = {};
    Object.entries(materials || {}).forEach(([materialId, details]) => {
      if (materialId === 'processed') return;
      const exp = isExpCategory(materialId);
      const subCategory = exp ? materialId : fieldOf(materialId, 'SubCategory');
      const category = exp ? materialId : fieldOf(materialId, 'Category');
      if (!category) return;
      map[category] ||= { id: category, name: category, subCategories: {} };
      map[category].subCategories[subCategory] ||= { id: subCategory, name: subCategory, task: [] };
      map[category].subCategories[subCategory].task.push({
        id: materialId,
        name: exp ? materialId : fieldOf(materialId, 'label'),
        need: details.need || 0,
        owned: details.owned || 0,
        synthesize: details.synthesize || 0,
        tier: exp ? undefined : fieldOf(materialId, 'tier'),
        shortage: details.shortage ?? 0,
        subCategory,
      });
    });
    const categories = Object.values(map).map((c) => ({ ...c, subCategories: Object.values(c.subCategories) }));

    const isTaskComplete = (task) => {
      if (!task.need || task.need <= 0) return false;
      if (isTieredTask(task) && task.shortage !== undefined) return task.shortage <= 0;
      return qtyOf(task.id) + (task.synthesize || 0) >= task.need;
    };
    const totalExpNeed = (category) => {
      const expMaterial = expMaterialsOf(category.name);
      let missing = 0;
      category.subCategories.forEach((sub) => {
        let need = 0; let owned = 0;
        sub.task.forEach((task) => {
          need = task.need;
          Object.entries(expMaterial).forEach(([id, exp]) => { owned += (inventory[id] || 0) * exp; });
        });
        missing += Math.max(0, need - owned);
      });
      return missing;
    };
    const hasRequiredMaterials = (category, sub) => (isExpCategory(category.name)
      ? totalExpNeed(category) > 0
      : sub.task.some((task) => !isTaskComplete(task)));
    const categoryHasRequiredMaterials = (category) => category.subCategories.some((sub) => hasRequiredMaterials(category, sub));

    const tierStockOf = (subCategoryId) => {
      const stock = {};
      Object.entries(tieredSubCategories?.[subCategoryId] || {}).forEach(([tier, entry]) => {
        const qty = Number(tierStock?.[entry?.game_id]) || 0;
        if (qty > 0) stock[tier] = qty;
      });
      return stock;
    };
    // Missing count per tier still to farm: each task's shortage, less the spare lower-tier stock
    // that synthesises up into it
    const tierShortageOf = (tasks, subCategoryId) => {
      const shortage = {};
      (tasks || []).forEach((task) => {
        const missing = task.shortage !== undefined
          ? Math.max(0, task.shortage)
          : Math.max(0, task.need - qtyOf(task.id) - (task.synthesize || 0));
        if (missing > 0 && task.tier != null) shortage[task.tier] = (shortage[task.tier] || 0) + missing;
      });
      return settleStock(shortage, tierStockOf(subCategoryId), ratio);
    };

    const rateFor = (categoryName) => {
      const rate = farmingRates()[categoryName];
      if (!rate) return { drops: 0, resin: 0, unobtainable: true, declaredUnobtainable: false, unobtainableSource: null, tierDrops: null, stage: null };
      const drops = rate.drops || rate.tier2 || 0;
      const declaredUnobtainable = Boolean(rate.unobtainable);
      return {
        drops,
        resin: rate.stamina || 0,
        declaredUnobtainable,
        unobtainable: declaredUnobtainable || drops <= 0,
        unobtainableSource: rate.source || null,
        tierDrops: rate.tiers || null,
        stage: rate.stage ?? null,
      };
    };

    // runs for one subcategory ("" = no route, or the picked stage can't reach a needed tier)
    const runPlan = (category, sub) => {
      const { drops, unobtainable, tierDrops, stage } = rateFor(category.name);
      let runs = 0; let blocked = false; let stagePlan = null;
      if (!unobtainable) {
        if ((sub.id in tieredSubCategories) || category.name === 'forgery' || category.name === 'common') {
          const shortage = tierShortageOf(sub.task, sub.id);
          if (tierDrops) {
            // Staged rate: synthesis only goes up (runsForTiers)
            const plan = runsForTiers(shortage, tierDrops, ratio);
            stagePlan = { ...plan, stage };
            if (plan.runs == null) blocked = true;
            else runs = Math.max(0, plan.runs - 1e-7); // binary search lands just above the exact value
          } else {
            // Pooled rate: everything in T2-equivalents (T1 = 1/3)
            const missing = [0, 0, 0, 0];
            Object.entries(shortage).forEach(([tier, qty]) => {
              const t = Number(tier);
              if (t === 1) missing[0] += qty / 3;
              else if (t >= 2 && t <= 5) missing[t - 2] += qty;
            });
            const total = missing.reduce((p, c, i) => p + c * Math.pow(3, i), 0);
            runs = drops > 0 ? total / drops : 0;
          }
        } else if (isExpCategory(category.name)) {
          runs = drops > 0 ? Math.ceil(totalExpNeed({ ...category, subCategories: [sub] }) / drops) : 0;
        } else {
          let need = 0;
          sub.task.forEach((task) => { const n = task.need - qtyOf(task.id); if (n > 0) need += n; });
          runs = Math.ceil(need / drops);
        }
      }
      if (stage != null && !stagePlan) stagePlan = { stage, runs, blockedTier: null, synthesizedTiers: [] };
      return { runs: (unobtainable || blocked) ? '' : Math.ceil(runs), stagePlan };
    };

    const stageNote = (plan) => {
      if (!plan || plan.stage == null) return null;
      if (plan.blockedTier != null) return { key: 'final.stage_blocked', vars: { stage: plan.stage, tier: plan.blockedTier } };
      if (plan.synthesizedTiers.length > 0) {
        return { key: 'final.stage_synthesis_only', vars: { stage: plan.stage, tiers: plan.synthesizedTiers.map((t) => `T${t}`).join(', ') } };
      }
      return { key: 'final.stage_used', vars: { stage: plan.stage } };
    };

    const plainEstimate = (category, sub) => {
      const rate = rateFor(category.name);
      const { runs, stagePlan } = runPlan(category, sub);
      const sc = staminaConfig();
      const resin = rate.unobtainable ? 0 : (Number(runs) || 0) * rate.resin;
      const weekly = isWeeklyBoss(category.name, sub.id);
      const date = rate.unobtainable ? 0 : (weekly
        ? weeksForRuns(runs, weeklyLimitOf(sc))
        : Math.ceil(((Number(runs) || 0) * rate.resin) / sc.dailyLimit));
      return {
        run: runs,
        resin,
        date,
        weekly,
        isTierSeparated: false,
        unobtainable: rate.declaredUnobtainable,
        unobtainableSource: rate.unobtainableSource,
        // no route at all: a declared one, or no rate / no drops for this category
        noRoute: rate.unobtainable,
        note: stageNote(stagePlan),
        blocked: stagePlan?.blockedTier != null,
      };
    };

    const tierSeparatedEstimate = (sub) => {
      const data = dungeonDataFor(sub.id) || dungeonDataFor('proto_skill');
      if (!data) return { run: 0, resin: 0, date: 0, isTierSeparated: false };
      const { stamina, tier2: tier2Drops, tier3: tier3Drops, hasTierChoice } = data;
      const shortage = tierShortageOf(sub.task, sub.id);
      const tier2Need = shortage[2] || 0;
      const tier3Need = shortage[3] || 0;
      const dailyLimit = staminaConfig().dailyLimit;
      if (!hasTierChoice) {
        // below Lv.3: tier 2 only
        const run = tier2Drops > 0 ? Math.ceil((tier2Need + tier3Need * 3) / tier2Drops) : 0;
        return { run, resin: run * stamina, date: Math.ceil((run * stamina) / dailyLimit), isTierSeparated: false, note: { text: 'Lv.3+ required for tier selection' } };
      }
      const tier2Runs = tier2Drops > 0 ? Math.ceil(tier2Need / tier2Drops) : 0;
      const tier3Runs = tier3Drops > 0 ? Math.ceil(tier3Need / tier3Drops) : 0;
      const resin = (tier2Runs + tier3Runs) * stamina;
      return {
        run: tier2Runs + tier3Runs,
        resin,
        date: Math.ceil(resin / dailyLimit),
        isTierSeparated: true,
        // spare T2 credited to a T3 shortage can leave a fraction; the label shows whole materials
        tier2: { need: Math.ceil(tier2Need - 1e-9), runs: tier2Runs, resin: tier2Runs * stamina, drops: tier2Drops },
        tier3: { need: Math.ceil(tier3Need - 1e-9), runs: tier3Runs, resin: tier3Runs * stamina, drops: tier3Drops },
        stamina,
      };
    };

    // Endfield's early and late EXP share one dungeon: one card carries the combined estimate —
    // early, or late once early needs nothing more
    const carriesSharedEstimate = (category) => {
      if (category.name !== 'player_exp_late') return true;
      const early = categories.find((c) => c.name === 'player_exp_early');
      return !early || !categoryHasRequiredMaterials(early);
    };
    const choiceSeparatedEstimate = () => {
      const ownedExpOf = (name) => Object.entries(expMaterialsOf(name)).reduce((sum, [id, exp]) => sum + qtyOf(id) * exp, 0);
      const needOf = (cat) => cat.subCategories.reduce((sum, sub) => sum + sub.task.reduce((s, task) => s + (task.need || 0), 0), 0);
      let earlyNeed = 0; let lateNeed = 0;
      categories.forEach((cat) => {
        if (cat.name === 'player_exp_early') earlyNeed = Math.max(0, needOf(cat) - ownedExpOf(cat.name));
        else if (cat.name === 'player_exp_late') lateNeed = Math.max(0, needOf(cat) - ownedExpOf(cat.name));
      });
      const data = dungeonDataFor('player_exp');
      if (!data) return { run: 0, resin: 0, date: 0, isChoiceSeparated: false };
      const { stamina, early: earlyDrops, late: lateDrops, hasExpChoice } = data;
      const dailyLimit = staminaConfig().dailyLimit;
      const earlyRuns = earlyDrops > 0 ? Math.ceil(earlyNeed / earlyDrops) : 0;
      if (!hasExpChoice) {
        // below Lv.3 the dungeon drops Combat Record only (Lv.1-60): late gets a notice, not runs
        const earlyResin = earlyRuns * stamina;
        const earlyDays = Math.ceil(earlyResin / dailyLimit);
        if (lateNeed <= 0) return { run: earlyRuns, resin: earlyResin, date: earlyDays, isChoiceSeparated: false };
        const lateFrom = Object.values(config?.sharedDungeonCategories || {})
          .find((d) => d.categories?.includes('player_exp_late'))?.choiceAvailableFrom ?? 3;
        return {
          run: earlyRuns, resin: earlyResin, date: earlyDays, isChoiceSeparated: true,
          early: { need: earlyNeed, runs: earlyRuns, resin: earlyResin, drops: earlyDrops },
          late: { need: lateNeed, runs: null, resin: 0, drops: 0, requiresLevel: lateFrom },
          stamina,
        };
      }
      const lateRuns = lateDrops > 0 ? Math.ceil(lateNeed / lateDrops) : 0;
      const resin = (earlyRuns + lateRuns) * stamina;
      return {
        run: earlyRuns + lateRuns, resin, date: Math.ceil(resin / dailyLimit), isChoiceSeparated: true,
        early: { need: earlyNeed, runs: earlyRuns, resin: earlyRuns * stamina, drops: earlyDrops },
        late: { need: lateNeed, runs: lateRuns, resin: lateRuns * stamina, drops: lateDrops },
        stamina,
      };
    };

    const estimateOf = (category, sub) => {
      if (config?.uiHandlers?.useTierSeparatedEstimates?.(category)) return tierSeparatedEstimate(sub);
      if (config?.uiHandlers?.useChoiceSeparatedEstimates?.(category)) {
        if (!carriesSharedEstimate(category)) return null;
        return choiceSeparatedEstimate();
      }
      return plainEstimate(category, sub);
    };

    // ── per card ──
    // What the board shows on each card, keyed like its families: `<Category>::<SubCategory>` (a
    // tier line), an EXP category, or one material's id (a boss is farmed for its own drop, so
    // each material of a subcategory has its own runs).
    const byCard = {};
    const expCard = (category, est) => {
      if (!est.isChoiceSeparated) return est;
      // Endfield's shared EXP dungeon: this card's own share of the runs
      const part = category.name === 'player_exp_late' ? est.late : est.early;
      return {
        run: part.runs ?? '',
        resin: part.resin,
        date: Math.ceil(part.resin / staminaConfig().dailyLimit),
        weekly: false,
        blocked: Boolean(part.requiresLevel),
        note: part.requiresLevel ? { key: 'final.exp_requires_dungeon_level', vars: { level: part.requiresLevel } } : null,
      };
    };
    categories.forEach((category) => {
      const exp = isExpCategory(category.name);
      const choice = config?.uiHandlers?.useChoiceSeparatedEstimates?.(category);
      category.subCategories.forEach((sub) => {
        if (!hasRequiredMaterials(category, sub)) return;
        if (exp) {
          byCard[category.name] = expCard(category, choice ? choiceSeparatedEstimate() : estimateOf(category, sub));
          return;
        }
        byCard[`${category.name}::${sub.id ?? category.name}`] = estimateOf(category, sub);
        sub.task.filter((task) => !isTaskComplete(task)).forEach((task) => {
          byCard[String(task.id)] = estimateOf(category, { ...sub, task: [task] });
        });
      });
    });

    // ── per subcategory, then the totals ──
    // totalResin = every stamina cost, weekly bosses included; totalDays = stamina days of
    // everything except weekly bosses, which are counted in weeks (all runs ÷ the weekly cap)
    const bySub = {};
    const counted = [];
    const noRoute = [];
    categories.forEach((category) => {
      const choice = config?.uiHandlers?.useChoiceSeparatedEstimates?.(category);
      category.subCategories.forEach((sub) => {
        if (!hasRequiredMaterials(category, sub)) return;
        const est = estimateOf(category, sub);
        if (!est) return;
        bySub[sub.id] = { ...est, category: category.name, subCategory: sub.id };
        if (est.noRoute) { noRoute.push({ category: category.name, subCategory: sub.id, source: est.unobtainableSource }); return; }
        if (choice && !carriesSharedEstimate(category)) return;
        counted.push({ category: category.name, resin: Number(est.resin) || 0, runs: Number(est.run) || 0, weekly: Boolean(est.weekly) });
      });
    });

    const sc = staminaConfig();
    /** The totals of everything, or of some categories (a section heading of the board). */
    const totalsOf = (categoryNames = null) => {
      const list = categoryNames ? counted.filter((c) => categoryNames.includes(c.category)) : counted;
      const sum = (items, field) => items.reduce((n, c) => n + c[field], 0);
      return {
        totalResin: sum(list, 'resin'),
        totalDays: Math.ceil(sum(list.filter((c) => !c.weekly), 'resin') / (sc.dailyLimit || 240)),
        totalWeeks: weeksForRuns(sum(list.filter((c) => c.weekly), 'runs'), weeklyLimitOf(sc)),
        totalRuns: sum(list, 'runs'),
      };
    };
    return { categories, bySub, byCard, noRoute, hasStamina, totalsOf, totals: totalsOf() };
  };
}

/** The text of an estimate note ({ key, vars } from the estimator, or a literal `text`). */
export const noteText = (note, tUI) => {
  if (!note) return '';
  if (note.text) return note.text;
  return Object.entries(note.vars || {}).reduce((text, [k, v]) => text.replaceAll(`{${k}}`, v), tUI(note.key));
};

export default createEstimator;
