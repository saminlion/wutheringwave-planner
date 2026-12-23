/**
 * The width a thin scrollbar takes away from its box, as `--ui-sbw` on :root: 0 where scrollbars
 * overlay the content (phones, macOS default), ~11px where they don't. Boxes that scroll subtract it
 * from their right padding, so their content keeps the same right edge either way.
 */
export function measureScrollbar(doc = document) {
  const box = doc.createElement('div');
  box.style.cssText = 'position:absolute;top:-99px;width:60px;height:30px;overflow-y:scroll;scrollbar-width:thin';
  doc.body.appendChild(box);
  const width = Math.min(12, Math.max(0, box.offsetWidth - box.clientWidth));
  box.remove();
  doc.documentElement.style.setProperty('--ui-sbw', `${width}px`);
  return width;
}
