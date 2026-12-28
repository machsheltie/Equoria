/**
 * The horse's picture in the Roster, for a bay and for a Ledger row: its
 * cut-out, the breed's stand-in when that fails, or none. With none, or only a
 * stand-in, the horse's initial is drawn on a crest. A picture that failed is asked
 * for again when the connection comes back.
 */
import { useEffect, useState } from 'react';
import { getHorseStallImage, getStallStandIn, type HorseBreed } from '@/lib/horseStallImage';
import type { HorseListItemDto } from '@/lib/api-client';

export function useStallPicture(
  horse: Pick<HorseListItemDto, 'imageUrl'> & { breed?: HorseBreed }
) {
  const [failed, setFailed] = useState<string[]>([]);
  const hasFailed = failed.length > 0;
  useEffect(() => {
    if (!hasFailed) return undefined;
    const tryAgain = () => setFailed([]);
    window.addEventListener('online', tryAgain);
    return () => window.removeEventListener('online', tryAgain);
  }, [hasFailed]);

  const chosen = getHorseStallImage(horse.imageUrl, horse.breed);
  const shown = chosen.src && failed.includes(chosen.src) ? getStallStandIn(horse.breed) : chosen;
  const src = shown.src && !failed.includes(shown.src) ? shown.src : null;
  return {
    src,
    isCutOut: src !== null && shown.kind === 'cutOut',
    handleError: () => setFailed((earlier) => (src ? [...earlier, src] : earlier)),
  };
}

/** The first letter or number of the name, for the crest. */
export function crestInitial(name: string): string {
  return (
    name
      .normalize('NFC')
      .match(/[\p{L}\p{N}]/u)?.[0]
      .toLocaleUpperCase() ?? ''
  );
}
