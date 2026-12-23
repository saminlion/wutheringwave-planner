/**
 * The material board's sections as rows. Every category keeps its own heading over its own cards;
 * one that needs less than a whole row shares the row with others — side by side, never under a
 * joined heading.
 *
 * Sections stay in order. A small one goes to the first row that still has room for it (the coin's
 * row fills up with the EXP and boss cards after it); one that fills a row stands alone.
 *
 * @param {Array} sections
 * @param {number} cols                 card columns the board has
 * @param {(section) => number} widthOf card columns a section's cards need (Infinity: rows of its own)
 * @returns {Array<{ key, strip: boolean, secs: Array }>} in a strip each section has `at` (its first
 *   card column), `span`, and `last` (it runs on to the board's right edge)
 */
export function boardRows(sections, cols, widthOf) {
  const rows = [];
  sections.forEach((sec) => {
    const span = widthOf(sec);
    if (span >= cols) { rows.push({ used: cols, secs: [sec] }); return; }
    let row = rows.find((r) => r.used + span <= cols);
    if (!row) rows.push(row = { used: 0, secs: [] });
    row.secs.push({ ...sec, at: row.used, span });
    row.used += span;
  });
  return rows.map(({ secs }) => ({
    key: secs[0].key,
    strip: secs.length > 1,
    secs: secs.map((sec, i) => ({ ...sec, last: i === secs.length - 1 })),
  }));
}

export default boardRows;
