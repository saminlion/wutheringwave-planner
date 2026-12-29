/**
 * Material references in sheet rows: a cell that names a material (typed by a person)
 * and/or a formula cell that is supposed to hold its game_id.
 *
 * Kept out of sync-sheets.js so it can be tested: that script runs its sync on import.
 */

export function parseNumberOrString(value) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'number') return value;

  const str = String(value).trim();
  if (/^\d+$/.test(str)) {
    const num = parseInt(str, 10);
    if (num <= Number.MAX_SAFE_INTEGER) {
      return num;
    }
  }
  return str;
}

/** What the sheet's IFERROR wrappers put in a cell the formula could not compute: no value. */
export const FORMULA_ERROR = '⚠';

/** An id cell: null when it is blank or holds the sheet's error mark, which was once stored as an id. */
function readId(cell) {
  const id = parseNumberOrString(cell);
  return id == null || id === '' || id === FORMULA_ERROR ? null : id;
}

/**
 * Build a material label -> game_id index from Materials tab rows.
 * Labels that appear more than once are dropped: an ambiguous name must not
 * silently resolve to whichever row happened to come last.
 */
export function buildMaterialLabelIndex(rows) {
  const index = new Map();
  const ambiguous = new Set();

  for (const row of rows) {
    const label = String(row?.label ?? '').trim().toLowerCase();
    const id = readId(row.game_id);
    if (!label || id == null) continue;
    if (index.has(label)) {
      ambiguous.add(label);
      continue;
    }
    index.set(label, id);
  }

  for (const label of ambiguous) {
    index.delete(label);
  }
  if (ambiguous.size > 0) {
    console.log(`    Ambiguous material labels ignored for name lookup: ${[...ambiguous].join(', ')}`);
  }
  return index;
}

export function resolveMaterialIdByName(name, materialIdByLabel) {
  if (!materialIdByLabel) return null;
  const label = String(name ?? '').trim().toLowerCase();
  if (!label) return null;
  return materialIdByLabel.get(label) ?? null;
}

/**
 * Resolve one material reference from a `<x>_name` / `<x>_id` column pair.
 *
 * The name column is what people type; the id column is a formula that looks the
 * name up — and in the Endfield sheet those formulas point at the wrong cells, so
 * editing a name never changed the synced id. The name therefore wins whenever it
 * resolves; the id is only a fallback. Both disagreements and names that match no
 * Materials label are logged, because either one means the sheet edit did not land
 * the way the person who made it expects. A typed name that leaves the row without a
 * material is a warning on the run; a name set to `null` (not known yet) is not.
 *
 * @returns {number|string|null}
 */
export function pickMaterialId(row, nameColumn, idColumn, materialIdByLabel, who, field) {
  const name = String(row[nameColumn] ?? '').trim();
  const byName = resolveMaterialIdByName(name, materialIdByLabel);
  const byId = readId(row[idColumn]);

  if (byName != null) {
    if (byId != null && String(byName) !== String(byId)) {
      console.log(`    ${who}: ${field} — using "${name}" (${byName}); ${idColumn} says ${byId} (stale formula in sheet)`);
    }
    return byName;
  }
  if (name && materialIdByLabel) {
    const prefix = byId == null && process.env.GITHUB_ACTIONS ? '::warning::' : '    ';
    console.log(`${prefix}${who}: ${field} — "${name}" matches no Materials label; `
      + (byId != null ? `falling back to ${idColumn} ${byId}` : 'left empty'));
  }
  return byId;
}

/**
 * A per-character material stored as a game_id (ascension, boss, weeklyBoss).
 *
 * `columns` lists the header spellings the sheets use for the id column; the first one
 * the row has is read. When the sheet also has `<column>_name` (WW, NTE), that is the
 * typed column and the id column is a Lookup formula, so the name wins (pickMaterialId).
 * WW 2026-11-21: a Version column inserted into Materials shifted the Lookup ranges, and
 * every character's ascension/boss/weeklyBoss formula returned the CategoryCode
 * (30/40/50) instead of a game_id — the planner then dropped those materials.
 * A sheet with only the id column (DNA `ascension` is a SubCategory, `weekly_boss`) is
 * read as before.
 *
 * @returns {number|string|null}
 */
export function pickDirectMaterialId(row, columns, materialIdByLabel, who, field) {
  const idColumn = columns.find((column) => Object.hasOwn(row, column));
  if (idColumn == null) return null;

  const nameColumn = `${idColumn}_name`;
  if (Object.hasOwn(row, nameColumn)) {
    return pickMaterialId(row, nameColumn, idColumn, materialIdByLabel, who, field);
  }
  return readId(row[idColumn]);
}
