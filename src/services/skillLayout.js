/**
 * Skill-table rows for games whose character settings are two flat maps,
 * `activeSkills` / `passiveSkills` = { `<model>_current_level`, `<model>_target_level` }
 * (Wuthering Waves, NTE, Silver Palace). The rows follow the game screen: one row per active skill
 * in `config.formFields.characterActiveSkills` order, with what hangs off that skill in the game on
 * the same row. An active skill entry may carry:
 *   nodes:     'passive_model'   — a levelled passive shown as that skill's node column (WW 0~2)
 *   nodeChain: ['m1', 'm2', …]   — one-time unlocks stacked above the skill, bottom first; shown as
 *                                  "how many are unlocked" (Silver Palace 2 or 3 per column)
 *   passives:  ['m1', 'm2']      — passives listed under the skill as their own rows (NTE)
 *   note:      i18n key          — small caption under the name
 * A passive entry may carry `nodeChain` too (Silver Palace's passive column). Passives nobody
 * references get a row of their own after the active skills, so a config without any of these
 * fields still shows everything.
 *
 * Storage is unchanged: a chain writes 1 to its first n nodes and 0 to the rest.
 */

export const levelKey = (model, type) => `${model}_${type}_level`;

const read = (settings, group, model, type, fallback) => {
  const v = settings?.[group]?.[levelKey(model, type)];
  return v === undefined || v === null ? fallback : Number(v);
};

/** Unlocked nodes of a chain (count, so a hand-edited gap still shows what is owned). */
export const chainCount = (settings, models, type) =>
  models.filter((m) => read(settings, 'passiveSkills', m, type, 0) > 0).length;

/**
 * @param {object} o
 * @param {object[]} o.activeSkills  config.formFields.characterActiveSkills
 * @param {object[]} o.passiveSkills config.formFields.characterPassiveSkills
 * @param {object}   o.settings      the character's settings (read only)
 * @param {Function} o.label         (entry) => display name
 * @param {Function} o.text          (i18nKey) => text, for notes
 * @param {object}   o.tags          { level, nodes, unlock } short tags shown on narrow screens
 * @param {number}   o.maxActive     highest active skill level
 * @returns {{ rows: object[], hasNodeColumn: boolean }}
 */
export function buildSkillRows({ activeSkills = [], passiveSkills = [], settings, label, text = (k) => k, tags, maxActive }) {
  const passiveBy = Object.fromEntries(passiveSkills.map((p) => [p.model_value, p]));
  const used = new Set();
  [...activeSkills, ...passiveSkills].forEach((e) => {
    if (e.nodes) used.add(e.nodes);
    (e.nodeChain || []).forEach((m) => used.add(m));
    (e.passives || []).forEach((m) => used.add(m));
  });

  const levelCell = (a) => ({
    key: `a|${a.model_value}`, tag: tags.level, min: 1, max: maxActive,
    current: read(settings, 'activeSkills', a.model_value, 'current', 1),
    target: read(settings, 'activeSkills', a.model_value, 'target', 1),
  });
  const passiveCell = (p, tag, dots) => {
    const min = p.min ?? 0;
    return {
      key: `p|${p.model_value}`, tag, min, max: p.max ?? 2, dots,
      current: read(settings, 'passiveSkills', p.model_value, 'current', min),
      target: read(settings, 'passiveSkills', p.model_value, 'target', min),
    };
  };
  const chainCell = (models) => ({
    key: `c|${models.join(',')}`, tag: tags.nodes, min: 0, max: models.length, dots: true,
    current: chainCount(settings, models, 'current'),
    target: chainCount(settings, models, 'target'),
  });

  const rows = [];
  let hasNodeColumn = false;
  activeSkills.forEach((a) => {
    const cells = [levelCell(a)];
    if (a.nodes && passiveBy[a.nodes]) { cells.push(passiveCell(passiveBy[a.nodes], tags.nodes, true)); hasNodeColumn = true; }
    if (a.nodeChain?.length) { cells.push(chainCell(a.nodeChain)); hasNodeColumn = true; }
    rows.push({ id: a.model_value, label: label(a), sub: a.note ? text(a.note) : null, cells });
    (a.passives || []).filter((m) => passiveBy[m]).forEach((m) => {
      const p = passiveBy[m];
      rows.push({ id: m, label: label(p), child: true, cells: [passiveCell(p, tags.unlock, true)] });
    });
  });
  passiveSkills.filter((p) => !used.has(p.model_value)).forEach((p) => {
    const cells = [passiveCell(p, tags.level, false)];
    if (p.nodeChain?.length) { cells.push(chainCell(p.nodeChain)); hasNodeColumn = true; }
    rows.push({ id: p.model_value, label: label(p), sub: p.note ? text(p.note) : null, cells });
  });
  return { rows, hasNodeColumn };
}

/** Writes one SkillTable change (`key` from buildSkillRows) back into the settings. */
export function applySkillChange(settings, key, { current, target }) {
  const [kind, ref] = String(key).split('|');
  const write = (group, model, cur, tgt) => {
    if (!settings[group]) settings[group] = {};
    settings[group][levelKey(model, 'current')] = cur;
    settings[group][levelKey(model, 'target')] = tgt;
  };
  if (kind === 'a') write('activeSkills', ref, current, target);
  else if (kind === 'p') write('passiveSkills', ref, current, target);
  else if (kind === 'c') ref.split(',').forEach((m, i) => write('passiveSkills', m, i < current ? 1 : 0, i < target ? 1 : 0));
}
