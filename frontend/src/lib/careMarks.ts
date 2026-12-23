/**
 * The four care marks of a horse: fed, groomed, shod and vetted, each with its
 * days, whether it is due, its five dots and the reason in words. The one place
 * these are worked out (Equoria-7ho8q.6.1); horseNeedsCare answers from them.
 *
 * Days are Eastern calendar days, as the server counts them: a feeding a day,
 * shoes again from the 7th day, and the vet from the 8th, because vet health is
 * Excellent through day 7 and the vet refuses an Excellent horse
 * (backend/utils/horseHealth.mjs, farrierController.mjs, vetController.mjs).
 */
import { calendarDateDayIndex, gameDayIndex } from './gameTime';
import { isBadHealth } from './healthWords';
import { retirementAgeYears } from './horseAgePolicy';

export type CareKind = 'fed' | 'groomed' | 'shod' | 'vetted';

/** Every field is optional: a list or detail read may omit it. */
export interface CareMarkFields {
  ageYears?: number;
  inFoalSinceDate?: unknown;
  lastFedDate?: unknown;
  lastGroomed?: unknown;
  lastShod?: unknown;
  /** A calendar date, not a moment. */
  lastVettedDate?: unknown;
  vetHealth?: string | null;
}

export interface CareMark {
  kind: CareKind;
  /** Eastern days since the last care; null when it was never given. */
  days: number | null;
  isDue: boolean;
  /** 5 when just cared for, falling to 0 when due. */
  dots: number;
  /** Why the care is due, e.g. "last fed 2 days ago"; null when it is not. */
  reason: string | null;
}

/** The day each care falls due, counting from the day it was last given. */
export const dueDay: Record<CareKind, number> = { fed: 1, groomed: 3, shod: 7, vetted: 8 };
const dotCount = 5;

function daysSince(date: unknown, now: number, dayOf: (_time: number) => number): number | null {
  if (!date) return null;
  const time = new Date(date as string | number | Date).getTime();
  return Number.isNaN(time) ? null : Math.max(0, gameDayIndex(now) - dayOf(time));
}

/** Eastern days since a feeding, grooming or shoeing; null when there is none to read. */
export const careDays = (moment: unknown, now: number = Date.now()) =>
  daysSince(moment, now, gameDayIndex);

/** Eastern days since a vet visit, which is stored as a calendar date. */
export const vetDays = (date: unknown, now: number = Date.now()) =>
  daysSince(date, now, calendarDateDayIndex);

function reasonWords(kind: CareKind, days: number | null): string {
  if (kind === 'fed') {
    if (days === null) return 'not fed yet';
    return days === 1 ? 'last fed yesterday' : `last fed ${days} days ago`;
  }
  const due = { groomed: 'grooming due', shod: 'farrier due', vetted: 'vet visit due' }[kind];
  // A vet finding is due before the days are up; its days would explain nothing.
  return days === null || days < dueDay[kind] ? due : `${due} · ${days} days`;
}

function careMark(kind: CareKind, days: number | null, hasFinding = false): CareMark {
  const due = dueDay[kind];
  const isDue = hasFinding || days === null || days >= due;
  return {
    kind,
    days,
    isDue,
    dots: isDue ? 0 : Math.ceil((dotCount * (due - (days ?? 0))) / due),
    reason: isDue ? reasonWords(kind, days) : null,
  };
}

const isRetired = (horse: CareMarkFields) => (horse.ageYears ?? 0) >= retirementAgeYears;

/** The farrier never lists a horse of 21 or over, in foal or not. */
export const canBeShod = (horse: CareMarkFields) => !isRetired(horse);

/**
 * The marks of the care this horse can be given. A retired horse has none: she
 * cannot be fed and is not listed at the vet, unless she is in foal.
 */
export function careMarks(horse: CareMarkFields, now: number = Date.now()): CareMark[] {
  if (isRetired(horse) && !horse.inFoalSinceDate) return [];
  return [
    careMark('fed', careDays(horse.lastFedDate, now)),
    careMark('groomed', careDays(horse.lastGroomed, now)),
    ...(canBeShod(horse) ? [careMark('shod', careDays(horse.lastShod, now))] : []),
    careMark('vetted', vetDays(horse.lastVettedDate, now), isBadHealth(horse.vetHealth)),
  ];
}
