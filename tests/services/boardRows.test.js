import { describe, it, expect } from 'vitest';
import { boardRows } from '@/services/boardRows';

const secs = (o) => Object.entries(o).map(([key, need]) => ({ key, need }));
const rowsOf = (o, cols) => boardRows(secs(o), cols, (s) => s.need);
const keys = (rows) => rows.map((r) => r.secs.map((s) => s.key));

describe('the board: categories as rows', () => {
  it('small categories share a row side by side, a big one stands alone', () => {
    const rows = rowsOf({ credit: 1, common: 2, forgery: 4, boss: 1, weekly: 1, ascension: 1, exp: 1 }, 3);
    expect(keys(rows)).toEqual([['credit', 'common'], ['forgery'], ['boss', 'weekly', 'ascension'], ['exp']]);
    expect(rows.map((r) => r.strip)).toEqual([true, false, true, false]);
  });

  it('a later small one fills the room left in an earlier row', () => {
    expect(keys(rowsOf({ credit: 1, common: 3, exp: 1, boss: 2 }, 3))).toEqual([['credit', 'exp'], ['common'], ['boss']]);
  });

  it('each keeps its own columns; only the last runs on to the edge', () => {
    const [row] = rowsOf({ a: 1, b: 2, c: 1 }, 6);
    expect(row.secs.map(({ key, at, span, last }) => [key, at, span, last])).toEqual([['a', 0, 1, false], ['b', 1, 2, false], ['c', 3, 1, true]]);
  });

  it('one column (a phone): every category on a row of its own; none is lost at any width', () => {
    expect(keys(rowsOf({ a: 1, b: 1, c: Infinity }, 1))).toEqual([['a'], ['b'], ['c']]);
    const all = { a: 1, b: 3, c: 2, d: Infinity, e: 1, f: 1, g: 5 };
    for (let cols = 1; cols <= 8; cols++) {
      const rows = rowsOf(all, cols);
      expect(keys(rows).flat().sort(), cols).toEqual(Object.keys(all));
      rows.filter((r) => r.strip).forEach((r) => expect(r.secs.reduce((n, s) => n + s.span, 0)).toBeLessThanOrEqual(cols));
    }
  });
});
