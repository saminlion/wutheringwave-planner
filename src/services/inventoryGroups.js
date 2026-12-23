/**
 * Lays out the inventory page: Category → (version fold) → SubCategory → materials.
 *
 * The Materials sheet's `Version` column (→ materials.json `version`) only matters inside the
 * categories that use it. A category with no versioned material renders exactly as before; one
 * that has versions gets a fold per version, newest first. Versionless rows of such a category
 * (blank, or 통합 / 공통 / all / common) sit above its folds, once. Every material appears exactly
 * once on the page — a category without versions (credit, boss, ascension…) is never repeated.
 *
 * Versions compare numerically per dot segment, so "2.10" sorts after "2.9". Categories,
 * subcategories and materials keep their materials.json order.
 */

/** Version cells that mean "not tied to a version" (compared lowercased). */
const UNVERSIONED = new Set(['', '통합', '공통', 'all', 'common']);

export const isUnversioned = (version) =>
  UNVERSIONED.has(String(version ?? '').trim().toLowerCase());

const compareVersionsDesc = (a, b) =>
  b.localeCompare(a, undefined, { numeric: true, sensitivity: 'base' });

const pushTo = (subCategories, material) => {
  (subCategories[material.SubCategory] ??= []).push(material);
};

/**
 * @param {Array<{Category: string, SubCategory?: string, version?: string}>} materials
 * @returns {Array<{
 *   category: string,
 *   base: Object<string, Array>,                       // versionless rows, by SubCategory
 *   versions: Array<{version: string, count: number, subCategories: Object<string, Array>}>,
 * }>} `versions` is empty for a category that has no versioned material
 */
export function groupInventory(materials) {
  const byCategory = new Map();

  for (const material of materials) {
    if (!byCategory.has(material.Category)) {
      byCategory.set(material.Category, { category: material.Category, base: {}, byVersion: new Map() });
    }
    const group = byCategory.get(material.Category);

    if (isUnversioned(material.version)) {
      pushTo(group.base, material);
      continue;
    }
    const version = String(material.version).trim();
    if (!group.byVersion.has(version)) group.byVersion.set(version, { version, count: 0, subCategories: {} });
    const fold = group.byVersion.get(version);
    pushTo(fold.subCategories, material);
    fold.count += 1;
  }

  return [...byCategory.values()].map(({ category, base, byVersion }) => ({
    category,
    base,
    versions: [...byVersion.values()].sort((a, b) => compareVersionsDesc(a.version, b.version)),
  }));
}

/** Fold-state key: versions are per category, so "1" in common and "1" in forgery are separate. */
export const foldKey = (category, version) => `${category}::${version}`;

/** A fold the user never toggled starts open only if it is its category's newest version. */
export const isOpenByDefault = (categoryGroup, version) => categoryGroup.versions[0]?.version === version;

/**
 * The inventory as material-board sections (the planner's cards, every material of the game):
 * a SubCategory with several tiers is one card of its tiers, an EXP category one card, the other
 * materials of one SubCategory one card of all of them (one material: a single card). A category
 * with versions gets its versionless cards first, then a fold per version, newest first.
 * Categories that come to one card and no folds share one block (credits, each EXP kind…).
 *
 * @param {ReturnType<typeof groupInventory>} groups
 * @param {Object} h
 * @param {(id) => string} h.label         a material's name
 * @param {(key) => string} h.catName      a Category / SubCategory's name
 * @param {(cat) => string} h.sectionName  a category's heading
 * @param {(cat) => boolean} h.isExp       an EXP category (items carry a value)
 * @param {Object} h.needs                 what the goals need ({ id | expCategory: qty }) — a card none of them needs is `unused`
 * @param {(version) => string} h.versionLabel
 * @param {(group, version) => boolean} h.isOpen
 */
/** A group card with more than this many materials spans the whole row (MaterialBoard `.wide`). */
export const WIDE_GROUP = 8;
const isWide = (fam) => Boolean(fam.group && fam.items.length > WIDE_GROUP);

export function inventorySections(groups, { label, catName, sectionName, isExp, needs = {}, versionLabel, isOpen }) {
  const toItem = (m) => ({ id: String(m.game_id), label: label(m.game_id), icon: m.icon, tier: m.tier, rarity: m.rarity ?? m.tier });
  const used = (keys) => keys.some((k) => (needs[k] || 0) > 0);
  const cardsOf = (cat, sec, subCategories, scope) => {
    const out = [];
    if (isExp(cat)) {
      const list = Object.values(subCategories).flat().filter((m) => m?.value > 0).sort((a, b) => a.value - b.value)
        .map((m) => ({ ...toItem(m), value: m.value }));
      if (list.length) out.push({ key: cat, label: catName(cat), exp: true, items: list, needKeys: [cat], sec, unused: !used([cat]) });
      return out;
    }
    Object.entries(subCategories).forEach(([sub, list]) => {
      const tiered = list.length > 1 && new Set(list.map((m) => m.tier)).size > 1;
      const items = (tiered ? [...list].sort((a, b) => (a.tier || 0) - (b.tier || 0)) : list).map(toItem);
      const needKeys = items.map((it) => it.id);
      const base = { items, needKeys, sec, unused: !used(needKeys) };
      if (tiered) out.push({ ...base, key: `${cat}::${sub}${scope}`, sub, label: catName(sub), tiered: true });
      else if (items.length > 1) out.push({ ...base, key: `${cat}::${sub}::all${scope}`, sub, label: catName(sub), group: true });
      else out.push({ ...base, key: items[0].id, label: items[0].label, single: true });
    });
    return out;
  };
  const list = groups.map((g) => {
    const sec = sectionName(g.category);
    // an EXP category is one card whatever its versions: it counts as its total value and its need
    // is keyed by the category (a card per version was keyed `cat@version` and read a need of 0)
    if (isExp(g.category)) {
      const all = {};
      [g.base, ...g.versions.map((f) => f.subCategories)].forEach((subs) => Object.entries(subs).forEach(([sub, l]) => { (all[sub] ||= []).push(...l); }));
      return { key: g.category, label: sec, families: cardsOf(g.category, sec, all, ''), folds: [] };
    }
    return {
      key: g.category,
      label: sec,
      families: cardsOf(g.category, sec, g.base, ''),
      folds: g.versions.map((f) => ({
        key: foldKey(g.category, f.version),
        version: f.version,
        label: versionLabel(f.version),
        count: f.count,
        open: isOpen(g, f.version),
        families: cardsOf(g.category, sec, f.subCategories, `@${f.version}`),
      })),
    };
  }).filter((s) => s.families.length || s.folds.length);
  // a card that takes a whole row (a group of more than WIDE_GROUP) keeps its own heading: merged,
  // it pushed the small cards beside it onto a row of their own under a six-name heading
  const lone = list.filter((s) => s.families.length === 1 && !s.folds.length && !isWide(s.families[0]));
  if (lone.length < 2) return list;
  const at = list.indexOf(lone[0]);
  const merged = { key: lone.map((s) => s.key).join('+'), label: lone.map((s) => s.label).join(' · '), families: lone.flatMap((s) => s.families), folds: [] };
  const rest = list.filter((s) => !lone.includes(s));
  return [...rest.slice(0, at), merged, ...rest.slice(at)];
}
