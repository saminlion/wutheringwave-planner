/**
 * FarmingRates tab → farmingRates.json.
 *
 * Sheet columns: category, stamina, unobtainable, source, value_per_item, avg, run_1…,
 * and optionally `stage` and `content`.
 *
 * Plain rows (credit, common, boss, weeklyBoss):
 *   unobtainable=TRUE → { unobtainable: true }
 *   otherwise → { drops: avg, stamina }
 *
 * `source` explains *why* a category is unobtainable and is optional — the
 * planner falls back to a plain "no farming route" line when it is blank.
 * Recognised values: event, field, shop, quest, unused (see locales
 * `final.unobtainable.*`). Never assume one; a wrong reason is worse than none.
 *
 * Tier-suffixed rows (forgery_1/2/3, player_exp_1/2/3, weapon_exp_1/2/3):
 *   forgery: combined to T2-equivalent drops = t1/3 + t2 + t3*3 (+ t4*9 + t5*27)
 *   player_exp/weapon_exp: total EXP per run = sum(avg * value_per_item)
 *
 * Stages (Silver Palace): a content (dungeon) has difficulty stages that drop different
 * tiers. Rows with a `stage` number are grouped per stage and each stage gets the rate
 * above, so the category becomes `{ stages: { "1": { drops, stamina }, … } }`. The player
 * picks their stage per content in Settings. `content` (optional) names the content; rows
 * sharing it share one stage choice. A category without any `stage` row is unchanged.
 */

const isTrue = (v) => String(v ?? '').trim().toUpperCase() === 'TRUE';
const unobtainableOf = (row) => isTrue(row.unobtainable ?? row.unobtaniable);

// Blank/whitespace source columns must stay absent, not become `source: ''`
const sourceOf = (row) => {
  const source = String(row?.source || '').trim();
  return source ? { source } : {};
};

const FORGERY_BASES = ['forgery', 'forgery_skill', 'forgery_ascension', 'forgery_weapon'];

/** Rate of one plain row. */
function plainRate(row) {
  if (unobtainableOf(row)) return { unobtainable: true, ...sourceOf(row) };
  return {
    drops: parseFloat(row.avg) || 0,
    stamina: parseInt(row.stamina, 10) || 0,
  };
}

/**
 * Rate of a set of tier rows ({ "1": row, "2": row, … }) of one category.
 * `withTiers` (staged rates) also keeps the drops per tier: a low stage may not drop the
 * upper tiers at all, so the planner must fill those by synthesis only, never pretend a
 * high-tier drop covers a low-tier need (synthesis only goes up).
 */
function tierRate(base, tiers, withTiers = false) {
  const rows = Object.values(tiers);
  if (rows.every(unobtainableOf)) {
    const sourceRow = rows.find((r) => sourceOf(r).source);
    return { unobtainable: true, ...sourceOf(sourceRow || {}) };
  }

  const stamina = parseInt(rows.find((r) => r.stamina)?.stamina ?? 0, 10);

  const perTier = () => Object.fromEntries(
    Object.entries(tiers).sort(([a], [b]) => a - b).map(([t, row]) => [t, parseFloat(row.avg) || 0]));

  if (FORGERY_BASES.includes(base)) {
    const avg = (t) => parseFloat(tiers[t]?.avg) || 0;
    // T2-equivalent with 3:1 synthesis ratio (t4/t5 = 0 for games without them)
    const drops = avg('1') / 3 + avg('2') + avg('3') * 3 + avg('4') * 9 + avg('5') * 27;
    return withTiers ? { drops, stamina, tiers: perTier() } : { drops, stamina };
  }
  if (base === 'player_exp' || base === 'weapon_exp') {
    // Total EXP per run = sum(avg * value_per_item)
    const totalExp = rows.reduce(
      (sum, row) => sum + (parseFloat(row.avg) || 0) * (parseFloat(row.value_per_item) || 0), 0);
    return { drops: Math.round(totalExp), stamina };
  }
  const totalDrops = rows.reduce((sum, row) => sum + (parseFloat(row.avg) || 0), 0);
  return withTiers ? { drops: totalDrops, stamina, tiers: perTier() } : { drops: totalDrops, stamina };
}

/** Rate of one group: either a plain row or a set of tier rows. */
function groupRate(base, group, withTiers = false) {
  if (Object.keys(group.tiers).length > 0) return tierRate(base, group.tiers, withTiers);
  return plainRate(group.plain);
}

export function transformFarmingRates(rows, warn = console.warn) {
  // groups[base][stage] = { plain: row|null, tiers: { tier: row } }; stage '' = no stage
  const groups = {};
  const contents = {};

  for (const row of rows) {
    const category = String(row.category || row.Category || '').trim();
    if (!category) continue;

    const stageText = String(row.stage ?? row.Stage ?? '').trim();
    let stage = '';
    if (stageText) {
      const n = Number(stageText);
      if (!Number.isInteger(n) || n < 1) {
        warn(`  ⚠ FarmingRates: "${category}" has stage "${stageText}" — not a whole number ≥ 1, row skipped`);
        continue;
      }
      stage = String(n);
    }

    const match = category.match(/^(.+)_(\d+)$/);
    const base = match ? match[1] : category;
    const group = ((groups[base] ??= {})[stage] ??= { plain: null, tiers: {} });
    if (match) group.tiers[match[2]] = row;
    else group.plain = row;

    const content = String(row.content ?? row.Content ?? '').trim();
    if (content && !contents[base]) contents[base] = content;
  }

  const result = {};

  // Plain categories first, tiered ones after — the order the synced JSON has always had,
  // so a sync doesn't reshuffle every game's farmingRates.json.
  const hasTiers = (byStage) => Object.values(byStage).some((g) => Object.keys(g.tiers).length > 0);
  const ordered = [
    ...Object.entries(groups).filter(([, g]) => !hasTiers(g)),
    ...Object.entries(groups).filter(([, g]) => hasTiers(g)),
  ];

  for (const [base, byStage] of ordered) {
    const stages = Object.keys(byStage).filter((s) => s !== '');
    if (stages.length === 0) {
      result[base] = groupRate(base, byStage['']);
      continue;
    }
    if (byStage['']) {
      warn(`  ⚠ FarmingRates: "${base}" mixes rows with and without a stage — the rows without one are ignored`);
    }
    const staged = {};
    for (const stage of stages.sort((a, b) => a - b)) staged[stage] = groupRate(base, byStage[stage], true);
    result[base] = { ...(contents[base] ? { content: contents[base] } : {}), stages: staged };
  }

  // If forgery_ascension/forgery_skill exist but 'forgery' doesn't,
  // synthesize a combined 'forgery' key so FinalMaterialNeeds can find it.
  if (!result.forgery) {
    const splitRates = ['forgery_ascension', 'forgery_skill', 'forgery_weapon']
      .map((k) => result[k])
      .filter((r) => r && !r.unobtainable && r.drops > 0);
    if (splitRates.length > 0) {
      const avgDrops = splitRates.reduce((s, r) => s + r.drops, 0) / splitRates.length;
      result.forgery = { drops: avgDrops, stamina: splitRates[0].stamina };
    }
  }

  return result;
}
