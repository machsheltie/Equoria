import { useEffect, useRef, useState, type RefObject } from 'react';
import { useFocusFirstNewEntry, type IdsByPage } from '@/hooks/useFocusFirstNewEntry';

/** What `fetchNextPage` ends with, as far as this needs it. */
interface LoadResult {
  isError?: boolean;
  data?: { pages?: unknown[]; idsByPage?: IdsByPage };
}

/**
 * "Show more" for a list that can be read again while its next page loads. Such a read
 * cancels the page; the load then ends well without one, and `dropped` is true until the
 * next press (Equoria-ciene). The page is never asked for again by itself.
 * Keeps the keyboard's place too; see useFocusFirstNewEntry for the arguments.
 * Where one element shows one filtered list after another, `listName` tells them apart.
 */
export function useShowMore(
  listRef: RefObject<HTMLElement | null>,
  selector: string,
  idsByPage: IdsByPage,
  { standInRef, listName }: { standInRef?: RefObject<HTMLElement | null>; listName?: string } = {}
) {
  const keepPlace = useFocusFirstNewEntry(listRef, selector, idsByPage, standInRef);
  const presses = useRef(0);
  const nameNow = useRef(listName);
  const [droppedFrom, setDroppedFrom] = useState<{
    list: HTMLElement;
    name: string | undefined;
    pages: number;
  } | null>(null);

  // Another list in its place, or the page came some other way: nothing left to say.
  useEffect(() => {
    nameNow.current = listName;
    if (
      droppedFrom &&
      (listRef.current !== droppedFrom.list ||
        listName !== droppedFrom.name ||
        idsByPage.length > droppedFrom.pages)
    ) {
      setDroppedFrom(null);
    }
  });

  const showMore = (button: HTMLElement, load: Promise<unknown>) => {
    keepPlace(button, load);
    const list = listRef.current;
    const pages = idsByPage.length;
    const press = ++presses.current;
    const name = listName;
    setDroppedFrom(null);
    void load.then(
      (result) => {
        const { isError, data } = result as LoadResult;
        const loaded = (data?.idsByPage ?? data?.pages)?.length;
        if (press !== presses.current || !list || listRef.current !== list) return;
        if (nameNow.current !== name || isError || loaded === undefined || loaded > pages) return;
        setDroppedFrom({ list, name, pages });
      },
      // A failure is said where the button is, by the list's own error line.
      () => {}
    );
  };

  return [showMore, droppedFrom !== null] as const;
}
