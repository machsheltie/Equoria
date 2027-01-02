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
 * - it adds a limited number of results in one transaction;
 * - between two tries it holds nothing.
 *
 * Money is added as decimals, never as floats: the cents are exact and the order does not matter.
 */

import { setTimeout as sleep } from 'node:timers/promises';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { earningsTrackedSince } from './boardRecords.mjs';

const { sql, empty } = Prisma;

const lockWaitMs = 500;
/**
 * Six tries in a row, 10, 20, 40, 60 and 60 seconds apart. That outlasts the largest settlement
 * measured (1,000 horses, 8 s) and Postgres' own clean-up of the results table (an autovacuum of
 * 2.3 million results took 129 s). The clean-up lets go for a waiting lock only after a second, and
 * to wait that long would hold up settlements. After a longer one the next run adds the rest.
 */
const defaultTries = 6;
const defaultPauseMs = 10_000;
const longestPauseMs = 60_000;
const defaultResultsPerStep = 20_000;
const stepTimeoutMs = 60_000;
/** READ COMMITTED: what is read after a lock is what was committed when the lock was had. */
const foldTransaction = { timeout: stepTimeoutMs, isolationLevel: 'ReadCommitted' };
/** The one that takes the whole results table, to read one number: ended after this long at most. */
const tableLockTransaction = { timeout: 5_000, isolationLevel: 'ReadCommitted' };

/**
 * Something else was in the way: a lock not had in time or at once (55P03), a deadlock that Postgres
 * ended here (40P01), or no free connection or not enough time for the transaction (P2028). Nothing
 * of the transaction was written.
 */
export const gaveWayToOtherWork = error =>
  ['55P03', '40P01'].includes(error?.meta?.code) || error?.code === 'P2028';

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
  }, tableLockTransaction);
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
 * way at so many tries in a row; a step that added results starts the count, and the pauses, again.
 * Nothing is lost then: the mark is at the last step that committed, and the next fold goes on from
 * there.
 * @param {{ tries?: number, pauseMs?: number, resultsPerStep?: number,
 *   pause?: (ms: number) => Promise<unknown> }} [options] for tests; `pauseMs` is the first pause
 * @returns {Promise<{ results: number, tries: number }>} how many results were added, in how many
 *   tries in all
 */
export async function foldCareerTotals({
  tries = defaultTries,
  pauseMs = defaultPauseMs,
  resultsPerStep = defaultResultsPerStep,
  pause = sleep,
} = {}) {
  let results = 0;
  let inARow = 0;
  for (let attempt = 1; ; attempt += 1) {
    inARow += 1;
    try {
      const highest = await highestSettledId();
      let added;
      do {
        added = await foldStep(highest, resultsPerStep);
        results += added;
        if (added > 0) {
          inARow = 1;
        }
      } while (added > 0);
      return { results, tries: attempt };
    } catch (error) {
      if (!gaveWayToOtherWork(error)) {
        throw error;
      }
      if (inARow >= tries) {
        throw new Error(
          `The career totals gave way to other work ${tries} times in a row. ${results} results ` +
            'were added; the next run adds the rest, and no board is wrong meanwhile.',
          { cause: error },
        );
      }
      await pause(Math.min(pauseMs * 2 ** (inARow - 1), longestPauseMs));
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
