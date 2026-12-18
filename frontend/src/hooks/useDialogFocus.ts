/**
 * useDialogFocus — keyboard focus for hand-built overlays (Equoria-2no8y).
 *
 * The shared Dialog (components/ui/dialog.tsx) moves focus in, holds it with a
 * Tab/Shift+Tab trap, and gives it back. Overlays that must keep their own look
 * and timing (the "While you were away" card, the celebration moment) use this
 * hook for the same behaviour, built on the same `getFocusable` helper. It does
 * NOT handle Escape or history: each overlay already owns its own dismissal.
 *
 * While `active`:
 *  - on activation, focus moves to the first focusable control inside the
 *    container (or the container itself, which needs tabIndex={-1});
 *  - Tab / Shift+Tab wrap inside the container;
 *  - on deactivation or unmount, focus returns to the element that had it
 *    before, if that element is still on the page.
 */
import { useEffect, type RefObject } from 'react';
import { getFocusable } from '@/components/ui/dialogPresence';

export function useDialogFocus(containerRef: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const node = containerRef.current;
    if (!node) return;

    const opener = document.activeElement as HTMLElement | null;
    (getFocusable(node)[0] ?? node).focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const focusables = getFocusable(node);
      if (focusables.length === 0) {
        event.preventDefault();
        node.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (current === first || current === node || !current || !node.contains(current)) {
          event.preventDefault();
          last.focus();
        }
      } else if (current === last || !current || !node.contains(current)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
    };
  }, [containerRef, active]);
}
