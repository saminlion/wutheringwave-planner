import { reactive } from 'vue';
import { useLocale } from '@/composables/useLocale';

// Icon URLs that failed to load. The URLs come from the sheet (`game.icon.<id>`), and some hosts
// refuse hotlinks (i.namu.wiki answers 403): such a game is shown with no icon instead of a
// broken image. Shared, so the header tabs and Settings agree.
const failed = reactive(new Set());

export function useGameIcon() {
  const { tUI } = useLocale();
  const urlOf = (game) => {
    const key = `game.icon.${game.id}`;
    const url = tUI(key);
    return url !== key ? url : null;
  };
  /** The game's icon URL, or null when it has none or it failed to load. */
  const iconOf = (game) => {
    const url = urlOf(game);
    return url && !failed.has(url) ? url : null;
  };
  /** For the <img>'s error event. */
  const iconFailed = (game) => {
    const url = urlOf(game);
    if (url) failed.add(url);
  };
  return { iconOf, iconFailed };
}

export default useGameIcon;
