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

/**
 * The days (SQL int) that standing time-backs for LATER outages have already added to the birth
 * date of horse alias t. Taken off, they leave the birth date as it was at this outage, the one
 * the rule compares with its dates: an owner may give back the newer of two outages first.
 *
 * Only the unbroken chain of changes that ends at today's birth date counts: read newest first,
 * each wrote what the next one found. A date set since (the Owner's set-age tool) breaks it,
 * and what was given back before that is no longer in the date. An undone time-back that could
 * not put the date back, a later one having moved it, left its days on it and joins the two sides.
 */
export function daysFromLaterOutages(w) {
  // This horse's recorded birth-date changes, and what one of them found and wrote.
  const changes = Prisma.sql`"time_back_changes" c JOIN "time_backs" b ON b."id" = c."timeBackId"
    WHERE c."tableName" = 'horses' AND c."field" = 'dateOfBirth' AND c."rowId" = t."id"::text`;
  const found = Prisma.sql`(c."oldValue" #>> '{}')::date`;
  const wrote = Prisma.sql`(c."newValue" #>> '{}')::date`;
  return Prisma.sql`COALESCE((
    SELECT sum(chain."days") FILTER (WHERE chain."later")
    FROM (
      SELECT link."days", link."later",
        bool_and(link."wrote" = link."nextFound" OR EXISTS (
          SELECT 1 FROM ${changes} AND b."reversedAt" IS NOT NULL AND c."id" > link."id"
            AND ${found} = link."wrote" AND ${wrote} = link."nextFound"
        )) OVER (ORDER BY link."id" DESC) AS "unbroken"
      FROM (
        SELECT c."id", ${wrote} AS "wrote", ${wrote} - ${found} AS "days",
          b."windowStart" >= ${w.e} AS "later",
          lag(${found}, 1, t."dateOfBirth") OVER (ORDER BY c."id" DESC) AS "nextFound"
        FROM ${changes} AND b."reversedAt" IS NULL
      ) link
    ) chain
    WHERE chain."unbroken"
  ), 0)::int`;
}

/** What the birth-date rule (timeBackRules.mjs) moves by, and moves its outage's dates on by. */
export const birthDateDays = Object.freeze({ days: daysHere, laterDays: daysFromLaterOutages });
