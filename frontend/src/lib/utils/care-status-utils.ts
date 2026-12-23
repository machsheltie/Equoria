/**
 * Care Status Utilities — shared helpers for horse care chip display
 *
 * Used by the horse cards, the roster list and AsidePanel.tsx to determine
 * care status (Fed, Shod, Groomed, Vetted). The training mark is in
 * training-marks.ts.
 *
 * Whether a horse is ready to TRAIN is not decided here (Equoria-aycdv): a
 * passed cooldown is not enough (age, health and a trainer matter too), so the
 * count comes from the server's verdict — useReadyToTrainCount.
 */

import { canBeShod, careDays, careMarks, vetDays, type CareMarkFields } from '../careMarks';
import { isBadHealth } from '../healthWords';

type ChipStatus = 'good' | 'warn' | 'bad' | 'none';

function chipStatusOf(days: number | null, warnDays: number, errorDays: number): ChipStatus {
  if (days === null || days >= errorDays) return 'bad';
  return days >= warnDays ? 'warn' : 'good';
}

/** Determine care urgency from a care moment and thresholds in Eastern days.
 *  Returns 'bad' if the field was never set (horse needs care). */
export function careChipStatus(date: unknown, warnDays: number, errorDays: number): ChipStatus {
  return chipStatusOf(careDays(date), warnDays, errorDays);
}

/** The Shod mark; none at 21 or over, whom the farrier never lists. */
export function shodChipStatus(horse: CareMarkFields): ChipStatus {
  return canBeShod(horse) ? chipStatusOf(careDays(horse.lastShod), 7, 14) : 'none';
}

/**
 * The Vetted mark, due from day 8: the vet refuses a horse through day 7. A
 * stored vet finding keeps a horse's vet health Bad however recent the visit, so
 * the server's word decides before the date does.
 */
export function vettedChipStatus(horse: CareMarkFields): ChipStatus {
  if (isBadHealth(horse.vetHealth)) return 'bad';
  return chipStatusOf(vetDays(horse.lastVettedDate), 8, 14);
}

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
