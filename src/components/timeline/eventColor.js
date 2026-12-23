/**
 * An event's `color` is sheet data, so a colour someone picked is kept (bar fill, card stripe,
 * cover tile). The sheet's default — `#667eea`, also useEvents' fallback for a blank cell — means
 * nobody picked one; those events take the app's neutral tokens instead of all turning purple.
 */
const UNSET = new Set(['', '#667eea']);

/** The event's own colour, or null when it only carries the default. */
export const customColor = (color) => {
  const value = String(color ?? '').trim().toLowerCase();
  return UNSET.has(value) ? null : value;
};

/** Black or white, whichever reads on `hex` (WCAG relative luminance). */
export const inkOn = (hex) => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex ?? '').trim());
  if (!m) return '#ffffff';
  const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  const channel = (i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  // contrast with white vs with near-black (#111): pick the larger
  return (1.05 / (lum + 0.05)) >= ((lum + 0.05) / 0.0555) ? '#ffffff' : '#111111';
};
