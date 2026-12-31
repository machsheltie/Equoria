/**
 * A page's own place for the welcome tour's card (Equoria-dcpyc.12). The card usually lies over
 * the page, at its foot or beside the ringed button. A page where it would cover what the
 * player must read or press gives it a place in its own flow instead:
 *
 *   <div ref={giveTourPlace} />
 *
 * While that is on the page the card stands there, with or without a ring.
 */

import { useSyncExternalStore } from 'react';

let place: HTMLElement | null = null;
const listeners = new Set<() => void>();

export function giveTourPlace(element: HTMLElement | null) {
  place = element;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useTourPlace = () => useSyncExternalStore(subscribe, () => place);
