/**
 * Keeps the buttons of the ring where they are (Equoria-aqxv4.6). One press on Buy pays, so
 * it must not come under a finger because the panel says something else now.
 *
 * - What stands above the buttons keeps the height it was first drawn with. A longer color or
 *   a new trait takes its room from the picture, which is `ring-panel__about`'s to give.
 * - The panel never gets shorter, or a window scrolled to its end would slide down.
 *
 * Another width or text size starts afresh.
 */
import { useLayoutEffect, useRef } from 'react';

export function useStillRing() {
  const panel = useRef<HTMLElement>(null);
  const about = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);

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
        tallest = 0;
        above.style.height = '';
        whole.style.minHeight = '';
        above.style.height = `${above.offsetHeight}px`;
      } else if (above.scrollHeight > above.clientHeight) {
        // The picture has no more room to give; nothing may be cut off.
        above.style.height = `${above.scrollHeight}px`;
      }
      tallest = Math.max(tallest, whole.offsetHeight);
      whole.style.minHeight = `${tallest}px`;
    };
    hold();
    const watch = new ResizeObserver(hold);
    watch.observe(whole);
    watch.observe(below);
    return () => watch.disconnect();
  }, []);

  return { panel, about, words };
}
