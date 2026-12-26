/** The lines the Hall of Fame writes about a horse, the same wherever it hangs. */

import { gameTimeZone } from '@/lib/gameTime';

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
