/**
 * Care Status Utilities — shared helpers for horse care chip display
 *
 * Used by the horse cards, the roster list and AsidePanel.tsx to determine
 * care status (Fed, Shod, Groomed, Vetted) and training cooldown state.
 *
 * Whether a horse is ready to TRAIN is not decided here (Equoria-aycdv): a
 * passed cooldown is not enough (age, health and a trainer matter too), so the
 * count comes from the server's verdict — useReadyToTrainCount.
 */

import { isBadHealth } from '../healthWords';
import { retirementAgeYears } from '../horseAgePolicy';

/** Determine care urgency from a date field and day thresholds.
 *  Returns 'bad' if the field was never set (horse needs care). */
export function careChipStatus(
  dateStr: unknown,
  warnDays: number,
  errorDays: number
): 'good' | 'warn' | 'bad' | 'none' {
  if (!dateStr) return 'bad';
  const ts =
    typeof dateStr === 'string'
      ? new Date(dateStr).getTime()
      : typeof dateStr === 'number'
        ? dateStr
        : typeof dateStr === 'object' && dateStr !== null
          ? new Date(String(dateStr)).getTime()
          : 0;
  if (!ts) return 'bad';
  const daysAgo = Math.floor((Date.now() - ts) / (1000 * 60 * 60 * 24));
  if (daysAgo >= errorDays) return 'bad';
  if (daysAgo >= warnDays) return 'warn';
  return 'good';
}

/**
 * The Vetted mark. A stored vet finding keeps a horse's vet health Bad however
 * recent the visit, so the server's word decides before the date does.
 */
export function vettedChipStatus(horse: {
  lastVettedDate?: unknown;
  vetHealth?: string | null;
}): 'good' | 'warn' | 'bad' | 'none' {
  return isBadHealth(horse.vetHealth) ? 'bad' : careChipStatus(horse.lastVettedDate, 7, 14);
}

/** What a card says in place of Can Train or Ready when health stops training. */
export const cannotTrainLabel = "Can't Train";

/**
 * True when the horse's health stops it training: `displayedHealth` is the
 * server's own word, and Bad is what the train call refuses (hasBadHealth).
 */
export function healthStopsTraining(horse: { displayedHealth?: string | null }): boolean {
  return isBadHealth(horse.displayedHealth);
}

/** The training mark: the cooldown while it runs, then whether health allows training. */
export function trainingChip(horse: {
  trainingCooldown?: unknown;
  displayedHealth?: string | null;
}): {
  label: string;
  status: 'good' | 'warn' | 'bad';
} {
  const rested = healthStopsTraining(horse)
    ? ({ label: cannotTrainLabel, status: 'bad' } as const)
    : ({ label: 'Can Train', status: 'good' } as const);
  const cooldown = horse.trainingCooldown;
  if (!cooldown) return rested;
  const ts =
    cooldown instanceof Date
      ? cooldown.getTime()
      : typeof cooldown === 'number'
        ? cooldown
        : typeof cooldown === 'string'
          ? new Date(cooldown).getTime()
          : 0;
  if (ts > Date.now()) return { label: 'Cooldown', status: 'warn' };
  return rested;
}

/**
 * The horse fields the care helpers read. Every field is optional because a
 * list or detail DTO may omit it; a horse without care data is counted as
 * needing care (Equoria-q4uem.12: callers used to cast their typed horse to
 * `Record<string, unknown>` to reach these).
 */
export interface CareStatusFields {
  ageYears?: number;
  inFoalSinceDate?: unknown;
  lastFedDate?: unknown;
  lastShod?: unknown;
  lastGroomed?: unknown;
  lastVettedDate?: unknown;
  displayedHealth?: string | null;
  trainingCooldown?: unknown;
}

/** Check if a horse needs any care (for summary counts).
 *  Horses with no care data (never fed/shod/etc.) are counted as needing care.
 *  A retired horse cannot be fed and is not listed at the vet or farrier, so she
 *  needs care only while in foal (Equoria-1sx3d.3).
 *  A horse in Bad health always needs care, whatever her care dates say (owner
 *  ruling Q-DESK-1093 A). */
export function horseNeedsCare(horse: CareStatusFields): boolean {
  if ((horse.ageYears ?? 0) >= retirementAgeYears && !horse.inFoalSinceDate) return false;
  if (isBadHealth(horse.displayedHealth)) return true;
  const statuses = [
    careChipStatus(horse.lastFedDate, 1, 3),
    careChipStatus(horse.lastShod, 7, 14),
    careChipStatus(horse.lastGroomed, 3, 7),
    careChipStatus(horse.lastVettedDate, 7, 14),
  ];
  return statuses.some((s) => s === 'warn' || s === 'bad');
}
