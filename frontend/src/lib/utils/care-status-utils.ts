/**
 * Does a horse need any care? The marks themselves are in lib/careMarks.ts, and
 * the training mark in training-marks.ts.
 */

import { careMarks, type CareMarkFields } from '../careMarks';
import { isBadHealth } from '../healthWords';

/**
 * The horse fields the care helpers read. Every field is optional because a
 * list or detail DTO may omit it; a horse without care data is counted as
 * needing care (Equoria-q4uem.12: callers used to cast their typed horse to
 * `Record<string, unknown>` to reach these).
 */
export interface CareStatusFields extends CareMarkFields {
  displayedHealth?: string | null;
  trainingCooldown?: unknown;
}

/** Check if a horse needs any care (for summary counts): any care mark is due
 *  (lib/careMarks.ts). A horse with no care data (never fed, shod and so on)
 *  needs care. A retired horse has no marks, so she needs care only while in
 *  foal (Equoria-1sx3d.3).
 *  A horse in Bad health always needs care, whatever her care dates say (owner
 *  ruling Q-DESK-1093 A).
 *  Never hand it to a filter as it is: the row's place would be taken for `now`. */
export function horseNeedsCare(horse: CareStatusFields, now: number = Date.now()): boolean {
  const marks = careMarks(horse, now);
  return marks.length > 0 && (isBadHealth(horse.displayedHealth) || marks.some((m) => m.isDue));
}
