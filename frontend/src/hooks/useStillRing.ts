/**
 * Keeps the buttons of the ring where they are (Equoria-aqxv4.6). One press on Buy pays, so
 * it must not come under a finger because the panel says something else now.
 *
 * - What stands above the buttons keeps the height it was first drawn with. A longer color or
 *   a new trait takes its room from the picture, which is `ring-panel__about`'s to give.
 * - With very large text the picture has little to give. What stands above then gets taller,
 *   and the window scrolls by as much, so the buttons stay where they are on the glass.
 * - The panel never gets shorter, or a window scrolled to its end would slide down.
 * - Words and lists that come and go above the buttons have a place of their own there, `notes`.
 *   The height is measured without them, so the buttons stand where they do when it is empty.
 *
 * Another width or text size starts afresh.
 */
import { useLayoutEffect, useRef, useState } from 'react';

/** What scrolls the panel: the phone's window, or the page. */
function scrollerOf(panel: HTMLElement): Element {
  for (let each = panel.parentElement; each; each = each.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(each).overflowY)) return each;
  }
  return document.scrollingElement ?? document.documentElement;
}

export function useStillRing() {
  const panel = useRef<HTMLElement>(null);
  const about = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const [notes, setNotes] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const [whole, above, below] = [panel.current, about.current, words.current];
    // Without a layout, as in a unit test, there is nothing to hold.
    if (!whole || !above || !below || typeof ResizeObserver === 'undefined') return;
    let size = '';
    let tallest = 0;
    const hold = () => {
      const now = `${whole.clientWidth} ${getComputedStyle(document.documentElement).fontSize}`;
      if (now !== size) {
        size = now;
        above.style.height = '';
        whole.style.minHeight = '';
        above.style.height = `${above.offsetHeight - (notes?.offsetHeight ?? 0)}px`;
        // Nothing stands here yet that could move.
        if (above.scrollHeight > above.clientHeight) {
          above.style.height = `${above.scrollHeight}px`;
        }
        tallest = whole.offsetHeight;
      } else if (above.scrollHeight > above.clientHeight) {
        // The picture has no more room to give; nothing may be cut off.
        const scroller = scrollerOf(whole);
        const top = scroller.scrollTop + above.scrollHeight - above.clientHeight;
        above.style.height = `${above.scrollHeight}px`;
        // Room below to scroll that far, also in a window that was not full; the rest goes.
        const needed = whole.offsetHeight;
        whole.style.minHeight = `${needed + window.innerHeight}px`;
        scroller.scrollTo({ top, behavior: 'instant' });
        // Both heights are rounded, so one pixel is kept.
        const spare = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop - 1;
        tallest = Math.max(needed, whole.offsetHeight - spare);
      } else {
        tallest = Math.max(tallest, whole.offsetHeight);
      }
      whole.style.minHeight = `${tallest}px`;
    };
    hold();
    const watch = new ResizeObserver(hold);
    watch.observe(whole);
    watch.observe(below);
    return () => watch.disconnect();
  }, [notes]);

  return { panel, about, words, notes, setNotes };
}
