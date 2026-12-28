/**
 * The one read of the show results a quarter's Prestige honors are judged on (Equoria-1zgbx.1).
 *
 * A result belongs to the quarter its show ran in, whenever it was paid. Only results that can
 * count are read: first to third, in a valid field, in a Qualifier or higher. A show still paying
 * its placings is left out until the last one is paid, as on the horse's page (Equoria-54vp8), so
 * no honor gives a result away early. A row that never recorded when its show ran is in no quarter.
 *
 * Raw SQL that names every column: the shared client hides the run facts and the breeder, and
 * Prisma reads "clubs not recorded" and "in no club" alike. The rows are for judging only and are
 * never sent to a player.
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { credentialLevelOf } from '../../../constants/prestigeRanks.mjs';
import { gameQuarterBounds } from '../../../utils/gameTime.mjs';
import { horsePrestigeRules } from './horsePrestige.mjs';

const countingClasses = Object.keys(horsePrestigeRules.eventClassWeights).filter(
  eventClass => credentialLevelOf(eventClass) !== null,
);

/** The columns hold UTC without a time zone. */
const utc = date => Prisma.sql`(${date.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;

/**
 * @typedef {{ showId: number, horseId: number, eventClass: string, placement: number,
 *   prestigeValid: boolean, runOwnerId: string|null, runOwnerClubIds: number[]|null, ranAt: Date,
 *   createdAt: Date, breederId: string|null }} QuarterPrestigeResult
 *   `runOwnerClubIds`: longest membership first; null when not recorded.
 */

/** @returns {Promise<QuarterPrestigeResult[]>} */
const countingResults = when => prisma.$queryRaw`
  SELECT e."showId", e."horseId", e."eventClass", e."placement", e."prestigeValid",
         e."runOwnerId", e."runOwnerClubIds", e."ranAt", e."createdAt", h."breederId"
  FROM "horse_prestige_events" e
  JOIN "horses" h ON h."id" = e."horseId"
  JOIN "shows" s ON s."id" = e."showId"
  WHERE ${when}
    AND e."prestigeValid"
    AND e."placement" BETWEEN 1 AND 3
    AND e."eventClass" = ANY(${countingClasses}::text[])
    AND s."stagedOrdering" IS NULL
  ORDER BY e."showId", e."horseId"`;

/**
 * Every result that can count toward a quarter's honors, by show and then horse.
 *
 * @param {string} quarter - as gameQuarterKey gives it
 */
export function quarterPrestigeResults(quarter) {
  const { start, end } = gameQuarterBounds(quarter);
  return countingResults(Prisma.sql`e."ranAt" >= ${utc(start)} AND e."ranAt" < ${utc(end)}`);
}

/**
 * Results of shows that ran before `ranBefore` and were written only since `writtenSince`: too
 * late for a quarter that is no longer judged.
 *
 * @param {{ ranBefore: Date, writtenSince: Date }} times
 */
export function latePrestigeResults({ ranBefore, writtenSince }) {
  return countingResults(
    Prisma.sql`e."ranAt" < ${utc(ranBefore)} AND e."createdAt" >= ${utc(writtenSince)}`,
  );
}
