/**
 * What the stock boxes accept, as one text per material (useStockDrafts):
 *
 * - `20`  → the amount just received, added to the stock (the Planner's boxes, on Received);
 * - `=339` → the stock overwritten with a total, `=0` clears it (written for a typed `339`
 *   by the Planner's boxes on Total and by the Inventory's).
 *
 * Commas and spaces are ignored (`35,000`). A blank box is "nothing to do", never 0. A received
 * amount must be a whole number from 1; a total a whole number from 0. Anything else is refused
 * with a reason and nothing is saved, so a typo can't quietly change the stock.
 *
 * Errors come back as locale keys (planner.input.*).
 */

export const MAX_QTY = 1e10;

const clean = (s) => String(s ?? '').replace(/[,\s]/g, '');

/** A total for the stock: { n } or { err }. */
export function parseTotal(s) {
  const raw = clean(s);
  if (/^\d+$/.test(raw) && Number(raw) < MAX_QTY) return { n: Number(raw) };
  if (/^\d+$/.test(raw)) return { err: 'planner.input.too_big' };
  if (raw.startsWith('-')) return { err: 'planner.input.total_int' };
  if (raw.includes('.')) return { err: 'planner.input.total_no_decimal' };
  return { err: 'planner.input.total_int' };
}

/** What a stock box holds: { empty } · { n } received · { set } overwrite · { err }. */
export function parseAdd(s) {
  const raw = clean(s);
  if (!raw) return { empty: true };
  if (raw.startsWith('=')) {
    if (raw === '=') return { err: 'planner.input.total_after_eq' };
    const t = parseTotal(raw.slice(1));
    return t.err ? { err: t.err } : { set: t.n };
  }
  if (/^\+?\d+$/.test(raw)) {
    const n = Number(raw.replace('+', ''));
    if (n === 0) return { err: 'planner.input.zero' };
    return n < MAX_QTY ? { n } : { err: 'planner.input.too_big' };
  }
  if (/^-\d+$/.test(raw)) return { err: 'planner.input.negative' };
  if (/^[+-]?\d*\.\d+$/.test(raw)) return { err: 'planner.input.no_decimal' };
  return { err: 'planner.input.add_int' };
}
