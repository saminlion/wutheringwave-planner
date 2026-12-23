/**
 * A value for a quoted attribute selector: `[data-id="${attrValue(id)}"]`.
 * Inside quotes only `"` and `\` need escaping; CSS.escape also escapes a leading digit
 * (`\34 110…`), which some DOMs (happy-dom in the tests) don't read back inside quotes.
 */
export const attrValue = (value) => String(value).replace(/["\\]/g, '\\$&');

export default attrValue;
