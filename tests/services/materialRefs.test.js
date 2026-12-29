import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildMaterialLabelIndex, pickDirectMaterialId, pickMaterialId } from '../../scripts/lib/materialRefs.js';
import wwMaterials from '@/games/wutheringwave/data/materials.json';

afterEach(() => vi.restoreAllMocks());

const quietLog = () => vi.spyOn(console, 'log').mockImplementation(() => {});
const index = (rows) => buildMaterialLabelIndex(rows);

describe('pickDirectMaterialId', () => {
  const labels = index([
    { label: 'Iris', game_id: '4130010001' },
    { label: 'Mysterious Code', game_id: '4140010001' },
  ]);

  it('takes the typed name over a formula column that holds something else', () => {
    const log = quietLog();
    const row = { boss_name: 'Mysterious Code', boss: '40' };
    expect(pickDirectMaterialId(row, ['boss'], labels, 'Sanhua', 'boss')).toBe(4140010001);
    expect(log.mock.calls.join('\n')).toMatch(/boss says 40 \(stale formula in sheet\)/);
  });

  it('agrees silently when the formula is right', () => {
    const log = quietLog();
    const row = { ascension_name: 'Iris', ascension: '4130010001' };
    expect(pickDirectMaterialId(row, ['ascension'], labels, 'x', 'ascension')).toBe(4130010001);
    expect(log).not.toHaveBeenCalled();
  });

  it('falls back to the formula column when the name is blank or unknown', () => {
    const log = quietLog();
    expect(pickDirectMaterialId({ boss_name: null, boss: '4140010001' }, ['boss'], labels, 'x', 'boss')).toBe(4140010001);
    expect(pickDirectMaterialId({ boss_name: 'Typo', boss: '4140010001' }, ['boss'], labels, 'x', 'boss')).toBe(4140010001);
    expect(log.mock.calls.join('\n')).toMatch(/"Typo" matches no Materials label/);
    // unreleased row: both blank (the sheet's `null` option is parsed to null)
    expect(pickDirectMaterialId({ boss_name: null, boss: null }, ['boss'], labels, 'x', 'boss')).toBeNull();
  });

  it('reads a sheet with no name column as before (DNA ascension is a SubCategory)', () => {
    expect(pickDirectMaterialId({ ascension: 'boss_core' }, ['ascension'], labels, 'x', 'ascension')).toBe('boss_core');
    expect(pickDirectMaterialId({ ascension: '' }, ['ascension'], labels, 'x', 'ascension')).toBeNull();
  });

  it('does not invent a value the sheet has no column for (DNA boss_name without boss)', () => {
    expect(pickDirectMaterialId({ boss_name: 'Mysterious Code' }, ['boss'], labels, 'x', 'boss')).toBeNull();
  });

  // Endfield 2026-12-28: unreleased operators have their mastery names set to `null`, and the id formulas
  // beside them answer "⚠". It was stored as a material id, so a goal could never be completed.
  it('the sheet\'s error mark is no id: a name not known yet leaves the material out', () => {
    const log = quietLog();
    const cols = ['mastery_ultimate_special_name', 'mastery_ultimate_id'];
    const row = { mastery_ultimate_special_name: null, mastery_ultimate_id: '⚠' };
    expect(pickMaterialId(row, ...cols, labels, 'Wafarin', 'mastery_ultimate')).toBeNull();
    expect(pickDirectMaterialId({ boss: '⚠' }, ['boss'], labels, 'x', 'boss')).toBeNull();
    expect(log).not.toHaveBeenCalled(); // left open on purpose: nothing to report
    // a typed name still wins over the mark; a typo is reported
    expect(pickMaterialId({ ...row, mastery_ultimate_special_name: 'Iris' }, ...cols, labels, 'x', 'm')).toBe(4130010001);
    log.mockClear();
    expect(pickMaterialId({ ...row, mastery_ultimate_special_name: 'Irsi' }, ...cols, labels, 'x', 'm')).toBeNull();
    expect(log.mock.calls.join('\n')).toMatch(/"Irsi" matches no Materials label; left empty/);
    expect(index([{ label: 'New', game_id: '⚠' }]).has('new')).toBe(false);
  });

  it('finds the weekly boss under each header spelling, with its own name column', () => {
    const cols = ['weeklyBoss', 'weeklyboss', 'weekly_boss'];
    quietLog();
    expect(pickDirectMaterialId({ weeklyBoss_name: 'Iris', weeklyBoss: '50' }, cols, labels, 'x', 'weeklyBoss')).toBe(4130010001);
    expect(pickDirectMaterialId({ weeklyboss_name: 'Iris', weeklyboss: '50' }, cols, labels, 'x', 'weeklyBoss')).toBe(4130010001);
    expect(pickDirectMaterialId({ weekly_boss: '7150010001' }, cols, labels, 'x', 'weeklyBoss')).toBe(7150010001);
  });
});

// A real WW Characters row as the sheet exports it since the Materials Version column
// shifted the Lookup ranges: the formula columns hold CategoryCodes 30/40/50.
describe('WW Characters row against the real materials.json', () => {
  const rows = Object.values(wwMaterials).flatMap((category) => Object.values(category));
  const labels = index(rows);
  const byLabel = (label) => rows.find((m) => m.label === label);
  const sanhua = {
    display_name: 'Sanhua',
    ascension_name: 'Wintry Bell', ascension: '30',
    boss_name: 'Sound Keeping Tacet Core', boss: '40',
    weeklyBoss_name: 'Unending Destruction', weeklyBoss: '50',
  };

  it.each([
    ['ascension', ['ascension'], 'Wintry Bell', 'ascension'],
    ['boss', ['boss'], 'Sound Keeping Tacet Core', 'boss'],
    ['weeklyBoss', ['weeklyBoss', 'weeklyboss', 'weekly_boss'], 'Unending Destruction', 'weekly'],
  ])('%s resolves to the named material, not the CategoryCode', (field, columns, label, category) => {
    quietLog();
    const id = pickDirectMaterialId(sanhua, columns, labels, 'Sanhua', field);
    expect(byLabel(label)).toBeDefined();
    expect(id).toBe(byLabel(label).game_id);
    expect(byLabel(label).Category).toBe(category);
  });
});
