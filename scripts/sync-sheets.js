#!/usr/bin/env node
/**
 * Google Sheets Sync Script
 *
 * Fetches game data from Google Sheets and writes to JSON files.
 *
 * Usage:
 *   npm run sync                    # Sync all games
 *   npm run sync -- --game=endfield # Sync specific game
 *
 * Environment variables (in .env):
 *   SHEET_ID_WUTHERINGWAVE=your_sheet_id_here
 *   SHEET_ID_ENDFIELD=your_sheet_id_here
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { reportMaterialIdChanges } from './lib/materialIdChanges.js';
import { transformBoxes, materialGroupExpander } from './lib/boxes.js';
import { uniqueKey } from './lib/uniqueKey.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Load .env file if it exists (for local development)
const envPath = path.join(ROOT_DIR, '.env');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf-8');
  envContent.split('\n').forEach(line => {
    const [key, ...valueParts] = line.split('=');
    if (key && valueParts.length > 0) {
      process.env[key.trim()] = valueParts.join('=').trim();
    }
  });
}

/**
 * Extract Sheet ID from URL or return as-is if already an ID
 */
function extractSheetId(input) {
  if (!input) return null;

  let value = input.trim();

  // Strip URL fragments and query params (e.g., #gid=123, ?gid=123)
  value = value.split('#')[0].split('?')[0];

  // Handle partial paste like "ID/edit"
  if (value.includes('/edit')) {
    value = value.split('/edit')[0];
  }

  // If it's already just an ID (no slashes, no special chars except - and _), return it
  if (/^[a-zA-Z0-9_-]+$/.test(value)) {
    return value;
  }

  // Extract from regular URL: https://docs.google.com/spreadsheets/d/SHEET_ID/edit
  const regularMatch = value.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (regularMatch) {
    return regularMatch[1];
  }

  // If someone pasted a publish URL, warn them
  if (value.includes('/e/') || value.includes('pubhtml') || value.includes('2PACX')) {
    console.warn('Warning: You pasted a publish URL or publish ID.');
    console.warn('Please use the Sheet ID from the regular edit URL:');
    console.warn('https://docs.google.com/spreadsheets/d/SHEET_ID/edit');
    return null;
  }

  return value;
}

// Configuration for each game
// Tabs are specified as strings (tab names). The sync auto-discovers gids from the sheet HTML.
// No publish-to-web required — only "share with anyone (view)" is needed.
const GAMES = {
  wutheringwave: {
    sheetId: extractSheetId(process.env.SHEET_ID_WUTHERINGWAVE),
    dataPath: 'src/games/wutheringwave/data',
    localePath: 'src/games/wutheringwave/locales',
    tabs: {
      characters: 'Characters',
      materials: 'Materials',
      weapons: 'Weapons',
      events: 'Events',
      boxes: 'Boxes',
    },
    i18nTabs: {
      characters: 'Characters_i18n',
      materials: 'Materials_i18n',
      weapons: 'Weapons_i18n',
      events: 'Events_i18n',
      ui: 'UI_i18n',
    },
  },
  endfield: {
    sheetId: extractSheetId(process.env.SHEET_ID_ENDFIELD),
    dataPath: 'src/games/endfield/data',
    localePath: 'src/games/endfield/locales',
    tabs: {
      characters: 'Characters',
      materials: 'Materials',
      weapons: 'Weapons',
      events: 'Events',
      boxes: 'Boxes',
    },
    i18nTabs: {
      characters: 'Characters_i18n',
      materials: 'Materials_i18n',
      weapons: 'Weapons_i18n',
      events: 'Events_i18n',
      ui: 'UI_i18n',
    },
  },
  gfl2: {
    sheetId: extractSheetId(process.env.SHEET_ID_GIRLSFRONTIER),
    dataPath: 'src/games/gfl2/data',
    localePath: 'src/games/gfl2/locales',
    tabs: {
      characters: 'Characters',
      materials: 'Materials',
      weapons: 'Weapons',
      events: 'Events',
      boxes: 'Boxes',
    },
    i18nTabs: {
      characters: 'Characters_i18n',
      materials: 'Materials_i18n',
      weapons: 'Weapons_i18n',
      events: 'Events_i18n',
      ui: 'UI_i18n',
    },
  },
  nte: {
    sheetId: extractSheetId(process.env.SHEET_ID_NTE),
    dataPath: 'src/games/nte/data',
    localePath: 'src/games/nte/locales',
    tabs: {
      characters: 'Characters',
      materials: 'Materials',
      weapons: 'Weapons',
      farmingRates: 'FarmingRates',
      events: 'Events',
      boxes: 'Boxes',
    },
    i18nTabs: {
      characters: 'Characters_i18n',
      materials: 'Materials_i18n',
      weapons: 'Weapons_i18n',
      events: 'Events_i18n',
      ui: 'UI_i18n',
    },
  },
  dna: {
    sheetId: extractSheetId(process.env.SHEET_ID_DNA),
    dataPath: 'src/games/dna/data',
    localePath: 'src/games/dna/locales',
    tabs: {
      characters: 'Characters',
      materials: 'Materials',
      weapons: 'Weapons',
      farmingRates: 'FarmingRates',
      events: 'Events',
      boxes: 'Boxes',
    },
    i18nTabs: {
      characters: 'Characters_i18n',
      materials: 'Materials_i18n',
      weapons: 'Weapons_i18n',
      events: 'Events_i18n',
      ui: 'UI_i18n',
    },
  },
  mongilstardive: {
    sheetId: extractSheetId(process.env.SHEET_ID_MONGILSTARDIVE),
    dataPath: 'src/games/mongilstardive/data',
    localePath: 'src/games/mongilstardive/locales',
    tabs: {
      characters: 'Characters',
      materials: 'Materials',
      weapons: 'Weapons',
      farmingRates: 'FarmingRates',
      events: 'Events',
      boxes: 'Boxes',
    },
    i18nTabs: {
      characters: 'Characters_i18n',
      materials: 'Materials_i18n',
      weapons: 'Weapons_i18n',
      events: 'Events_i18n',
      ui: 'UI_i18n',
    },
  },
  silverpalace: {
    sheetId: extractSheetId(process.env.SHEET_ID_SILVERPALACE),
    dataPath: 'src/games/silverpalace/data',
    localePath: 'src/games/silverpalace/locales',
    tabs: {
      characters: 'Characters',
      materials: 'Materials',
      weapons: 'Weapons',
      farmingRates: 'FarmingRates',
      events: 'Events',
      boxes: 'Boxes',
    },
    i18nTabs: {
      characters: 'Characters_i18n',
      materials: 'Materials_i18n',
      weapons: 'Weapons_i18n',
      events: 'Events_i18n',
      ui: 'UI_i18n',
    },
  },
};

