/**
 * useHorseStallPicture: which picture stands in a horse's stall, and what to
 * tell the player about it (Equoria-mz0at.12).
 *
 *   ownPortrait   the horse in its own coat
 *   breedPicture  its breed is painted, but not in its coat (Q-DESK-1051 A)
 *   none          its breed is not painted yet: an empty stall (Q-DESK-984 C)
 *   failed        there is a picture, but it would not load: an empty stall
 *
 * A picture that fails is never shown broken. Failures are remembered by path,
 * so moving to another horse on the same page starts clean.
 */

import { useState } from 'react';
import { getBreedCutOut, getHorseStallImage, isOwnPortrait } from '@/lib/horseStallImage';

export type HorseStallPictureState = 'ownPortrait' | 'breedPicture' | 'none' | 'failed';

export interface HorseStallPicture {
  /** null: nothing to show, the stall is empty. */
  src: string | null;
  state: HorseStallPictureState;
  /** One line for the player, or null when the picture needs no explaining. */
  note: string | null;
  onError: () => void;
}

const notes: Record<HorseStallPictureState, string | null> = {
  ownPortrait: null,
  breedPicture: "This picture stands in until this horse's own portrait is painted.",
  none: "This horse's portrait is still being painted.",
  failed: "This horse's picture did not load.",
};

export function useHorseStallPicture(
  imageUrl: string | null | undefined,
  breedName: string | null | undefined
): HorseStallPicture {
  const [failedPaths, setFailedPaths] = useState<readonly string[]>([]);

  const image = getHorseStallImage(imageUrl, breedName);
  const own = isOwnPortrait(image) ? image.src : null;
  const chosen = own ?? getBreedCutOut(breedName);

  let state: HorseStallPictureState;
  if (chosen === null) state = 'none';
  else if (failedPaths.includes(chosen)) state = 'failed';
  else state = own ? 'ownPortrait' : 'breedPicture';

  return {
    src: state === 'failed' ? null : chosen,
    state,
    note: notes[state],
    onError: () => {
      if (chosen !== null) setFailedPaths((earlier) => [...earlier, chosen]);
    },
  };
}
