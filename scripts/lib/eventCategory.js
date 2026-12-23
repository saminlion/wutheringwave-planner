/**
 * The timeline track an event belongs to, from the Events tab's `category` cell.
 *
 * The cell says what kind of event it is in the sheet's own words — "Character Banner", "Weapon
 * Banner", "Giveaway Banner", "Login", "Combat", "Double"… — and the timeline has two tracks. Only
 * the exact word "banner" used to count, so 38 Wuthering Waves banners and 4 Endfield ones synced as
 * plain events and stood among them (2026-12-23).
 */
export const eventCategory = (cell) => (/banner|배너/i.test(String(cell ?? '')) ? 'banner' : 'event');

export default eventCategory;
