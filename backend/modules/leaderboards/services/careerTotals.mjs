/**
 * Career totals of players and horses, kept in tables (Equoria-yaagy.7).
 *
 * The show results stay the truth. Twice a day the fold adds the results since the mark
 * ("careerTotalsMark", the last result id counted) to three tables and moves the mark in the same
 * transaction. A board reads the tables plus the results after the mark, so its answer is right
 * whenever the fold last ran, and a settlement writes nothing here.
 *
 * - playerCareerTotals: wins and shows of each player, as the entrant. A withdrawn horse has a
 *   result with no placement, which is no show entered.
 * - horseCareerTotals: wins and shows of each horse.
 * - horseEntrantPrizes: what each player won with each horse, and the part since the horse's own
 *   stored earnings take in prizes.
 * A result that names no entrant counts for the horse's owner of the day, so the boards read those
 * live; here it is only in the horse's totals.
 *
 * LATE IDS. A result gets its id before its settlement commits, so a lower id can appear after a
 * higher one. A writer holds its lock on the results from before it takes an id until it ends. So
 * the fold first takes the whole table for a moment: once it has it, every id given out so far is
 * there to be read or never will be. It reads the highest and lets go at once.
 *
 * IT NEVER HOLDS UP A SETTLEMENT FOR LONG, and never makes one fail:
 * - it waits at most lockWaitMs for a lock, less than the second after which Postgres looks for a
 *   deadlock, and then gives way and tries again later;
 * - it waits only while it holds nothing (the results table and the mark are each the first lock of
 *   their transaction). New rows need their horse and player to stay, and Postgres would wait for
 *   those, so the fold takes them first and gives way at once if one is taken;
 * - it adds a limited number of results in one transaction.
 *
 * Money is added as decimals, never as floats: the cents are exact and the order does not matter.
 */

import { setTimeout as sleep } from 'node:timers/promises';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { earningsTrackedSince } from './boardRecords.mjs';

const { sql, empty } = Prisma;

const lockWaitMs = 500;
/** Six tries, three seconds apart, outlast the largest settlement measured (1,000 horses, 8 s). */
const defaultTries = 6;
const defaultPauseMs = 3_000;
const defaultResultsPerStep = 20_000;
const stepTimeoutMs = 60_000;
/** READ COMMITTED: what is read after a lock is what was committed when the lock was had. */
const foldTransaction = { timeout: stepTimeoutMs, isolationLevel: 'ReadCommitted' };

/**
 * Another transaction was in the way: a lock not had in time or at once (55P03), or a deadlock that
 * Postgres ended here (40P01). Nothing of the transaction was written.
 */
const gaveWay = error => ['55P03', '40P01'].includes(error?.meta?.code);

/** Locks are waited for lockWaitMs at most, in this transaction only. */
const limitLockWaitTx = tx =>
  tx.$queryRaw`SELECT set_config('lock_timeout', ${`${lockWaitMs}ms`}, true)`;

/** The highest result id, when no lower one can still appear. */
async function highestSettledId() {
  return prisma.$transaction(async tx => {
    await limitLockWaitTx(tx);
    await tx.$executeRaw`LOCK TABLE "competition_results" IN SHARE ROW EXCLUSIVE MODE`;
    const [{ highest }] = await tx.$queryRaw`
      SELECT COALESCE(MAX("id"), 0)::int AS "highest" FROM "competition_results"`;
    return highest;
  }, foldTransaction);
}

/**
 * Takes the mark, so that no fold and no recount runs beside this transaction, and returns the last
 * result id counted. Call it before the transaction takes any other lock.
 */
export async function lockCareerTotalsMarkTx(tx) {
  const [mark] = await tx.$queryRaw`
    SELECT "lastResultId" FROM "careerTotalsMark" WHERE "id" = 1 FOR UPDATE`;
  if (!mark) {
    throw new Error(
      'careerTotalsMark has no row: the migration that makes it was not applied whole',
    );
  }
  return mark.lastResultId;
}

const moveMarkTx = (tx, lastResultId) => tx.$executeRaw`
  UPDATE "careerTotalsMark" SET "lastResultId" = ${lastResultId}::int WHERE "id" = 1`;

/**
 * Adds the results above `after` up to `upTo` to the three tables, one statement each. With `only`,
 * no more than the totals of those players and horses, and the prizes either has a part in.
 */
