/**
 * A refusal can take a page's last listed horse, and the box with the pressed button goes with
 * it: the keyboard goes to the empty list's button (Equoria-7tlt5). It is left alone if the
 * player has put it somewhere.
 */

import { useEffect, useRef } from 'react';

export function useFocusWhenNoneLeft(noneLeft: boolean, failure: string | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!noneLeft || !failure || document.activeElement !== document.body) return;
    ref.current?.querySelector('button')?.focus();
  }, [noneLeft, failure]);
  return ref;
}
