/**
 * The game clock (owner ruling 2026-10-09): Equoria runs on US Eastern time,
 * following daylight saving like a wall clock. Mirrors backend/utils/gameTime.mjs;
 * use it wherever the UI decides what "today" is, whatever the player's own zone.
 */

export const gameTimeZone = 'America/New_York';

// en-CA formats a date as YYYY-MM-DD.
const dateKeyFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: gameTimeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The Eastern game date of an instant, as 'YYYY-MM-DD'. */
export function gameDateKey(date: Date | string | number): string {
  return dateKeyFormatter.format(new Date(date));
}

/**
 * Whole-day index of the instant's Eastern game date. Subtracting two indexes
 * gives the number of game days between them (DST days count as one).
 */
export function gameDayIndex(date: Date | string | number): number {
  return Date.parse(`${gameDateKey(date)}T00:00:00Z`) / 86_400_000;
}

/**
 * Day index of a date-only value (a `@db.Date` column such as lastVettedDate,
 * sent as midnight UTC of its date), comparable with gameDayIndex. It already is
 * a calendar date: read on the Eastern clock it would fall on the evening before.
 */
export function calendarDateDayIndex(value: Date | string | number): number {
  return Math.floor(new Date(value).getTime() / 86_400_000);
}

const wallFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: gameTimeZone,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hourCycle: 'h23',
});

/** An instant's Eastern wall-clock reading, written as a UTC instant (ms). */
function easternWallMs(ms: number): number {
  const parts: Record<string, number> = {};
  for (const { type, value } of wallFormatter.formatToParts(ms)) parts[type] = Number(value);
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
}

/** What the Eastern clock reads at an instant, in whole seconds after midnight. */
export function gameClockSeconds(date: Date | string | number): number {
  return (easternWallMs(new Date(date).getTime()) % 86_400_000) / 1000;
}

/**
 * The next Eastern midnight after an instant, in ms: an instant that is midnight
 * itself gives the one a day later. A day that changes the clocks is 23 or 25 hours
 * long, so a day's worth of seconds can land an hour to either side.
 */
export function nextGameMidnight(now: number): number {
  const second = Math.floor(now / 1000) * 1000;
  const guess = second + (86_400 - gameClockSeconds(second)) * 1000;
  const reads = gameClockSeconds(guess);
  if (reads === 0) return guess;
  return reads < 43_200 ? guess - reads * 1000 : guess + (86_400 - reads) * 1000;
}

/**
 * How many times the Eastern clock read a wall time 'YYYY-MM-DDTHH:mm' (as a
 * datetime-local field gives it): 0 for a time the clocks skip (2:xx a.m. the
 * night they spring forward), 2 for one they repeat (1:xx a.m. the night they
 * go back), otherwise 1; null for anything else. Mirrors the server's
 * easternWallTimeInstants (backend/modules/staff/services/timeBackService.mjs).
 */
export function easternWallTimeCount(text: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(text);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const wallMs = Date.UTC(year, month - 1, day, hour, minute);
  if (Number.isNaN(wallMs)) return null;
  // The Eastern offsets in force a day either side: at most one clock change lies between.
  const offsets = new Set(
    [-86_400_000, 86_400_000].map((d) => easternWallMs(wallMs + d) - (wallMs + d))
  );
  return [...offsets].filter((offset) => easternWallMs(wallMs - offset) === wallMs).length;
}