/**
 * Discover all tab names → gid mappings for a Google Sheet.
 * Works for any publicly shared sheet (no publish-to-web required).
 *
 * @param {string} sheetId
 * @returns {Promise<Map<string, number>>} Map of tabName → gid
 */
async function discoverSheetTabs(sheetId) {
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/edit`;
  const response = await fetch(url);
  if (!response.ok) return new Map();

  const html = await response.text();
  const tabMap = new Map();

  // Parse minified JS: pattern [N,0,\"GID\",...[0,0,\"SheetName\"
  // The HTML encodes quotes as \" so they appear as \\" in the raw string
  const re = /\[\d+,0,\\"(\d+)\\".*?\[0,0,\\"([A-Za-z0-9_]+)\\"/sg;
  let m;
  while ((m = re.exec(html)) !== null) {
    tabMap.set(m[2], parseInt(m[1], 10));
  }

  return tabMap;
}

// Cache of discovered gids per sheet to avoid repeated fetches
const tabGidCache = new Map();

async function getTabGid(sheetId, tabName) {
  if (!tabGidCache.has(sheetId)) {
    console.log(`  Discovering tab gids for sheet ${sheetId}...`);
    const map = await discoverSheetTabs(sheetId);
    tabGidCache.set(sheetId, map);
    if (map.size > 0) {
      console.log(`  Found tabs: ${[...map.entries()].map(([n, g]) => `${n}(${g})`).join(', ')}`);
    }
  }
  return tabGidCache.get(sheetId).get(tabName);
}

/**
 * Fetch data from a Google Sheet tab.
 * Works with any publicly shared sheet — no publish-to-web required.
 *
 * @param {string} sheetId - The Google Sheet ID
 * @param {string|{name:string,gid:number}} tab - Tab name string, or { name, gid } object
 * @returns {Promise<Array<Object>>} Array of row objects
 */
async function fetchSheetData(sheetId, tab) {
  const tabLabel = typeof tab === 'object' ? tab.name : tab;

  // Resolve gid: use explicit gid if provided, otherwise auto-discover
  let gid = typeof tab === 'object' ? tab.gid : await getTabGid(sheetId, tab);

  // The `sheet=<name>` fallback below is ignored by Google's export endpoint, which then
  // returns the FIRST tab — so a missing tab used to sync another tab's rows under its
  // name. When discovery worked and simply has no such tab, stop here instead.
  if (gid === undefined && typeof tab !== 'object' && tabGidCache.get(sheetId)?.size > 0) {
    throw new Error(`Tab "${tabLabel}" not found in sheet`);
  }
  const tabParam = gid !== undefined ? `gid=${gid}` : `sheet=${encodeURIComponent(tabLabel)}`;
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&${tabParam}`;

  console.log(`  Fetching: ${tabLabel}...`);

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${tabLabel}: ${response.status} ${response.statusText}`);
  }

  const text = await response.text();

  // Parse CSV (strip \r to handle \r\n line endings)
  const lines = text.split('\n').map(l => l.replace(/\r$/, '')).filter(line => line.trim());
  if (lines.length < 2) return [];

  const headers = parseCSVLine(lines[0]);
  console.log(`    Headers: [${headers.join(', ')}]`);
  if (lines.length >= 2) {
    const firstValues = parseCSVLine(lines[1]);
    const preview = {};
    headers.slice(0, 6).forEach((h, i) => { if (h) preview[h] = firstValues[i] ?? ''; });
    console.log(`    First row sample: ${JSON.stringify(preview)}`);
  }

  const rows = lines.slice(1).map(line => {
    const values = parseCSVLine(line);
    const obj = {};
    headers.forEach((header, index) => {
      if (header) {
        const val = values[index] ?? null;
        // Empty cells and the literal `null` dropdown option both mean "not set".
        // The dropdowns are range-backed, and Sheets skips blank source rows, so the
        // "clear this cell" entry has to be a visible sentinel rather than a blank.
        const trimmed = typeof val === 'string' ? val.trim() : val;
        obj[header] = trimmed === '' || trimmed === 'null' ? null : val;
      }
    });
    return obj;
  });

  console.log(`    Found ${rows.length} rows`);
  return rows;
}

function parseCSVLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

// Endfield: [character field, sheet name column, sheet id column]
const MASTERY_COLUMNS = [
  ['mastery_basic_attack', 'mastery_basic_attack_special_name', 'mastery_basic_attack_id'],
  ['mastery_battle_skill', 'mastery_battle_skill_special_name', 'mastery_battle_skill_id'],
  ['mastery_combo_skill', 'mastery_combo_skill_special_name', 'mastery_combo_skill_id'],
  ['mastery_ultimate', 'mastery_ultimate_special_name', 'mastery_ultimate_id'],
];

/**
 * Build a material label -> game_id index from Materials tab rows.
 * Labels that appear more than once are dropped: an ambiguous name must not
 * silently resolve to whichever row happened to come last.
 */
function buildMaterialLabelIndex(rows) {
  const index = new Map();
  const ambiguous = new Set();

  for (const row of rows) {
    const label = String(row?.label ?? '').trim().toLowerCase();
    if (!label || row.game_id == null || row.game_id === '') continue;
    if (index.has(label)) {
      ambiguous.add(label);
      continue;
    }
    index.set(label, parseNumberOrString(row.game_id));
  }

  for (const label of ambiguous) {
    index.delete(label);
  }
  if (ambiguous.size > 0) {
    console.log(`    Ambiguous material labels ignored for name lookup: ${[...ambiguous].join(', ')}`);
  }
  return index;
}

function resolveMaterialIdByName(name, materialIdByLabel) {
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
 * the way the person who made it expects.
 *
 * @returns {number|string|null}
 */
function pickMaterialId(row, nameColumn, idColumn, materialIdByLabel, who, field) {
  const name = String(row[nameColumn] ?? '').trim();
  const byName = resolveMaterialIdByName(name, materialIdByLabel);
  const byId = row[idColumn] != null && row[idColumn] !== ''
    ? parseNumberOrString(row[idColumn])
    : null;

  if (byName != null) {
    if (byId != null && String(byName) !== String(byId)) {
      console.log(`    ${who}: ${field} — using "${name}" (${byName}); ${idColumn} says ${byId} (stale formula in sheet)`);
    }
    return byName;
  }
  if (name && materialIdByLabel) {
    console.log(`    ${who}: ${field} — "${name}" matches no Materials label; `
      + (byId != null ? `falling back to ${idColumn} ${byId}` : 'left empty'));
  }
  return byId;
}

/**
 * Transform character rows to the expected JSON structure
 *
 * Sheet columns: Seq, Rariy, Element, ElementCode, game_id, key, display_name,
 *                weapon, bolete_name, bolete_id, odendra_name, odendra_id,
 *                special_name, special_id, icon
 *
 * @param {Array<Object>} rows
 * @param {Map<string, number|string>} [materialIdByLabel] material label -> game_id,
 *        used to resolve columns whose `_id` counterpart is unreliable
 */
function transformCharacters(rows, materialIdByLabel) {
  const result = {};

  for (const row of rows) {
    if (!row.game_id) continue;

    const key = row.key || String(row.display_name || row.game_id).toLowerCase().replace(/\s+/g, '_').replace(/[()]/g, '');

    const character = {
      game_id: parseNumberOrString(row.game_id),
      display_name: row.display_name || '',
    };

    // Map sheet columns to JSON fields
    // Rariy (typo in sheet) -> rarity
    if (row.Rariy != null && row.Rariy !== '') {
      character.rarity = parseInt(row.Rariy, 10);
    } else if (row.Rarity != null && row.Rarity !== '') {
      character.rarity = parseInt(row.Rarity, 10);
    }

    // Element (text) -> element (prefer text over numeric code)
    if (row.Element) {
      character.element = row.Element;
    }

    // weapon (WW/Endfield) or weapon_type (GFL2)
    if (row.weapon) {
      character.weapon = row.weapon;
    }
    if (row.weapon_type) {
      character.weapon_type = row.weapon_type;
    }
    // DNA: characters equip a melee AND a ranged weapon simultaneously
    if (row.weapon_type_ranged) {
      character.weapon_type_ranged = row.weapon_type_ranged;
    }

    // icon
    if (row.icon) {
      character.icon = row.icon;
    }

    // Material IDs: the typed `_name` column wins over its `_id` formula (pickMaterialId)
    for (const field of ['bolete', 'odendra', 'special']) {
      const id = pickMaterialId(row, `${field}_name`, `${field}_id`, materialIdByLabel, character.display_name, field);
      if (id != null) character[field] = id;
    }

    // Endfield per-skill mastery material IDs.
    //
    // The `mastery_*_id` columns are formula cells and their references are off by
    // one (and by two for combo), so each one reports the material named in a
    // *different* column: mastery_battle_skill_id and mastery_combo_skill_id both
    // resolve from the Basic Attack name, which is why every character came out with
    // battle == combo. The hand-entered `_special_name` columns are the source of
    // truth — resolve them against the Materials tab and keep the id column only as
    // a fallback for sheets that don't carry the name column.
    for (const [field, nameColumn, idColumn] of MASTERY_COLUMNS) {
      const id = pickMaterialId(row, nameColumn, idColumn, materialIdByLabel, character.display_name, field);
      if (id != null) character[field] = id;
    }

    // WutheringWaves specific fields
    if (row.common) character.common = row.common;
    if (row.forgery) character.forgery = row.forgery;
    // Mongil StarDive: separate forgery columns for skill vs ascension
    if (row.forgery_skill) character.forgery_skill = row.forgery_skill;
    if (row.forgery_ascension) character.forgery_ascension = row.forgery_ascension;
    if (row.ascension != null && row.ascension !== '') {
      character.ascension = parseNumberOrString(row.ascension);
    }
    if (row.boss != null && row.boss !== '') {
      character.boss = parseNumberOrString(row.boss);
    }
    // Silver Palace: per-character gathering material (game_id)
    if (row.gathering != null && row.gathering !== '') {
      character.gathering = parseNumberOrString(row.gathering);
    }
    const weeklyBossVal = row.weeklyBoss ?? row.weeklyboss ?? row.weekly_boss;
    if (weeklyBossVal != null && weeklyBossVal !== '') {
      character.weeklyBoss = parseNumberOrString(weeklyBossVal);
    }

    // DNA: per-character talent/passive unlock material SubCategory
    if (row.talent) character.talent = row.talent;

    // GFL2 specific fields
    if (row.forgery_stock_boost_bar) {
      character.forgery_stock_boost_bar = row.forgery_stock_boost_bar;
    }
    if (row.forgery_transcription_conductor) {
      character.forgery_transcription_conductor = row.forgery_transcription_conductor;
    }

    // GFL2 bonus_stats (for 4-star characters)
    // Columns: bonus_stat_1_stat, bonus_stat_1_value, bonus_stat_2_stat, bonus_stat_2_value, etc.
    const bonusStats = [];
    for (let i = 1; i <= 6; i++) {
      const stat = row[`bonus_stat_${i}_stat`];
      const value = row[`bonus_stat_${i}_value`];
      if (stat && value != null && value !== '') {
        bonusStats.push({
          stat: stat,
          value: parseFloat(value),
        });
      }
    }
    if (bonusStats.length > 0) {
      character.bonus_stats = bonusStats;
    }

    // Endfield talent costs (per-character)
    // Columns: talent1_max, talent1_L1_credit, talent1_L1_proto_qty, talent1_L1_proto_tier, ...
    const talentCosts = {};
    for (const talentNum of [1, 2]) {
      const maxKey = `talent${talentNum}_max`;
      const maxLevel = row[maxKey] != null && row[maxKey] !== '' ? parseInt(row[maxKey], 10) : 0;
      if (maxLevel > 0) {
        const levels = {};
        for (let level = 1; level <= maxLevel; level++) {
          const credit = row[`talent${talentNum}_L${level}_credit`];
          const protoQty = row[`talent${talentNum}_L${level}_proto_qty`];
          const protoTier = row[`talent${talentNum}_L${level}_proto_tier`];
          if (credit != null && credit !== '') {
            const costEntry = { credit: parseInt(credit, 10) };
            if (protoQty != null && protoQty !== '' && protoTier != null && protoTier !== '') {
              costEntry.proto_skill = [parseInt(protoQty, 10), parseInt(protoTier, 10)];
            }
            levels[String(level)] = costEntry;
          }
        }
        if (Object.keys(levels).length > 0) {
          talentCosts[`talent${talentNum}`] = levels;
        }
      }
    }
    if (Object.keys(talentCosts).length > 0) {
      character.talent_costs = talentCosts;
    }

    result[uniqueKey(result, key, character, 'character')] = character;
  }

  return result;
}

/**
 * Transform material rows to the expected nested JSON structure
 *
 * Sheet columns: Category, CategoryCode, SubCategory, SubCatCode, Seq,
 *                game_id, key, label, tier, value, icon
 */
// Category spellings that differ between sheets. The canonical form is what
// FarmingRates and UI_i18n already use, so aliasing here keeps all three in sync.
const CATEGORY_ALIASES = {
  weekly_boss: 'weeklyBoss',
  weeklyboss: 'weeklyBoss',
  player_experience: 'player_exp',
  weapon_experience: 'weapon_exp',
};

function transformMaterials(rows) {
  const result = {};

  for (const row of rows) {
    if (!row.game_id) continue;

    // Use Category (text) for category key
    const category = CATEGORY_ALIASES[row.Category] ?? row.Category;
    if (!category) continue;

    const key = row.key || String(row.label || row.game_id).toLowerCase().replace(/\s+/g, '_');

    if (!result[category]) {
      result[category] = {};
    }

    const material = {
      game_id: parseNumberOrString(row.game_id),
      label: row.label || '',
      Category: category,
    };

    // SubCategory (text)
    if (row.SubCategory) {
      material.SubCategory = row.SubCategory;
    }

    // icon
    if (row.icon) {
      material.icon = row.icon;
    }

    // tier
    if (row.tier != null && row.tier !== '') {
      material.tier = parseInt(row.tier, 10);
    }

    // value (for EXP items)
    if (row.value != null && row.value !== '') {
      material.value = parseInt(row.value, 10);
    }

    // rarity (if present)
    if (row.rarity != null && row.rarity !== '') {
      material.rarity = parseInt(row.rarity, 10);
    }

    // version — the game patch the material arrived in; the inventory page folds by it.
    // Blank or 통합/all = shared by every version (credits, EXP) — kept as typed, the page decides.
    // Kept as text ("1.0", "2.1") so "2.10" doesn't collapse into "2.1". Tolerates the
    // "Verison" header typo, like Rarity/"Rairty" in weapons.
    const version = String(row.Version ?? row.version ?? row.Verison ?? '').trim();
    if (version) {
      material.version = version;
    }

    result[category][uniqueKey(result[category], key, material, `${category} material`)] = material;
  }

  return result;
}

/**
 * Transform weapon rows to the expected JSON structure
 *
 * Sheet columns: Seq, Rarity, Type, TypeCode, game_id, key, display_name,
 *                onyx_name, onyx_id, special_name, special_id, icon
 */
function transformWeapons(rows, materialIdByLabel) {
  const result = {};

  for (const row of rows) {
    if (!row.game_id) continue;

    const key = row.key || String(row.display_name || row.game_id).toLowerCase().replace(/\s+/g, '_');

    const weapon = {
      game_id: parseNumberOrString(row.game_id),
      display_name: row.display_name || '',
    };

    // Rarity (tolerate the "Rairty" header typo seen in some sheets, e.g. GFL2)
    const rarityVal = row.Rarity ?? row.Rairty;
    if (rarityVal != null && rarityVal !== '') {
      weapon.rarity = parseInt(rarityVal, 10);
    }

    // Type (text) -> type field (lowercase to match existing data)
    // Handles both 'Type' and 'weapon_type' column names across games
    const weaponType = row.Type || row.weapon_type;
    if (weaponType) {
      weapon.type = weaponType.toLowerCase();
    }

    // icon (handle both cases)
    const iconValue = row.icon || row.Icon;
    if (iconValue) {
      weapon.icon = iconValue;
    }

    // Material IDs: the typed `_name` column wins over its `_id` formula (pickMaterialId)
    for (const field of ['onyx', 'special']) {
      const id = pickMaterialId(row, `${field}_name`, `${field}_id`, materialIdByLabel, weapon.display_name, field);
      if (id != null) weapon[field] = id;
    }

    // WutheringWaves specific
    if (row.common) weapon.common = row.common;
    if (row.forgery) weapon.forgery = row.forgery;

    // DNA: ascension needs two distinct weapon_component SubCategories
    if (row.component_a) weapon.component_a = row.component_a;
    if (row.component_b) weapon.component_b = row.component_b;

    // Silver Palace: a checkbox for the few Motives whose breaks stop at 6 — the planner
    // must not charge them the 7th break (Unrevealed Record). Only written when ticked.
    if (String(row.no_break7 ?? '').trim().toUpperCase() === 'TRUE') weapon.no_break7 = true;

    result[uniqueKey(result, key, weapon, 'weapon')] = weapon;
  }

  return result;
}

/**
 * Transform farming rates rows to config format
 *
 * Sheet columns: category, stamina, unobtainable, source, value_per_item, sample_count, avg, run_1, run_2, ...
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
 *   forgery: combined to T2-equivalent drops = t1/3 + t2 + t3*3
 *   player_exp/weapon_exp: total EXP per run = sum(avg * value_per_item)
 */
function transformFarmingRates(rows) {
  const tierRows = {};
  const plainRows = {};

  // Blank/whitespace source columns must stay absent, not become `source: ''`
  const sourceOf = (row) => {
    const source = String(row.source || '').trim();
    return source ? { source } : {};
  };

  for (const row of rows) {
    const category = row.category || row.Category;
    if (!category) continue;
    row.category = category;
    const match = row.category.match(/^(.+)_(\d+)$/);
    if (match) {
      const base = match[1];
      const tier = match[2];
      if (!tierRows[base]) tierRows[base] = {};
      tierRows[base][tier] = row;
    } else {
      plainRows[row.category] = row;
    }
  }

  const result = {};

  for (const [category, row] of Object.entries(plainRows)) {
    const unobtainable = row.unobtainable || row.unobtaniable;
    if (String(unobtainable).toUpperCase() === 'TRUE') {
      result[category] = { unobtainable: true, ...sourceOf(row) };
    } else {
      result[category] = {
        drops: parseFloat(row.avg) || 0,
        stamina: parseInt(row.stamina, 10) || 0,
      };
    }
  }

  for (const [base, tiers] of Object.entries(tierRows)) {
    const allUnobtainable = Object.values(tiers).every(
      row => String(row.unobtainable || row.unobtaniable).toUpperCase() === 'TRUE'
    );
    if (allUnobtainable) {
      const sourceRow = Object.values(tiers).find(r => sourceOf(r).source);
      result[base] = { unobtainable: true, ...sourceOf(sourceRow || {}) };
      continue;
    }

    const stamina = parseInt(
      Object.values(tiers).find(r => r.stamina)?.stamina ?? 0, 10
    );

    if (base === 'forgery' || base === 'forgery_skill' || base === 'forgery_ascension' || base === 'forgery_weapon') {
      const t1 = parseFloat(tiers['1']?.avg) || 0;
      const t2 = parseFloat(tiers['2']?.avg) || 0;
      const t3 = parseFloat(tiers['3']?.avg) || 0;
      const t4 = parseFloat(tiers['4']?.avg) || 0;
      const t5 = parseFloat(tiers['5']?.avg) || 0;
      // T2-equivalent with 3:1 synthesis ratio (t4/t5 = 0 for games without them)
      result[base] = { drops: t1 / 3 + t2 + t3 * 3 + t4 * 9 + t5 * 27, stamina };
    } else if (base === 'player_exp' || base === 'weapon_exp') {
      // Total EXP per run = sum(avg * value_per_item)
      let totalExp = 0;
      for (const row of Object.values(tiers)) {
        totalExp += (parseFloat(row.avg) || 0) * (parseFloat(row.value_per_item) || 0);
      }
      result[base] = { drops: Math.round(totalExp), stamina };
    } else {
      const totalDrops = Object.values(tiers).reduce((sum, row) => sum + (parseFloat(row.avg) || 0), 0);
      result[base] = { drops: totalDrops, stamina };
    }
  }

  // If forgery_ascension/forgery_skill exist but 'forgery' doesn't,
  // synthesize a combined 'forgery' key so FinalMaterialNeeds can find it.
  if (!result.forgery) {
    const splitRates = ['forgery_ascension', 'forgery_skill', 'forgery_weapon']
      .map(k => result[k])
      .filter(r => r && !r.unobtainable && r.drops > 0);
    if (splitRates.length > 0) {
      const avgDrops = splitRates.reduce((s, r) => s + r.drops, 0) / splitRates.length;
      result.forgery = { drops: avgDrops, stamina: splitRates[0].stamina };
    }
  }

  return result;
}

/**
 * Read a column case-insensitively — sheet headers keep whatever casing the author typed,
 * so "eventID", "eventid" and "EventID" all have to resolve to the same field.
 */
function field(row, name) {
  if (!row) return undefined;
  if (row[name] !== undefined) return row[name];
  const wanted = name.trim().toLowerCase();
  const match = Object.keys(row).find((h) => h.trim().toLowerCase() === wanted);
  return match ? row[match] : undefined;
}

/**
 * Transform i18n rows to locale object
 *
 * Sheet columns: game_id, en, ko  (UI_i18n uses `key`, Events_i18n uses `eventID`)
 * Optional `desc_en` / `desc_ko` columns land under a `<key>.desc` key — used by
 * Events_i18n so an event's blurb can be translated alongside its name.
 * Returns: { "game_id": "translated_name", "game_id.desc": "translated blurb", ... }
 */
function transformI18n(rows, lang) {
  const result = {};

  for (const row of rows) {
    // UI_i18n 탭은 'key', Events_i18n 탭은 'eventID', 기타 i18n 탭은 'game_id'
    const rowKey = field(row, 'key') ?? field(row, 'game_id') ?? field(row, 'eventID');
    if (!rowKey) continue;

    const value = row[lang];
    if (value != null && value !== '') {
      result[String(rowKey)] = value;
    }

    // desc_{lang} 컬럼(선택): 설명 번역을 `<key>.desc` 로 저장
    const description = field(row, `desc_${lang}`);
    if (description != null && description !== '') {
      result[`${String(rowKey)}.desc`] = description;
    }

    // icon 컬럼: game.name.{gameId} 행에만 입력 → game.icon.{gameId} 키로 저장
    if (row.icon != null && row.icon !== '') {
      const k = String(rowKey);
      if (k.startsWith('game.name.')) {
        result[k.replace('game.name.', 'game.icon.')] = row.icon;
      }
    }
  }

  return result;
}

/**
 * Transform event rows into the timeline event array.
 *
 * Sheet columns (header names are case-insensitive):
 *   eventID     - stable key (sheet formula); `id` still accepted for older sheets,
 *                 auto-generated from name+startDate when both are blank
 *   name        - required — the only required column
 *   description - optional blurb shown on cards
 *   category    - "banner" or "event" (defaults to "event")
 *   cover       - full image URL; blank falls back to a color tile in the UI
 *   color       - hex accent color (defaults to #667eea)
 *   sourceUrl   - link to the official announcement
 *   startDate   - "YYYY-MM-DD HH:mm" in the event's own timezone
 *   endDate     - same format
 *   recurrence  - repeat period **in days** (16, 21, …). Not a named period: a
 *                 "2 week" rotation is often really 15 or 16 days, and the same
 *                 event can move between 2- and 3-week cycles. 0 / "always" = no cycle
 *   utcOffset   - hours; defaults to 8 (server time for most gacha games)
 *
 * Both dates are optional, which is what lets the sheet describe the two cases a
 * fixed window cannot:
 *   - a repeat with no published window ("every 16 days until further notice"):
 *     fill `recurrence`, leave the dates blank. `startDate` is an optional anchor
 *     that lets the app show the current cycle; `endDate` stops the repeat.
 *   - an announced-but-unscheduled event: name only, both dates blank -> TBA.
 * A date that is filled in but unusable is still dropped — that is a broken row,
 * not a deliberate blank.
 *
 * Unlike the other transforms this returns an array — event order is
 * chronological, not keyed by id.
 */
function transformEvents(rows) {
  const result = [];
  /** What the sheet's IFERROR wrappers put in a cell it could not compute. */
  const WARN = '⚠';

  for (const row of rows) {
    // Normalize headers so "Name"/"name"/"NAME" all work.
    const get = (key) => {
      const value = field(row, key);
      return value === null || value === undefined ? '' : String(value).trim();
    };

    const name = get('name');
    let startDate = get('startdate');
    let endDate = get('enddate');
    const recurrence = get('recurrence');

    if (!name) continue;

    // The sheet's date formulas emit "⚠" when startAt/endAt isn't a real date.
    // Treat that as an empty cell rather than dropping the whole row: a
    // recurring or TBA event legitimately has nothing to compute from.
    if (startDate === WARN) startDate = '';
    if (endDate === WARN) endDate = '';

    if (!startDate && !endDate && !recurrence) {
      console.log(`    Event has no schedule yet, syncing as TBA: ${name}`);
    }

    const category = get('category').toLowerCase() === 'banner' ? 'banner' : 'event';
    const utcOffsetRaw = get('utcoffset');
    const utcOffset = utcOffsetRaw === '' ? 8 : Number(utcOffsetRaw);

    result.push({
      id: [get('eventID'), get('id')].find((v) => v && v !== WARN)
        || `${name}__${startDate || recurrence || 'tba'}`.replace(/\s+/g, '-').toLowerCase(),
      name,
      description: get('description'),
      category,
      cover: get('cover'),
      color: get('color') || '#667eea',
      sourceUrl: get('sourceurl'),
      startDate,
      endDate,
      recurrence,
      utcOffset: Number.isFinite(utcOffset) ? utcOffset : 8,
    });
  }

  // Dateless rows (recurring / TBA) sort last — they have no place on a calendar.
  result.sort((a, b) => (a.startDate || '9999').localeCompare(b.startDate || '9999'));
  return result;
}

/**
 * Parse a value as number if it looks like one, otherwise keep as string
 */
function parseNumberOrString(value) {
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

/**
 * Write JSON data to file
 */
function writeJsonFile(filePath, data) {
  const fullPath = path.join(ROOT_DIR, filePath);
  const dir = path.dirname(fullPath);

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(fullPath, JSON.stringify(data, null, 2) + '\n');
  console.log(`  Written: ${filePath}`);
}

/**
 * Sync a single game's data
 */
async function syncGame(gameId, config) {
  console.log(`\nSyncing ${gameId}...`);

  if (!config.sheetId) {
    console.log(`  Skipped: No SHEET_ID_${gameId.toUpperCase()} environment variable set`);
    return;
  }

  try {
    // Characters reference materials by name, so the Materials tab is fetched up
    // front and its rows reused when that tab comes around in the loop below.
    const rowsByTab = new Map();
    const fetchTabOnce = async (tab) => {
      const tabLabel = typeof tab === 'object' ? tab.name : tab;
      if (!rowsByTab.has(tabLabel)) {
        rowsByTab.set(tabLabel, await fetchSheetData(config.sheetId, tab));
      }
      return rowsByTab.get(tabLabel);
    };

    let materialIdByLabel = null;
    let expandMaterialGroup = () => [];
    if (config.tabs.materials) {
      try {
        const materialRows = await fetchTabOnce(config.tabs.materials);
        materialIdByLabel = buildMaterialLabelIndex(materialRows);
        expandMaterialGroup = materialGroupExpander(transformMaterials(materialRows));
      } catch (error) {
        console.error(`  Could not index materials by name: ${error.message}`);
      }
    }

    // Sync data files
    for (const [dataType, tab] of Object.entries(config.tabs)) {
      const tabLabel = typeof tab === 'object' ? tab.name : tab;
      try {
        const rows = await fetchTabOnce(tab);

        let transformed;
        switch (dataType) {
          case 'characters':
            transformed = transformCharacters(rows, materialIdByLabel);
            break;
          case 'materials':
            transformed = transformMaterials(rows);
            break;
          case 'weapons':
            transformed = transformWeapons(rows, materialIdByLabel);
            break;
          case 'farmingRates':
            transformed = transformFarmingRates(rows);
            break;
          case 'events':
            transformed = transformEvents(rows);
            break;
          case 'boxes':
            transformed = transformBoxes(rows, (row, nameColumn, idColumn, who, field) =>
              pickMaterialId(row, nameColumn, idColumn, materialIdByLabel, who, field),
            console.log, expandMaterialGroup);
            break;
          default:
            console.log(`    Unknown data type: ${dataType}`);
            continue;
        }

        if (Object.keys(transformed).length === 0) {
          console.log(`    Skipped writing ${tabLabel}: no data returned (sheet empty or tab not found)`);
          continue;
        }

        // Sanity check: if syncing weapons but result has no 'type' field, it's likely character data
        if (dataType === 'weapons') {
          const firstItem = Object.values(transformed)[0];
          if (firstItem && firstItem.type === undefined) {
            console.log(`    Skipped writing ${tabLabel}: result missing 'type' field, looks like character data not weapon data`);
            continue;
          }
        }

        const fileName = dataType === 'characters' || dataType === 'weapons' ? dataType.slice(0, -1) : dataType;
        if (dataType === 'materials') {
          const previousPath = path.join(ROOT_DIR, config.dataPath, 'materials.json');
          if (fs.existsSync(previousPath)) {
            reportMaterialIdChanges(gameId, JSON.parse(fs.readFileSync(previousPath, 'utf8')), transformed);
          }
        }
        writeJsonFile(`${config.dataPath}/${fileName}.json`, transformed);
      } catch (error) {
        console.error(`  Error syncing ${tabLabel}: ${error.message}`);
      }
    }

    // Sync locale files
    // Collect i18n data from all tabs and merge into per-language files
    const locales = { en: {}, ko: {} };

    for (const [dataType, tab] of Object.entries(config.i18nTabs)) {
      const tabLabel = typeof tab === 'object' ? tab.name : tab;
      try {
        const rows = await fetchSheetData(config.sheetId, tab);

        for (const lang of ['en', 'ko']) {
          const translations = transformI18n(rows, lang);
          // ui 탭은 locale의 ui 섹션에 merge (다른 탭들과 동일 키 이름 사용)
          locales[lang][dataType] = translations;
        }
      } catch (error) {
        console.error(`  Error syncing ${tabLabel}: ${error.message}`);
      }
    }

    // Write locale files
    for (const [lang, data] of Object.entries(locales)) {
      if (Object.keys(data).length > 0) {
        writeJsonFile(`${config.localePath}/${lang}.json`, data);
      }
    }

    console.log(`  Done!`);
  } catch (error) {
    console.error(`  Error: ${error.message}`);
  }
}

/**
 * Main entry point
 */
async function main() {
  console.log('Google Sheets Sync');
  console.log('==================');

  const args = process.argv.slice(2);
  const gameArg = args.find(arg => arg.startsWith('--game='));
  const targetGame = gameArg?.split('=')[1];

  if (targetGame) {
    if (!GAMES[targetGame]) {
      console.error(`Unknown game: ${targetGame}`);
      console.error(`Available games: ${Object.keys(GAMES).join(', ')}`);
      process.exit(1);
    }
    await syncGame(targetGame, GAMES[targetGame]);
  } else {
    for (const [gameId, config] of Object.entries(GAMES)) {
      await syncGame(gameId, config);
    }
  }

  console.log('\nSync complete!');
}

main().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
