/**
 * Whose turn it is on the screen (Equoria-km1aw).
 *
 * The scene of a first Championship win never lies over "While you were away", the welcome note
 * or the guided tour, and no smaller celebration plays under it. The recap says what it decided
 * for this visit: 'undecided' until the player is known to be past the tour and signed in, 'open'
 * while it shows, 'closed' once it is dismissed or not needed. The welcome note and the tour
 * belong to players who have not finished the tour, so 'closed' rules them out as well.
 */
import { useSyncExternalStore } from 'react';

export type RecapState = 'undecided' | 'open' | 'closed';

let recap: RecapState = 'undecided';
let sceneOpen = false;
const listeners = new Set<() => void>();

const announce = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function setRecapState(next: RecapState) {
  if (next === recap) return;
  recap = next;
  announce();
}

export function setChampionshipSceneOpen(next: boolean) {
  if (next === sceneOpen) return;
  sceneOpen = next;
  announce();
}

export const useRecapState = () => useSyncExternalStore(subscribe, () => recap);
export const useChampionshipSceneOpen = () => useSyncExternalStore(subscribe, () => sceneOpen);
