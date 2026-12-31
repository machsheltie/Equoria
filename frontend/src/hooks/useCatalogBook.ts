/** What the Sale Catalog's book and the shortlist's book both do (Equoria-aqxv4.7). */
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

/** How far the book's own list and the page are scrolled. */
export interface BookSpot {
  list: number;
  page: number;
}

/** Both from `useCatalogPlace`. */
export interface BookPlaceProps {
  /** Where the player left this book. Used once, when its horses are first drawn. */
  startAt?: BookSpot;
  onPlace?: (spot: BookSpot) => void;
}

const scrollKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

/** Whether the player has scrolled the page themselves since the book appeared. */
function useHasScrolled() {
  const hasScrolled = useRef(false);
  useEffect(() => {
    // What the player does, not the scroll event: the browser scrolls too.
    const note = (event: Event) => {
      // Sideways, as a trackpad sends it when the player swipes back.
      if (event instanceof WheelEvent && Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (event instanceof KeyboardEvent) {
        // In a box or on a button these keys do not move the page.
        const onControl = (event.target as Element).closest('input, select, textarea, button');
        if (!scrollKeys.has(event.key) || onControl) return;
      }
      hasScrolled.current = true;
    };
    const kinds = ['wheel', 'touchmove', 'keydown'];
    kinds.forEach((kind) => window.addEventListener(kind, note, { passive: true }));
    return () => kinds.forEach((kind) => window.removeEventListener(kind, note));
  }, []);
  return hasScrolled;
}

/**
 * Puts the book back where the player left it, once its horses are drawn, and tells from
 * then on where it is. Before that it tells nothing: a page still being read is short, and
 * its scroll is nobody's place. `isDrawn` is false while another page's horses are shown.
 */
export function useBookPlace(
  list: RefObject<HTMLUListElement | null>,
  isDrawn: boolean,
  { startAt, onPlace }: BookPlaceProps
) {
  const isPlaced = useRef(false);
  const hasScrolled = useHasScrolled();
  const latest = useRef(startAt);
  useLayoutEffect(() => {
    latest.current = startAt;
  });

  // Layout effects: they end before another page is drawn, whose scroll is not this one's.
  useLayoutEffect(() => {
    if (!isDrawn) return undefined;
    const rows = list.current;
    const start = isPlaced.current ? undefined : latest.current;
    if (start && rows) rows.scrollTop = start.list;
    const tell = () => {
      if (isPlaced.current) onPlace?.({ list: rows?.scrollTop ?? 0, page: window.scrollY });
    };
    // After the browser's own try, which ran while the last page was still up.
    const frame = window.requestAnimationFrame(() => {
      isPlaced.current = true;
      // A player who scrolled while the page was slow to come is not pulled away.
      if (start && !hasScrolled.current && window.scrollY !== start.page) {
        window.scrollTo(0, start.page);
      }
      tell();
    });
    rows?.addEventListener('scroll', tell, { passive: true });
    window.addEventListener('scroll', tell, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      rows?.removeEventListener('scroll', tell);
      window.removeEventListener('scroll', tell);
    };
  }, [list, isDrawn, onPlace, hasScrolled]);
}

/**
 * What was under the keyboard can go: Next when its page fails, Try again when it is
 * pressed, a horse that lost its star. The keyboard then waits at the count, and at Try
 * again when there is one. The answer goes on the book itself.
 */
export function useBookKeyboard(
  count: RefObject<HTMLHeadingElement | null>,
  again: RefObject<HTMLButtonElement | null>
) {
  const holdsKeyboard = useRef(false);
  useLayoutEffect(() => {
    const active = document.activeElement;
    const isLost = holdsKeyboard.current && (active === null || active === document.body);
    if (isLost || (active !== null && active === count.current)) {
      (again.current ?? count.current)?.focus();
    }
  });
  return {
    onFocus: () => {
      holdsKeyboard.current = true;
    },
    onBlur: () => {
      holdsKeyboard.current = false;
    },
  };
}

/**
 * A page the player turned to starts at its top, and the book comes back into sight. The
 * answer is called as a page is turned.
 */
export function useTurnedPage(
  list: RefObject<HTMLUListElement | null>,
  count: RefObject<HTMLHeadingElement | null>,
  isDrawn: boolean,
  page: number
) {
  const isTurning = useRef(false);
  useEffect(() => {
    if (!isTurning.current || !isDrawn) return;
    isTurning.current = false;
    if (list.current) list.current.scrollTop = 0;
    const heading = count.current;
    if (heading && heading.getBoundingClientRect().top < 0) heading.scrollIntoView();
    // `page` too: one that is known already is drawn without a wait.
  }, [list, count, isDrawn, page]);
  return () => {
    isTurning.current = true;
  };
}
