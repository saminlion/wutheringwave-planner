import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue';
import { useConfirm } from '@/composables/useConfirm';

/**
 * The keyboard of a growth dialog, for the page that opens it: the dialog takes the focus, Tab stays
 * inside it, Esc closes it, and the focus goes back to where it was.
 * (Without this Esc went to whatever was focused behind the dialog.)
 *
 * @param {import('vue').Ref<boolean>} open
 * @param {() => void} close
 */
export function useDialogKeys(open, close) {
  const { visible: confirming } = useConfirm();
  const dialog = () => document.querySelector('.ui-dialog.dlg');
  let back = null;

  watch(open, async (isOpen) => {
    if (isOpen) back = document.activeElement;
    await nextTick();
    if (isOpen) {
      const el = dialog();
      if (!el) return;
      el.tabIndex = -1;
      el.focus({ preventScroll: true });
    } else if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true });
  });

  // capture: before the page behind it, and before the confirm dialog closes itself on the same key
  const onKey = (e) => {
    if (!open.value || confirming.value) return;
    const el = dialog();
    if (!el) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      const stops = [...el.querySelectorAll('button, select, input, a[href]')].filter((x) => !x.disabled && x.offsetParent !== null);
      const i = stops.indexOf(document.activeElement);
      const to = e.shiftKey ? (i <= 0 ? stops.at(-1) : null) : (i === stops.length - 1 || !el.contains(document.activeElement) ? stops[0] : null);
      if (to) { e.preventDefault(); to.focus(); }
    }
  };
  onMounted(() => window.addEventListener('keydown', onKey, true));
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true));
}

export default useDialogKeys;
