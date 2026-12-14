import { describe, it, expect, vi } from 'vitest';
import * as processor from '@/games/silverpalace/materialProcessor';
import { processMaterials } from '@/services/materialHelper/core';
import { getLevelRangeDiff } from '@/services/materialHelper/plannerCalc';
import { ProgressionEngine } from '@/core/engine/progression';
import config from '@/games/silverpalace/config';
import costs from '@/games/silverpalace/data/costs.json';
import characters from '@/games/silverpalace/data/character.json';
import weapons from '@/games/silverpalace/data/weapon.json';
import materials from '@/games/silverpalace/data/materials.json';

// Real data, real lookups: the store only hands out this game's materials and processor.
vi.mock('@/store/game', () => ({
  useGameStore: () => ({
    getData: (type) => (type === 'materials' ? materials : null),
    currentGame: { materialProcessor: processor },
  }),
}));

vi.mock('@/utils/logger', () => ({
  default: { debug: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const { processMaterial, SUPPORTED_KEYS } = processor;

const engine = new ProgressionEngine({ costs, processMaterials, getLevelRangeDiff });
const clean = (result) => Object.fromEntries(Object.entries(result).filter(([k]) => k !== 'processed'));

const byId = {};
for (const category of Object.values(materials)) {
  for (const m of Object.values(category)) byId[m.game_id] = m;
}
const DETECTIVE = Object.values(characters).find((c) => c.display_name === 'Detective');
const motive = (name) => Object.values(weapons).find((w) => w.display_name === name);
const credit = Object.values(materials.credit)[0].game_id;

const maxSettings = () => {
  const s = config.createCharacterInitialSettings();
  s.targetLevel = config.formFields.characterLevelItems.at(-1).value;
  for (const k of Object.keys(s.activeSkills)) if (k.endsWith('_target_level')) s.activeSkills[k] = 10;
  for (const k of Object.keys(s.passiveSkills)) if (k.endsWith('_target_level')) s.passiveSkills[k] = 1;
  return s;
};

describe('Silver Palace materialProcessor', () => {
  it('supports every key used by costs.json', () => {
    const used = new Set();
    const tables = [costs.character.level, costs.character.skill, costs.character.passive,
      ...Object.values(costs.weapon)];
    for (const table of tables) for (const entry of Object.values(table)) Object.keys(entry).forEach((k) => used.add(k));
    const shared = new Set(['credit', 'player_exp', 'weapon_exp']);
    expect([...used].filter((k) => !shared.has(k) && !SUPPORTED_KEYS.includes(k))).toEqual([]);
  });

  it('resolves tiered keys through the character series and Identity', () => {
    const acc = {};
    processMaterial(acc, 'common', [3, 1], DETECTIVE);
    processMaterial(acc, 'forgery', [6, 4], DETECTIVE);
    const picked = Object.keys(acc).map((id) => byId[id]);
    expect(picked.map((m) => [m.Category, m.SubCategory, m.tier])).toEqual([
      ['common', DETECTIVE.common, 1],
      ['forgery', DETECTIVE.forgery, 4],
    ]);
  });

  it('charges the 7th Motive break one Unrevealed Record of the Motive rarity', () => {
    for (const w of Object.values(weapons).filter((x) => !x.no_break7)) {
      const acc = {};
      processMaterial(acc, 'unrevealed_record', 1, w);
      const [id] = Object.keys(acc);
      expect(byId[id].SubCategory).toBe('unrevealed_record');
      expect(byId[id].rarity).toBe(w.rarity);
    }
  });

  it('charges nothing for the 7th break of Motives that stop at 6', () => {
    const stopped = Object.values(weapons).filter((w) => w.no_break7).map((w) => w.display_name).sort();
    expect(stopped).toEqual(['The Burned to Cinders Mystery', 'The Resurrection Mystery']);

    const settings = { currentLevel: '80', targetLevel: '80A' };
    const w = motive('The Resurrection Mystery');
    expect(clean(engine.calculateWeaponMaterials(settings, w, w.rarity))).toEqual({});
  });

  it('max character totals match the game data (COSTS_DATA.md)', () => {
    const result = clean(engine.calculateCharacterMaterials(maxSettings(), DETECTIVE));
    expect(result.player_exp).toBe(4_771_400);
    const forgery = (tier) => result[Object.values(materials.forgery)
      .find((m) => m.SubCategory === DETECTIVE.forgery && m.tier === tier).game_id];
    // 4 Methods × (Lv1→10) + passive + 12 nodes
    expect([1, 2, 3, 4].map(forgery)).toEqual([4 * 8 + 3 + 6, 4 * 8 + 6, 4 * 8 + 14, 4 * 13 + 14]);
    expect(result[DETECTIVE.weeklyBoss]).toBe(4 * 9 + 14);
    expect(result[DETECTIVE.ascension]).toBe(47);
    expect(result[DETECTIVE.gathering]).toBe(93);
    const twin = Object.values(materials.special).find((m) => m.SubCategory === 'twin_argent');
    expect(result[twin.game_id]).toBe(4);
    // every id the calculation produced exists in materials.json
    for (const id of Object.keys(result)) {
      if (id !== 'player_exp') expect(byId[id], id).toBeTruthy();
    }
    expect(result[credit]).toBe(1_145_140 + 354_000 + 4 * 300_250 + 3_750 + 335_750);
  });

  it('max 5★ Motive totals match the game data', () => {
    const w = Object.values(weapons).find((x) => x.rarity === 5);
    const settings = { currentLevel: '1', targetLevel: config.formFields.weaponLevelItems.at(-1).value };
    const result = clean(engine.calculateWeaponMaterials(settings, w, w.rarity));
    expect(result.weapon_exp).toBe(3_790_750);
    expect(result[credit]).toBe(909_780 + 236_000);
  });
});
