import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { focusInView } from '@/lib/focusInView';

interface Press {
  button: HTMLElement;
  list: HTMLElement;
  /** The entries on screen at the press. */
  seen: Set<Element>;
  loaded: boolean;
}

/**
 * "Show more" goes away with the last page, and the keyboard's place with it
 * (Equoria-r4j5y). The first entry the button brought takes the focus, unless the player has
 * moved somewhere else while the page loaded.
 *
 * Call `keepPlace` from the press with the button and the load it started. `selector` finds
 * the entries under `listRef`; give them tabIndex -1. Where a failed page takes the button
 * away, `fallbackRef` is the button standing in for it.
 */
export function useFocusFirstNewEntry(
  listRef: RefObject<HTMLElement | null>,
  selector: string,
  fallbackRef?: RefObject<HTMLElement | null>
) {
  const press = useRef<Press | null>(null);

  useEffect(() => {
    const last = press.current;
    if (!last) return;
    const active = document.activeElement;
    // Another list in its place, or the player elsewhere: leave the keyboard there.
    if (listRef.current !== last.list || (active !== document.body && active !== last.button)) {
      press.current = null;
      return;
    }
    const first = [...last.list.querySelectorAll<HTMLElement>(selector)].find(
      (entry) => !last.seen.has(entry)
    );
    if (first) {
      press.current = null;
      focusInView(first);
    } else if (!last.button.isConnected && fallbackRef?.current) {
      press.current = null;
      focusInView(fallbackRef.current);
    } else if (last.loaded && last.button.getAttribute('aria-busy') !== 'true') {
      // The page brought nothing new.
      press.current = null;
    }
  });

  return useCallback(
    (button: HTMLElement, load: Promise<{ isError: boolean }>) => {
      const list = listRef.current;
      if (!list) return;
      const made: Press = {
        button,
        list,
        seen: new Set(list.querySelectorAll(selector)),
        loaded: false,
      };
      press.current = made;
      void load.then(({ isError }) => {
        if (!isError) made.loaded = true;
        // The button keeps the focus; with a stand-in, the effect still has to move it.
        else if (!fallbackRef && press.current === made) press.current = null;
      });
    },
    [listRef, selector, fallbackRef]
  );
}
