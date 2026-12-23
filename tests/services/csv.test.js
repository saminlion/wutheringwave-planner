import { describe, it, expect } from 'vitest';
import { parseCSV } from '../../scripts/lib/csv.js';

describe('parseCSV — the sheets\' CSV export', () => {
  it('rows, empty cells, quotes and commas inside a cell, \\r\\n line ends', () => {
    expect(parseCSV('id,name,qty\r\n1,"Boss, the ""Big"" one",3\r\n2,,\r\n')).toEqual([
      ['id', 'name', 'qty'], ['1', 'Boss, the "Big" one', '3'], ['2', '', ''],
    ]);
  });

  it('a cell with line breaks stays one cell of its row', () => {
    const text = 'eventID,en,ko,desc_en,desc_ko\r\n9402990001,A,가,"First line,\nsecond, line","첫 줄\r\n\r\n둘째, 줄"\r\n9402990002,B,나,,';
    const rows = parseCSV(text);
    expect(rows.length).toBe(3);
    expect(rows[1]).toEqual(['9402990001', 'A', '가', 'First line,\nsecond, line', '첫 줄\n\n둘째, 줄']);
    expect(rows[2]).toEqual(['9402990002', 'B', '나', '', '']);
  });

  it('blank lines are dropped, rows of empty cells are kept (as before)', () => {
    expect(parseCSV('a,b\n\n  \n,\n1,2')).toEqual([['a', 'b'], ['', ''], ['1', '2']]);
    expect(parseCSV('')).toEqual([]);
  });
});
