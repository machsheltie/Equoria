/**
 * Care Status Utilities — shared helpers for horse care chip display
 *
 * Used by Index.tsx, StableView.tsx, AsidePanel.tsx to determine
 * care status (Fed, Shod, Groomed, Vetted) and training cooldown state.
 *
 * Whether a horse is ready to TRAIN is not decided here (Equoria-aycdv): a
 * passed cooldown is not enough (age, health and a trainer matter too), so the
 * count comes from the server's verdict — useReadyToTrainCount.
 */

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

/** Training cooldown: returns status and appropriate label */
export function trainingCooldownChip(cooldown: unknown): {
  label: string;
  status: 'good' | 'warn';
} {
  if (!cooldown) return { label: 'Can Train', status: 'good' };
  const ts =
    cooldown instanceof Date
      ? cooldown.getTime()
      : typeof cooldown === 'number'
        ? cooldown
        : typeof cooldown === 'string'
          ? new Date(cooldown).getTime()
          : 0;
  if (ts > Date.now()) return { label: 'Cooldown', status: 'warn' };
  return { label: 'Can Train', status: 'good' };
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
  trainingCooldown?: unknown;
}

/** Check if a horse needs any care (for summary counts).
 *  Horses with no care data (never fed/shod/etc.) are counted as needing care.
 *  A retired horse cannot be fed and is not listed at the vet or farrier, so she
 *  needs care only while in foal (Equoria-1sx3d.3). */
export function horseNeedsCare(horse: CareStatusFields): boolean {
  if ((horse.ageYears ?? 0) >= retirementAgeYears && !horse.inFoalSinceDate) return false;
  const statuses = [
    careChipStatus(horse.lastFedDate, 1, 3),
    careChipStatus(horse.lastShod, 7, 14),
    careChipStatus(horse.lastGroomed, 3, 7),
    careChipStatus(horse.lastVettedDate, 7, 14),
  ];
  return statuses.some((s) => s === 'warn' || s === 'bad');
}
