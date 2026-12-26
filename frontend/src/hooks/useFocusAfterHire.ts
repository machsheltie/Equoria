import { useEffect, useRef } from 'react';
import { focusInView } from '@/lib/focusInView';

/**
 * The hired person's card goes away with the button that had the keyboard's place. The name
 * now standing there takes it: a name, so a second Enter never hires someone else or leaves
 * the page. With nobody left the whole list takes it (Equoria-srgmd, Equoria-k47sw).
 *
 * Give `listRef` and `nextNameRef` elements with tabIndex -1.
 */
export function useFocusAfterHire(cardLeft: boolean) {
  const listRef = useRef<HTMLDivElement>(null);
  const nextNameRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Never take it from something the player has moved to since.
    if (!cardLeft || document.activeElement !== document.body) return;
    // The only card gone leaves the whole list, where there is nothing to scroll to.
    if (nextNameRef.current) focusInView(nextNameRef.current);
    else listRef.current?.focus({ preventScroll: true });
  }, [cardLeft]);
  return { listRef, nextNameRef };
}
