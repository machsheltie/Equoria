/**
 * The feeds of a mare in foal, counted again when a time-back or its undo moves her pregnancy
 * (Equoria-n7kna).
 *
 * Her counts are written in the same update as the move. From the second time on that one
 * transaction updates a horse, PostgreSQL checks all its foreign keys again and so takes its
 * owner's and its breeder's accounts, after the horses: a deadlock with a steward's rename, which
 * holds the owner's account and waits for the horse.
 *
 * Which feeds count for a foal is the horses module's rule (pregnancyFeedDays.mjs). The horses
 * module imports the staff barrel, so staff cannot import horses without a module cycle. The app
 * layer hands the staff module the rule once at start-up: backend/app/routers.mjs calls
 * registerPregnancyFeedCounts (as it does for retiredStaffPort.mjs).
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';

let feedCountsAfter = null;

/**
 * @param {(tx: object, moves: Array<{ id: number, to: Date, from?: Date, start?: Date,
 *   end?: Date }>) => Promise<Array<{ id: number, counts: object }>>} pregnancyFeedCountsAfter
 */
export function registerPregnancyFeedCounts(pregnancyFeedCountsAfter) {
  feedCountsAfter = pregnancyFeedCountsAfter;
}

/** The counts as one more assignment of the update of horses (alias u) that moves the mares. */
async function countsAssignment(tx, moves) {
  if (moves.length === 0) {
    return Prisma.empty;
  }
  if (!feedCountsAfter) {
    throw new Error('Counting the feeds of a mare in foal was not registered at start-up');
  }
  const counted = await feedCountsAfter(tx, moves);
  const byId = Object.fromEntries(counted.map(({ id, counts }) => [id, counts]));
  return Prisma.sql`, "pregnancyFeedingsByTier" = COALESCE(
    ${JSON.stringify(byId)}::jsonb -> u."id"::text, u."pregnancyFeedingsByTier")`;
}

/**
 * Apply: for the update that moves the pregnancies `select` names (rid, old, nv). The caller's
 * `tx` holds those horses.
 */
export async function feedCountsOfMoveTx(tx, timeBackId, select) {
  const moves = await tx.$queryRaw`
    SELECT m.rid AS "id", m.old AS "from", m.nv AS "to", b."windowStart" AS "start", b."windowEnd" AS "end"
    FROM (${select}) m JOIN "time_backs" b ON b."id" = ${timeBackId}`;
  return countsAssignment(tx, moves);
}

/**
 * Undo: for the update that puts back the pregnancies this time-back moved, where they still
 * stand where it put them. The caller's `tx` holds those horses.
 */
export async function feedCountsOfUndoTx(tx, timeBackId) {
  const moves = await tx.$queryRaw`
    SELECT h."id", (c."oldValue" #>> '{}')::timestamp(3) AS "to"
    FROM "time_back_changes" c JOIN "horses" h ON h."id"::text = c."rowId"
    WHERE c."timeBackId" = ${timeBackId} AND c."tableName" = 'horses'
      AND c."field" = 'inFoalSinceDate'
      AND h."inFoalSinceDate" = (c."newValue" #>> '{}')::timestamp(3)`;
  return countsAssignment(tx, moves);
}
