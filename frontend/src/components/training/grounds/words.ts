/**
 * What the Training Grounds says about times, days and levels. An hour is held to its am or pm
 * by a no-break space (\u00a0), so a narrow line never parts them.
 */

import type { TrainingListData } from '@/lib/api/trainingGrounds';
import { gameDayIndex, gameTimeZone } from '@/lib/gameTime';

const readyFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: gameTimeZone,
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/** "15 years", "1 year"; "15 yrs", "1 yr" in the list. */
export const ageWords = (years: number, unit: 'year' | 'yr') =>
  `${years} ${unit}${years === 1 ? '' : 's'}`;

export const dayMs = 24 * 60 * 60 * 1000;

/**
 * "Ready in 7 days" on the horse just trained, counting down; on its last day, the hour. The
 * server's clock can stand a little ahead of the player's, and a week is never eight days.
 */
export function readyInWords(instant: string | null, now: Date = new Date()): string {
  const left = Date.parse(instant ?? '') - now.getTime();
  const days = Number.isNaN(left) ? 7 : Math.min(7, Math.ceil(left / dayMs));
  return instant && days < 2 ? readyWords(instant, now) : `Ready in ${days} days`;
}

/** Within the next six days a weekday alone says which day; further off it could not. */
const isThisWeek = (dayIndex: number, now: Date) => dayIndex - gameDayIndex(now) < 7;

/**
 * "Ready Tue · 3 pm ET", on the game's Eastern clock; minutes only when there are any. A day
 * further off carries its date, "Ready Tue, Mar 4 · 3 pm ET": a horse trained today is ready
 * a week from today, and its weekday alone would read as today.
 */
export function readyWords(instant: string, now: Date = new Date()): string {
  if (Number.isNaN(Date.parse(instant))) return 'Date unavailable';
  const parts = Object.fromEntries(
    readyFormatter.formatToParts(new Date(instant)).map(({ type, value }) => [type, value])
  );
  const minutes = parts.minute === '00' ? '' : `:${parts.minute}`;
  const date = isThisWeek(gameDayIndex(instant), now) ? '' : `, ${parts.month} ${parts.day}`;
  const hour = `${parts.hour}${minutes}\u00a0${parts.dayPeriod.toLowerCase()}\u00a0ET`;
  return `Ready ${parts.weekday}${date} · ${hour}`;
}

/** A run day is a calendar day, so it is read as written, never in the browser's zone. */
export function runDayWords(day: string, now: Date = new Date()): string {
  const date = new Date(`${day}T00:00:00Z`);
  const near = isThisWeek(date.getTime() / 86_400_000, now);
  const words = date.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    // Further off, a weekday alone could be taken for this week's.
    ...(near ? {} : { month: 'short', day: 'numeric' }),
  });
  return `Next · ${words}${near ? '' : ','} 3\u00a0am\u00a0ET`;
}

/** The first score of a level: the server's level table (competitionLevels.mjs). */
const levelStart = (level: number) => (level <= 10 ? (level - 1) * 50 : 500 + (level - 11) * 100);

const scoreBand = (from: number, to: number | null) =>
  to === null || to >= 20
    ? `${levelStart(from)}+`
    : `${levelStart(from)}–${levelStart(to + 1) - 1}`;

const levelNames = (min: number | null, max: number | null): string => {
  if (max === null) return min === null ? 'All levels' : `Level ${min} and up`;
  if (min === null) return `Up to Level ${max}`;
  return min === max ? `Level ${min}` : `Levels ${min}–${max}`;
};

/** "Level 3 (100–149)"; a show open to every level says only that. */
export function showLevelWords(min: number | null, max: number | null): string {
  if (min === null && max === null) return levelNames(min, max);
  return `${levelNames(min, max)} (${scoreBand(min ?? 1, max)})`;
}

export const staysWords = (min: number | null, max: number | null) =>
  `Entries stay in ${levelNames(min, max)}`;

/** One figure, or "149–150" when the next session can reach either. */
export const rangeWords = (low: number, high: number) =>
  low === high ? String(low) : `${low}–${high}`;

/** Not a horse in any of the four groups: the stable has none. */
export const isEmptyStable = (counts: TrainingListData['counts']) =>
  Object.values(counts).every((count) => count === 0);
