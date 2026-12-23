/**
 * Put values into a UI text: "{n} runs" + { n: 34 } → "34 runs".
 *
 * `{n:run|runs}` picks its word by the value, one first: "{n} {n:run|runs}" reads "1 run" and
 * "34 runs". (Every count used to take the plural — "~1 days", "1 runs".) A language without
 * plurals simply doesn't use it. The words may hold the value too: "Every {n:day|{n} days}".
 *
 * @param {string} text
 * @param {Object<string, string|number>} vars
 */
export function fillText(text, vars = {}) {
  return Object.entries(vars).reduce((out, [name, value]) => out
    .replaceAll(`{${name}}`, () => String(value))
    .replace(new RegExp(`\\{${name}:([^|}]*)\\|([^}]*)\\}`, 'g'), (_all, one, many) => (String(value) === '1' ? one : many)),
  String(text ?? ''));
}

export default fillText;
