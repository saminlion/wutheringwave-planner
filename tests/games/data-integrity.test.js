import { describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useGameStore } from '@/store/game';
import { getEnabledGames, getGame } from '@/games';
import { processMaterials } from '@/services/materialHelper/core';

/**
 * Every registered game, current data, no mocks — a new game is covered the moment it is
 * added to src/games/index.js.
 *
 * Why this exists: a goal entry whose id is not in materials.json is invisible in Final
 * Material Needs (no category to draw it under) yet still counted as missing by Complete,
 * so the planner says "insufficient" with nothing to farm. That happened when a processor
 * hardcoded a game_id the sheet later renumbered. Any code path that produces an id the
 * data does not contain fails here.
 */

// Feed every cost row of costs.json through the real processor for one character/weapon.
function collectCostRows(node, rows = []) {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return rows;
  const row = {};
  for (const [key, value] of Object.entries(node)) {
    const isQty = typeof value === 'number';
    const isTiered = Array.isArray(value) && value.every((v) => typeof v === 'number');
    if (isQty || isTiered) row[key] = value;
    else collectCostRows(value, rows);
  }
  if (Object.keys(row).length) rows.push(row);
  return rows;
}

function resolve(rows, info) {
  const out = {};
  for (const row of rows) {
    for (const [key, value] of Object.entries(row)) processMaterials(out, key, value, info);
  }
  delete out.processed;
  return out;
}

const games = getEnabledGames().map(({ id }) => [id, getGame(id)]);

describe.each(games)('%s data integrity', (gameId, game) => {
  const materials = game.getData('materials') || {};
  // EXP costs are totals keyed by their category name; everything else by game_id
  const known = new Set(Object.keys(materials));
  for (const category of Object.values(materials)) {
    for (const item of Object.values(category)) known.add(String(item.game_id));
  }
  // WW / NTE / Mongil ship costs.json as `[ { character, weapon } ]`; the calculators unwrap it
  // the same way (materialHelper/character.js). Reading `costs.character` off the array gave
  // no rows, so the cost check below passed for those games without checking anything.
  const rawCosts = game.getData('costs') || {};
  const costs = Array.isArray(rawCosts) ? rawCosts[0] || {} : rawCosts;

  beforeEach(() => {
    setActivePinia(createPinia());
    useGameStore().switchGame(gameId);
  });

  it('material game_ids are unique', () => {
    const seen = new Map();
    const dupes = [];
    for (const [category, items] of Object.entries(materials)) {
      for (const [key, item] of Object.entries(items)) {
        const id = String(item.game_id);
        if (seen.has(id)) dupes.push(`${id}: ${seen.get(id)} and ${category}.${key}`);
        else seen.set(id, `${category}.${key}`);
      }
    }
    expect(dupes).toEqual([]);
  });

  // tiers.js is the one place game_ids are typed into code instead of coming from the sheet
  const tiers = game.config?.materials?.tiers || game.getData('tiers') || {};
  const byId = new Map();
  for (const category of Object.values(materials)) {
    for (const item of Object.values(category)) byId.set(String(item.game_id), item);
  }

  it('every tiers.js entry is in materials.json under the same SubCategory and tier', () => {
    const wrong = [];
    for (const [subCategory, tierMap] of Object.entries(tiers)) {
      for (const [tier, entry] of Object.entries(tierMap)) {
        const ids = [entry?.game_id, ...Object.keys(entry?.synthesizable?.extra ?? {})];
        ids.forEach((id, i) => {
          if (!byId.has(String(id))) wrong.push(`${subCategory} T${tier}: ${id} not in materials.json`);
          else if (i === 0) {
            const m = byId.get(String(id));
            if (m.SubCategory !== subCategory || Number(m.tier) !== Number(tier)) {
              wrong.push(`${subCategory} T${tier}: ${id} is ${m.SubCategory} T${m.tier} in the data`);
            }
          }
        });
      }
    }
    expect(wrong).toEqual([]);
  });

  it('no material of a synthesized SubCategory is missing from tiers.js', () => {
    const listed = new Set(Object.values(tiers).flatMap((t) => Object.values(t).map((e) => String(e?.game_id))));
    const unlisted = [...byId.values()]
      .filter((m) => Object.hasOwn(tiers, m.SubCategory) && !listed.has(String(m.game_id)))
      .map((m) => `${m.SubCategory} T${m.tier}: ${m.game_id} ${m.label}`);
    expect(unlisted).toEqual([]);
  });

  // The check above only looks inside SubCategories tiers.js already has. A sheet that adds a
  // whole new tier line (WW 2026-12: warborn, storm, artificial, fang, shell, stone, wing,
  // flash) passed it with nothing in tiers.js — those materials then never synthesised.
  it('a new tier line next to a synthesized one is in tiers.js too', () => {
    const synthesizedCategories = new Set(
      [...byId.values()].filter((m) => Object.hasOwn(tiers, m.SubCategory)).map((m) => m.Category),
    );
    const tiersBySub = new Map();
    for (const m of byId.values()) {
      if (!synthesizedCategories.has(m.Category) || m.tier == null) continue;
      const key = `${m.Category}/${m.SubCategory}`;
      if (!tiersBySub.has(key)) tiersBySub.set(key, new Set());
      tiersBySub.get(key).add(Number(m.tier));
    }
    const missing = [...tiersBySub]
      .filter(([key, tierSet]) => tierSet.size > 1 && !Object.hasOwn(tiers, key.split('/')[1]))
      .map(([key, tierSet]) => `${key} (T${[...tierSet].sort().join('/T')})`);
    expect(missing).toEqual([]);
  });

  // boxes.json comes from the Boxes tab; the sync resolves names, so an id here that
  // materials.json lacks means a Materials row was renumbered or removed after the sync.
  it('every box and everything in it exists in materials.json', () => {
    const wrong = [];
    for (const [key, box] of Object.entries(game.getData('boxes') || {})) {
      if (!byId.has(String(box.game_id))) wrong.push(`box ${key}: ${box.game_id} not in materials.json`);
      if (!['fixed', 'select', 'substitute'].includes(box.type)) wrong.push(`box ${key}: type "${box.type}"`);
      for (const { game_id: id, qty, cost } of box.contents || []) {
        if (!byId.has(String(id))) wrong.push(`box ${key}: content ${id} not in materials.json`);
        const amount = box.type === 'substitute' ? cost : qty;
        if (!(amount > 0)) wrong.push(`box ${key}: content ${id} ${box.type === 'substitute' ? 'cost' : 'qty'} ${amount}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  for (const [type, dataType] of [['character', 'characters'], ['weapon', 'weapons']]) {
    it(`every material a ${type} can need exists in materials.json`, () => {
      const rows = collectCostRows(costs[type]);
      expect(rows.length, `${type} cost rows found in costs.json`).toBeGreaterThan(0);
      const unknown = new Set();
      for (const info of Object.values(game.getData(dataType) || {})) {
        for (const id of Object.keys(resolve(rows, info))) {
          if (!known.has(id)) unknown.add(`${info.display_name ?? info.game_id}: ${id}`);
        }
      }
      expect([...unknown]).toEqual([]);
    });
  }
});
