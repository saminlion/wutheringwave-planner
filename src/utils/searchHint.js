/**
 * A search box's placeholder: "Search characters ( / )" names the key that focuses it, which a phone
 * doesn't have — there it is only "Search characters".
 */
export const searchHint = (text) => (globalThis.matchMedia?.('(hover: none)')?.matches
  ? String(text).replace(/\s*\( \/ \)\s*$/, '')
  : text);

export default searchHint;
