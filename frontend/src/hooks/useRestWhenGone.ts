import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * For a button that its own action takes away (Equoria-r4j5y): if the keyboard was on it,
 * it moves to `rest`, which is drawn in the same pass. Give `pressed` to the button, or to
 * the part of the page that goes with it, and `rest` to what stands in its place.
 */
export function useRestWhenGone<T extends HTMLElement>() {
  const rest = useRef<T>(null);
  const owed = useRef(false);
  // React runs the returned clean-up while it is still on the page.
  const pressed = useCallback((going: HTMLElement | null) => {
    if (!going) return undefined;
    return () => {
      if (going.contains(document.activeElement)) owed.current = true;
    };
  }, []);
  useLayoutEffect(() => {
    if (!owed.current) return;
    owed.current = false;
    rest.current?.focus();
  });
  return { pressed, rest };
}
