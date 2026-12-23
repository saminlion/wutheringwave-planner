/**
 * A picture whose URL no longer answers (GFL2: 54 of 58 portraits, their wiki deleted the files) must
 * not put the browser's broken-image mark on a tile or an avatar. A portrait says whose it is with
 * `data-name` and gets the first letter of the name instead — a goal shown only by its portrait would
 * otherwise be an empty ring; anything else is hidden, and what is around it (the rarity colour, the
 * name) still says what it is. `error` doesn't bubble, so it is caught on the way down, for every <img>
 * of the app at once. A new `src` that loads shows again.
 * Places that draw something else instead (cards, event covers, game icons) have their own @error.
 */
const escape = (c) => (/[a-z0-9\u00a1-\uffff]/i.test(c) ? c : '?');
export const letterPicture = (name) => {
  const letter = escape([...String(name).trim()][0]?.toUpperCase() ?? '?');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#59617a"/><text x="20" y="28" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" font-weight="700" fill="#fff">${letter}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};

export function hideBrokenImages(root = document) {
  const isImg = (el) => el?.tagName === 'IMG';
  root.addEventListener('error', (e) => {
    const img = e.target;
    if (!isImg(img)) return;
    if (img.dataset.name && !img.src.startsWith('data:')) img.src = letterPicture(img.dataset.name);
    else img.dataset.broken = '';
  }, true);
  root.addEventListener('load', (e) => { if (isImg(e.target)) delete e.target.dataset.broken; }, true);
}

export default hideBrokenImages;
