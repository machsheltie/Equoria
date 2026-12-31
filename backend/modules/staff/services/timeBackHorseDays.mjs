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
 * The mark the Owner's set-age tool leaves on every standing time-back that had moved this
 * horse's birth date (recordOwnerAgeChangeTx, timeBackBirthDates.mjs). Not a column of horses:
 * the days that time-back gave are no longer in the date, and undoing it leaves the date alone.
 */
export const ownerAgeChangeField = 'birthDateByOwner';

/**
 * The days (SQL int) that standing time-backs for LATER outages have already added to the birth
 * date of horse alias t. Taken off, they leave the birth date as it was at this outage, the one
 * the rule compares with its dates: an owner may give back the newer of two outages first.
 * A time-back marked by a set age since (ownerAgeChangeField) has no days left in the date.
 */
export function daysFromLaterOutages(w) {
  return Prisma.sql`COALESCE((
    SELECT sum((c."newValue" #>> '{}')::date - (c."oldValue" #>> '{}')::date)
    FROM "time_back_changes" c JOIN "time_backs" b ON b."id" = c."timeBackId"
    WHERE c."tableName" = 'horses' AND c."field" = 'dateOfBirth' AND c."rowId" = t."id"::text
      AND b."reversedAt" IS NULL AND b."windowStart" >= ${w.e}
      AND NOT EXISTS (
        SELECT 1 FROM "time_back_changes" m
        WHERE m."timeBackId" = c."timeBackId" AND m."tableName" = c."tableName"
          AND m."rowId" = c."rowId" AND m."field" = ${ownerAgeChangeField})
  ), 0)::int`;
}

/** What the birth-date rule (timeBackRules.mjs) moves by, and moves its outage's dates on by. */
export const birthDateDays = Object.freeze({ days: daysHere, laterDays: daysFromLaterOutages });
