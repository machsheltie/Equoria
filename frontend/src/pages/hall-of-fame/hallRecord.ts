/**
 * Splits the Hall of Fame's inductee list across its three places
 * (Equoria-r7nhc.3; Q-DESK-1035 A): the newest horse stands in the archway,
 * the next eight hang on the gilt wall, and every earlier horse goes onto the
 * engraved roll grouped by its Eastern calendar year.
 *
 * The server sends inductees newest first (`inductedAt` desc, `id` desc).
 * Nothing here re-sorts them.
 */

import type { HallOfFameInductee } from '@/lib/api/hallOfFame';
import { gameTimeZone } from '@/lib/gameTime';

/** Number of inductees displayed on the wall after the newest in the archway. */
export const hallWallLimit = 8;

export interface HallRollYear {
  /** Eastern calendar year, e.g. "2026". */
  year: string;
  horses: HallOfFameInductee[];
}

export interface HallRecord {
  newest: HallOfFameInductee | null;
  wall: HallOfFameInductee[];
  roll: HallRollYear[];
}

const yearFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  timeZone: gameTimeZone,
});

/** The Eastern calendar year of an induction timestamp, e.g. "2026". */
export function hallYear(inductedAt: string): string {
  return yearFormat.format(new Date(inductedAt));
}

/**
 * Splits server-ordered inductees without re-sorting: each horse appears once
 * across `newest`, `wall`, and `roll`.
 */
export function splitHallRecord(inductees: readonly HallOfFameInductee[]): HallRecord {
  if (inductees.length === 0) {
    return { newest: null, wall: [], roll: [] };
  }

  const newest = inductees[0];
  const wall = inductees.slice(1, 1 + hallWallLimit);
  const roll: HallRollYear[] = [];
  const byYear = new Map<string, HallRollYear>();

  for (const horse of inductees.slice(1 + hallWallLimit)) {
    const year = hallYear(horse.inductedAt);
    let group = byYear.get(year);
    if (!group) {
      group = { year, horses: [] };
      byYear.set(year, group);
      roll.push(group);
    }
    group.horses.push(horse);
  }

  return { newest, wall, roll };
}
