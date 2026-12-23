/**
 * An event's texts in the UI's language when the sheet's Events_i18n row has none.
 *
 * Most blank rows need no translator: a weapon banner is named exactly like its weapon ("Nightmare's
 * Desire"), and the description is only what kind of event it is ("LoginEvent", "Weapon Banner
 * Event", "Nitsa Ark Banner"). The sheet already translates the weapon and the character, and the kinds are a
 * short list (`timeline.kind.*`). Anything else stays as the sheet has it.
 *
 * @param {Object} h
 * @param {(key) => string} h.tUI
 * @param {Array<{ items: Object, t: (id, fallback) => string }>} h.named  characters / weapons and their translator
 */
export function createEventText({ tUI, named }) {
  const byEnglish = new Map();
  named.forEach(({ items, t }) => Object.values(items || {}).forEach((item) => {
    const key = String(item?.display_name ?? '').trim().toLowerCase();
    if (key && !byEnglish.has(key)) byEnglish.set(key, () => t(item.game_id, item.display_name));
  }));
  const nameOf = (english) => byEnglish.get(String(english ?? '').trim().toLowerCase())?.() ?? null;
  const kindOf = (words) => {
    const key = `timeline.kind.${words.toLowerCase().replace(/\s*event$/, '').replace(/\s+/g, '') || 'event'}`;
    const text = tUI(key);
    return text && text !== key ? text : null;
  };

  return {
    /** The name of the character or weapon the event is named after, or null. */
    name: nameOf,
    /** "LoginEvent" → 출석 이벤트, "Nitsa Ark Banner" → 니사 아크 배너; null when it is a sentence of its own. */
    description(english) {
      const text = String(english ?? '').trim();
      if (!text) return null;
      // the one sentence the sheets repeat word for word on every login event
      if (/^log-?\s?in during the event's duration for pulls/i.test(text)) return kindOf('loginrewards');
      const kind = kindOf(text) ?? nameOf(text);
      if (kind) return kind;
      const banner = /^(.+?)\s+((?:ark\s+|weapon\s+)?banner)(?:\s+event)?$/i.exec(text);
      // (a name spelt differently from the Characters tab — "Nitsa", "Nites" — stays in English)
      return banner ? `${nameOf(banner[1]) ?? banner[1]} ${kindOf(banner[2]) ?? banner[2]}` : null;
    },
  };
}

export default createEventText;
