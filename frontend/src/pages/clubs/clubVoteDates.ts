/**
 * The dates of a club's President vote, in the game's Eastern time (Equoria-wy2jn), written as the
 * News writes them.
 */

import { gameDateKey } from '@/lib/gameTime';

// A game date is read on the Eastern clock, then named on UTC so the calendar date never shifts.
const named = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options });

const dayNamed = named({ weekday: 'long', day: 'numeric', month: 'long' });
const firstNamed = named({ day: 'numeric', month: 'long' });
const monthNamed = named({ month: 'long', year: 'numeric' });

/**
 * The last day a vote can be cast. A vote ends at or a few minutes after Eastern midnight, so an
 * end in the first hour of a day makes the day before the last one.
 */
export function lastVotingDay(endsAt: string): string {
  return dayNamed.format(new Date(gameDateKey(Date.parse(endsAt) - 3_600_000)));
}

/** "1 January": the next 1st, when the game opens the next vote. */
export function nextVoteDay(now: number = Date.now()): string {
  const [year, month] = gameDateKey(now).split('-').map(Number);
  return firstNamed.format(new Date(Date.UTC(year, month, 1)));
}

/** "January 2027" from 'YYYY-MM'. */
export function voteMonth(month: string): string {
  return monthNamed.format(new Date(`${month}-01`));
}
