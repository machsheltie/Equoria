/**
 * The career totals of some players and horses as a test reads them (Equoria-yaagy.7): counted
 * from every result, and as the tables hold them, with or without the results after the mark.
 * Amounts are text with two decimals, so a cent more or less is seen.
 */
import prisma, { Prisma } from '../../../packages/database/prismaClient.mjs';

const { sql, empty } = Prisma;
const trackedSince = '2026-10-23 09:11:30';

/** Plain counts of the results that match `where`. */
const playersCounted = where => sql`
  SELECT r."entrantUserId" AS "id", COUNT(*) FILTER (WHERE r."placement" = 1) AS "wins", COUNT(*) AS "shows"
  FROM "competition_results" r
  WHERE r."placement" IS NOT NULL AND r."entrantUserId" IS NOT NULL${where} GROUP BY 1`;
const horsesCounted = where => sql`
  SELECT r."horseId" AS "id", COUNT(*) FILTER (WHERE r."placement" = 1) AS "wins", COUNT(*) AS "shows"
  FROM "competition_results" r WHERE r."placement" IS NOT NULL${where} GROUP BY 1`;
const prizesCounted = where => sql`
  SELECT r."horseId", r."entrantUserId", SUM(r."prizeWon") AS "amount",
         SUM(CASE WHEN r."createdAt" >= ${trackedSince}::timestamp THEN r."prizeWon" ELSE 0 END) AS "sinceTracked"
  FROM "competition_results" r WHERE r."prizeWon" > 0 AND r."entrantUserId" IS NOT NULL${where} GROUP BY 1, 2`;

const afterMark = sql` AND r."id" > (SELECT "lastResultId" FROM "careerTotalsMark")`;
const none = sql` AND FALSE`;
const storedPlayers = sql`SELECT "playerId" AS "id", "wins", "shows" FROM "playerCareerTotals"`;
const storedHorses = sql`SELECT "horseId" AS "id", "wins", "shows" FROM "horseCareerTotals"`;
const storedPrizes = sql`SELECT "horseId", "entrantUserId", "amount", "sinceTracked" FROM "horseEntrantPrizes"`;

async function read(players, horses, prizes, { playerIds, horseIds }) {
  return {
    players: await prisma.$queryRaw`
      SELECT "id", SUM("wins")::int AS "wins", SUM("shows")::int AS "shows" FROM (${players}) AS "all"
      WHERE "id" = ANY(${playerIds}::text[]) GROUP BY "id" ORDER BY "id"`,
    horses: await prisma.$queryRaw`
      SELECT "id", SUM("wins")::int AS "wins", SUM("shows")::int AS "shows" FROM (${horses}) AS "all"
      WHERE "id" = ANY(${horseIds}::int[]) GROUP BY "id" ORDER BY "id"`,
    prizes: await prisma.$queryRaw`
      SELECT "horseId", "entrantUserId", SUM("amount")::numeric(14,2)::text AS "amount",
             SUM("sinceTracked")::numeric(14,2)::text AS "sinceTracked"
      FROM (${prizes}) AS "all" WHERE "horseId" = ANY(${horseIds}::int[])
      GROUP BY "horseId", "entrantUserId" ORDER BY "horseId", "entrantUserId"`,
  };
}

/** Every result counted, without the tables. */
export const countedInFull = subjects =>
  read(playersCounted(empty), horsesCounted(empty), prizesCounted(empty), subjects);

const withStored = (where, subjects) =>
  read(
    sql`${storedPlayers} UNION ALL ${playersCounted(where)}`,
    sql`${storedHorses} UNION ALL ${horsesCounted(where)}`,
    sql`${storedPrizes} UNION ALL ${prizesCounted(where)}`,
    subjects,
  );
/** What a board will read: the tables and the results after the mark. */
export const storedAndNewer = subjects => withStored(afterMark, subjects);
/** The tables alone. */
export const stored = subjects => withStored(none, subjects);

export async function lastResultCounted() {
  const [{ lastResultId }] = await prisma.$queryRaw`SELECT "lastResultId" FROM "careerTotalsMark"`;
  return lastResultId;
}
