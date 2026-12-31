/**
 * Outage time-back: how many of the lost days one horse gets back (Equoria-vzc92,
 * docs/features/admin-time-back.md). Owner ruling Q-DESK-1198 (2026-12-28): only horses
 * already in the game get them, and only for the days they were here.
 *
 * A horse came into the game at `horses.createdAt`, a UTC instant; its day is read on the
 * Eastern game calendar.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { gameTimeZone } from '../../../utils/gameTime.mjs';

/**
 * The days (SQL int) horse alias t gets back: the whole pause when it was in the game by the
 * time the outage began, or has no arrival time; when it came later, the days from its arrival
 * to the outage's end, never more than the pause, so none when it came after the end.
 */
export function daysHere(w) {
  const arrivalDate = Prisma.sql`((t."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${gameTimeZone}::text)::date`;
  return Prisma.sql`(CASE
    WHEN t."createdAt" IS NULL OR t."createdAt" <= ${w.s} THEN ${w.days}::int
    ELSE GREATEST(0, LEAST(${w.days}::int, ${w.endDate}::date - ${arrivalDate}))
  END)`;
}
