/**
 * Read a CSV export into rows of cells.
 *
 * Quotes are followed across line breaks: a cell typed with line breaks in it (an event's
 * description) is one cell. Splitting the text into lines first cut such a cell at its first line
 * and turned the rest into rows of their own (WW events, 2026-12-23).
 *
 * Rows that are blank lines are dropped; \r\n and \n both end a row.
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const endRow = () => {
    row.push(cell);
    cell = '';
    if (row.length > 1 || row[0].trim()) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') { cell += '"'; i += 1; } else inQuotes = !inQuotes;
    } else if (inQuotes) {
      if (ch !== '\r') cell += ch;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') endRow();
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) endRow();
  return rows;
}

export default parseCSV;
