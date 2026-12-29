/**
 * The horse the player picked in the ridden entry window, and what keeps it on screen where
 * it cannot enter (Equoria-xtbj5): a link, at every show but those it has entered since; or
 * the window it was picked in, while that is open. Held by neither, it stays only where it
 * can enter.
 */
export type HorsePick =
  | { horseId: number; heldBy: 'link'; enteredShowIds: number[] }
  | { horseId: number; heldBy: 'window' | null };

export function isHeld(pick: HorsePick | null, showId: number | undefined): boolean {
  if (pick?.heldBy === 'link') return showId === undefined || !pick.enteredShowIds.includes(showId);
  return pick?.heldBy === 'window';
}

/** The horse just sent to a show stays on screen, with its new reason, if it is refused. */
export function pickSent(pick: HorsePick | null, horseId: number): HorsePick {
  return pick?.heldBy === 'link' && pick.horseId === horseId ? pick : { horseId, heldBy: 'window' };
}

/** The window has closed, after an entry at `enteredShowId` if there was one. */
export function pickAfterClose(pick: HorsePick | null, enteredShowId?: number): HorsePick | null {
  if (pick?.heldBy !== 'link') return pick && { ...pick, heldBy: null };
  if (enteredShowId === undefined) return pick;
  return { ...pick, enteredShowIds: [...pick.enteredShowIds, enteredShowId] };
}