async function addResultsTx(tx, { after, upTo, only }) {
  const range = sql`r."id" > ${after}::int AND r."id" <= ${upTo}::int`;
  const entrant = only ? sql` AND r."entrantUserId" = ANY(${only.playerIds}::text[])` : empty;
  const horse = only ? sql` AND r."horseId" = ANY(${only.horseIds}::int[])` : empty;
  const either = only
    ? sql` AND (r."horseId" = ANY(${only.horseIds}::int[])
        OR r."entrantUserId" = ANY(${only.playerIds}::text[]))`
    : empty;

  // The rows the new totals point at, all at once and without waiting.
  await tx.$queryRaw`
    SELECT COUNT(*)::int AS "players" FROM (
      SELECT u."id" FROM "User" u
      WHERE u."id" IN (
        SELECT r."entrantUserId" FROM "competition_results" r WHERE ${range}${either})
      FOR KEY SHARE NOWAIT) AS "kept"`;
  await tx.$queryRaw`
    SELECT COUNT(*)::int AS "horses" FROM (
      SELECT h."id" FROM "horses" h
      WHERE h."id" IN (SELECT r."horseId" FROM "competition_results" r WHERE ${range}${either})
      FOR KEY SHARE NOWAIT) AS "kept"`;

  await tx.$executeRaw`
    INSERT INTO "playerCareerTotals" AS t ("playerId", "wins", "shows")
    SELECT r."entrantUserId", COUNT(*) FILTER (WHERE r."placement" = 1), COUNT(*)
    FROM "competition_results" r
    WHERE ${range} AND r."placement" IS NOT NULL AND r."entrantUserId" IS NOT NULL${entrant}
    GROUP BY r."entrantUserId"
    ON CONFLICT ("playerId")
    DO UPDATE SET "wins" = t."wins" + EXCLUDED."wins", "shows" = t."shows" + EXCLUDED."shows"`;
  await tx.$executeRaw`
    INSERT INTO "horseCareerTotals" AS t ("horseId", "wins", "shows")
    SELECT r."horseId", COUNT(*) FILTER (WHERE r."placement" = 1), COUNT(*)
    FROM "competition_results" r
    WHERE ${range} AND r."placement" IS NOT NULL${horse}
    GROUP BY r."horseId"
    ON CONFLICT ("horseId")
    DO UPDATE SET "wins" = t."wins" + EXCLUDED."wins", "shows" = t."shows" + EXCLUDED."shows"`;
  await tx.$executeRaw`
    INSERT INTO "horseEntrantPrizes" AS t ("horseId", "entrantUserId", "amount", "sinceTracked")
    SELECT r."horseId", r."entrantUserId", SUM(r."prizeWon"),
           COALESCE(SUM(r."prizeWon") FILTER (
             WHERE r."createdAt" >= ${earningsTrackedSince}::timestamp), 0)
    FROM "competition_results" r
    WHERE ${range} AND r."prizeWon" > 0 AND r."entrantUserId" IS NOT NULL${either}
    GROUP BY r."horseId", r."entrantUserId"
    ON CONFLICT ("horseId", "entrantUserId")
    DO UPDATE SET "amount" = t."amount" + EXCLUDED."amount",
                  "sinceTracked" = t."sinceTracked" + EXCLUDED."sinceTracked"`;
}

/** Adds the next results up to `highest` and moves the mark to the last of them. Returns how many. */
async function foldStep(highest, resultsPerStep) {
  return prisma.$transaction(async tx => {
    await limitLockWaitTx(tx);
    const after = await lockCareerTotalsMarkTx(tx);
    const [{ upTo, results }] = await tx.$queryRaw`
      SELECT MAX("id")::int AS "upTo", COUNT(*)::int AS "results" FROM (
        SELECT "id" FROM "competition_results" WHERE "id" > ${after}::int AND "id" <= ${highest}::int
        ORDER BY "id" LIMIT ${resultsPerStep}::int) AS "next"`;
    if (results > 0) {
      await addResultsTx(tx, { after, upTo });
      await moveMarkTx(tx, upTo);
    }
    return results;
  }, foldTransaction);
}

/**
 * Adds every settled result since the mark to the career totals. Rejects when something was in the
 * way at every try. Nothing is lost then: the mark is at the last step that committed, and the next
 * fold goes on from there.
 * @param {{ tries?: number, pauseMs?: number, resultsPerStep?: number }} [options] for tests
 * @returns {Promise<{ results: number, tries: number }>} how many results were added
 */
export async function foldCareerTotals({
  tries = defaultTries,
  pauseMs = defaultPauseMs,
  resultsPerStep = defaultResultsPerStep,
} = {}) {
  let results = 0;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const highest = await highestSettledId();
      let added;
      do {
        added = await foldStep(highest, resultsPerStep);
        results += added;
      } while (added > 0);
      return { results, tries: attempt };
    } catch (error) {
      if (!gaveWay(error)) {
        throw error;
      }
      if (attempt >= tries) {
        throw new Error(
          `The career totals gave way to other work ${tries} times. ${results} results were added; ` +
            'the next run adds the rest, and no board is wrong meanwhile.',
          { cause: error },
        );
      }
      await sleep(pauseMs);
    }
  }
}

/**
 * Counts the totals of these players and horses again, for a script that deletes results or horses.
 * The transaction must have begun with lockCareerTotalsMarkTx.
 * @param {{ playerIds?: string[], horseIds?: number[] }} subjects
 */
export async function recountCareerTotalsTx(tx, { playerIds = [], horseIds = [] }) {
  const upTo = await lockCareerTotalsMarkTx(tx);
  await tx.$executeRaw`
    DELETE FROM "playerCareerTotals" WHERE "playerId" = ANY(${playerIds}::text[])`;
  await tx.$executeRaw`
    DELETE FROM "horseCareerTotals" WHERE "horseId" = ANY(${horseIds}::int[])`;
  await tx.$executeRaw`
    DELETE FROM "horseEntrantPrizes"
    WHERE "horseId" = ANY(${horseIds}::int[]) OR "entrantUserId" = ANY(${playerIds}::text[])`;
  await addResultsTx(tx, { after: 0, upTo, only: { playerIds, horseIds } });
}

/**
 * Empties the career totals, sets the mark back to 0 and folds again. Every board stays right
 * meanwhile, only slower, because it reads the results after the mark.
 * @param {object} [options] as foldCareerTotals takes them
 */
export async function rebuildCareerTotals(options) {
  await prisma.$transaction(async tx => {
    await lockCareerTotalsMarkTx(tx);
    await tx.$executeRaw`DELETE FROM "playerCareerTotals"`;
    await tx.$executeRaw`DELETE FROM "horseCareerTotals"`;
    await tx.$executeRaw`DELETE FROM "horseEntrantPrizes"`;
    await moveMarkTx(tx, 0);
  }, foldTransaction);
  return foldCareerTotals(options);
}
