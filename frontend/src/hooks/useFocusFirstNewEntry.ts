import { useEffect, useRef, type RefObject } from 'react';
import { focusInView } from '@/lib/focusInView';

/** The ids of a list's entries, one array for each page loaded so far. */
export type IdsByPage = readonly (readonly number[])[];

interface Press {
  button: HTMLElement;
  list: HTMLElement;
  /** How many pages there were at the press: the page asked for comes after them. */
  pages: number;
  seen: Set<number>;
  /** The load is over, whatever it brought. */
  settled: boolean;
}

/**
 * "Show more" goes away with the last page, and the keyboard's place with it
 * (Equoria-r4j5y). The first new entry of the page the button asked for takes the focus,
 * unless the player has moved somewhere else while the page loaded. An entry that another
 * read of the list brought to an earlier page never does: such a read can also cancel the
 * page, and then the load ends well without one.
 *
 * Call the returned function from the press with the button and the load it started.
 * `selector` finds the entries under `listRef`; give each tabIndex -1 and its id as
 * data-entry-id. Where the button can give way to another one, `standInRef` is on both.
 */
export function useFocusFirstNewEntry(
  listRef: RefObject<HTMLElement | null>,
  selector: string,
  idsByPage: IdsByPage,
  standInRef?: RefObject<HTMLElement | null>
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
    const brought = new Set(
      idsByPage
        .slice(last.pages)
        .flat()
        .filter((id) => !last.seen.has(id))
    );
    const first = [...last.list.querySelectorAll<HTMLElement>(selector)].find((entry) =>
      brought.has(Number(entry.dataset.entryId))
    );
    if (first) {
      press.current = null;
      focusInView(first);
    } else if (!last.button.isConnected && standInRef?.current) {
      press.current = null;
      focusInView(standInRef.current);
    } else if (last.settled && last.button.getAttribute('aria-busy') !== 'true') {
      // The page failed, was cancelled or brought nothing new.
      press.current = null;
    }
  });

  return (button: HTMLElement, load: Promise<unknown>) => {
    const list = listRef.current;
    if (!list) return;
    const made: Press = {
      button,
      list,
      pages: idsByPage.length,
      seen: new Set(idsByPage.flat()),
      settled: false,
    };
    press.current = made;
    const settle = () => {
      made.settled = true;
    };
    void load.then(settle, settle);
  };
}
