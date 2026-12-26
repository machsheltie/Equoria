import { useEffect, useRef } from 'react';

/**
 * A pressed button is switched off while it works, and gone when somebody else was first, so
 * the browser drops the player's place: the refusal takes it, and is in view. Give the
 * refusal's element this ref and tabIndex -1.
 */
export function useRefusalFocus(message: string | null | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message && document.activeElement === document.body) ref.current?.focus();
  }, [message]);
  return ref;
}
