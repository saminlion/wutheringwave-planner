import { useLocale } from '@/composables/useLocale';
import { useGameStore } from '@/store/game';

/**
 * A game's own word for an element, weapon type or class (`ignis`, `dual_blades`, `hero`) in the UI's
 * language: `filter.<gameId>.<value>` from the locales (the sheet's UI_i18n wins over the base file),
 * else the config's English label, else the value as words.
 */
export function useGameTerm() {
  const { tUI } = useLocale();
  const gameStore = useGameStore();
  const words = (value) => String(value).split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

  return (value, label = '') => {
    if (!value) return '—';
    if (value === 'all') return tUI('common.all');
    const key = `filter.${gameStore.currentGameId}.${value}`;
    const text = tUI(key);
    return text && text !== key ? text : (label || words(value));
  };
}

export default useGameTerm;
