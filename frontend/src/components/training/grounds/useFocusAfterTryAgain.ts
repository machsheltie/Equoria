/**
 * A Try Again that worked is gone, and keyboard focus with it (Equoria-dcpyc.12). `target`
 * then takes it, unless the player has gone elsewhere; while it answers null, it is waited for.
 */

import { useEffect, useRef } from 'react';

export function useFocusAfterTryAgain(target: () => HTMLElement | null | undefined) {
  const triedAgain = useRef<Element | null>(null);
  useEffect(() => {
    const now = document.activeElement;
    if (!triedAgain.current || now === triedAgain.current) return;
    if (now && now !== document.body) {
      triedAgain.current = null;
      return;
    }
    const next = target();
    if (!next) return;
    triedAgain.current = null;
    next.focus();
  });
  return (read: () => unknown) => {
    triedAgain.current = document.activeElement;
    void read();
  };
}
