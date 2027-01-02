/** The lines the Hall of Fame writes about a horse, the same wherever it hangs. */

import { gameClockSeconds, gameTimeZone } from '@/lib/gameTime';

const joinedFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: gameTimeZone,
});

/** "Friesian · owned by stacey", without the part that is not known. */
export function horseLine(breedName: string | null, ownerName: string | null): string {
  return [breedName, ownerName ? `owned by ${ownerName}` : null].filter(Boolean).join(' · ');
}

/** "Joined November 1, 2026", by the game's Eastern day. */
export function joinedLine(inductedAt: string): string {
  return `Joined ${joinedFormat.format(new Date(inductedAt))}`;
}

const dayFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  timeZone: gameTimeZone,
});

const timeFormat = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: gameTimeZone,
});

/**
 * When a vote ends, read from its end alone: a time-back moves the end of a weekly
 * vote, so the kind of round says nothing (design review point 2). Midnight is
 * "the end of" the day before; any other moment is named by its Eastern time.
 */
export function voteEndLine(endsAt: string): string {
  const end = new Date(endsAt);
  if (gameClockSeconds(end) === 0) {
    // Twelve hours before midnight is noon the day before, whatever the clocks did.
    const dayBefore = new Date(end.getTime() - 12 * 60 * 60 * 1000);
    return `Vote until the end of ${dayFormat.format(dayBefore)}.`;
  }
  // Some browsers set a narrow space before AM and PM.
  const time = timeFormat.format(end).replace(/\u202f/g, ' ');
  return `Vote until ${time} Eastern on ${dayFormat.format(end)}.`;
}
