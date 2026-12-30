/**
 * Keeps the keyboard in an area whose controls come and go, such as a list that turns
 * (Equoria-yaagy.4, yaagy.5). When the control that holds it goes away, it is handed to the
 * control marked `data-turn="first"`, else to the first marked `data-turn`, else to `rest`.
 */
import { useLayoutEffect, useRef, type FocusEvent } from 'react';

export function useKeptFocus() {
  const area = useRef<HTMLDivElement>(null);
  const rest = useRef<HTMLHeadingElement>(null);
  /** What holds the keyboard in the area. */
  const held = useRef<Element | null>(null);

  useLayoutEffect(() => {
    if (!held.current || held.current.isConnected) return;
    held.current = null;
    const next =
      area.current?.querySelector<HTMLElement>('[data-turn="first"]') ??
      area.current?.querySelector<HTMLElement>('[data-turn]');
    (next ?? rest.current)?.focus();
  });

  /** For the area's own element. */
  const watch = {
    onFocus: (event: FocusEvent) => {
      held.current = event.target;
    },
    // Leaving the window keeps the control active; only a real move lets go.
    onBlur: (event: FocusEvent) => {
      if (document.activeElement !== event.target) held.current = null;
    },
  };
  return { area, rest, watch };
}
