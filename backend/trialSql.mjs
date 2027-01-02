// THROWAWAY (Equoria-yaagy.7): the SQL of the two ways of keeping career totals, for the trial.
// Lives only on the branch throwaway/yaagy.7-trial and never lands.
import { Prisma } from '../packages/database/prismaClient.mjs';

const { sql, empty, join } = Prisma;

// As in boardRecords.mjs.
const tracked = '2026-10-23 09:11:30';
const minShows = 100;

/**
 * The results after the mark (way B). The upper bound is there for the planner: the rankings
 * are planned without their values, and a lone `>` is then taken for a third of the table.
 */
const after = column =>
  sql`${column} > (SELECT "lastResultId" FROM "career_totals_mark") AND ${column} <= 2147483647`;

export const trialPlayerRecords = way => {
  const fresh =
    way === 'B'
      ? sql`UNION ALL
        SELECT r."entrantUserId", COUNT(*) FILTER (WHERE r."placement" = 1), COUNT(*)
        FROM "competition_results" r
        WHERE r."placement" IS NOT NULL AND r."entrantUserId" IS NOT NULL AND ${after(sql`r."id"`)}
        GROUP BY r."entrantUserId"`
      : empty;
  return sql`
    SELECT "subjectId", SUM("wins")::int AS "wins", SUM("shows")::int AS "shows"
    FROM (
      SELECT "playerId" AS "subjectId", "wins"::bigint AS "wins", "shows"::bigint AS "shows"
      FROM "player_career_totals"
      ${fresh}
      UNION ALL
      SELECT h."userId", COUNT(*) FILTER (WHERE r."placement" = 1), COUNT(*)
      FROM "competition_results" r
      JOIN "horses" h ON h."id" = r."horseId"
      WHERE r."placement" IS NOT NULL AND r."entrantUserId" IS NULL AND h."userId" IS NOT NULL
      GROUP BY h."userId"
    ) AS "counted"
    GROUP BY "subjectId"`;
};

export const trialEarnings = way => playerIds => {
  const inGroup = player => (playerIds ? sql` AND ${player} IN (${join(playerIds)})` : empty);
  const owned = playerIds
    ? sql`"owned" AS MATERIALIZED (
        SELECT "id", "userId", "totalEarnings" FROM "horses" WHERE "userId" IN (${join(playerIds)})), `
    : empty;
  const horses = playerIds ? sql`"owned"` : sql`"horses"`;
  const freshOfGroup = playerIds
    ? sql` AND (r."entrantUserId" IN (${join(playerIds)})
        OR r."horseId" = ANY(ARRAY(SELECT "id" FROM "owned")))`
    : empty;
  const freshTable =
    way === 'B'
      ? sql`"fresh" AS MATERIALIZED (
          SELECT r."horseId", r."entrantUserId", SUM(r."prizeWon") AS "amount",
                 COALESCE(SUM(r."prizeWon") FILTER (WHERE r."createdAt" >= ${tracked}::timestamp), 0)
                   AS "sinceTracked"
          FROM "competition_results" r
          WHERE r."prizeWon" > 0 AND r."entrantUserId" IS NOT NULL AND ${after(sql`r."id"`)}${freshOfGroup}
          GROUP BY r."horseId", r."entrantUserId"), `
      : empty;
  const movedFrom = source => sql`
    SELECT p."horseId", p."entrantUserId" AS "subjectId", p."amount"::float8 AS "amount",
           p."sinceTracked"::float8 AS "inStoredFigure"
    FROM ${source} p LEFT JOIN ${horses} h ON h."id" = p."horseId"
    WHERE p."entrantUserId" IS DISTINCT FROM h."userId"${inGroup(sql`p."entrantUserId"`)}`;
  // Of a group: the prizes its players entered, then the others on the horses they own.
  const storedOnOwned = playerIds
    ? sql`UNION ALL
      SELECT p."horseId", p."entrantUserId", p."amount"::float8, p."sinceTracked"::float8
      FROM "owned" h JOIN "horse_entrant_prizes" p ON p."horseId" = h."id"
      WHERE p."entrantUserId" IS DISTINCT FROM h."userId"
        AND p."entrantUserId" NOT IN (${join(playerIds)})`
    : empty;
  const movedFresh =
    way === 'B'
      ? sql`UNION ALL
        SELECT f."horseId", f."entrantUserId", f."amount"::float8, f."sinceTracked"::float8
        FROM "fresh" f LEFT JOIN ${horses} h ON h."id" = f."horseId"
        WHERE f."entrantUserId" IS DISTINCT FROM h."userId"`
      : empty;
  return sql`
    WITH ${owned}${freshTable}"moved" AS MATERIALIZED (
      ${movedFrom(sql`"horse_entrant_prizes"`)}
      ${storedOnOwned}
      ${movedFresh}
    )
    SELECT "subjectId", SUM("amount")::float8 AS "value", 0 AS "wins", 0 AS "shows"
    FROM (
      SELECT "subjectId", "amount" FROM "moved" WHERE TRUE${inGroup(sql`"subjectId"`)}
      UNION ALL
      SELECT h."userId", h."totalEarnings"::float8 FROM ${horses} h WHERE h."userId" IS NOT NULL
      UNION ALL
      SELECT h."userId", -LEAST(o."inStoredFigure", h."totalEarnings"::float8)
      FROM (
        SELECT "horseId", SUM("inStoredFigure") AS "inStoredFigure" FROM "moved" GROUP BY "horseId"
      ) o
      JOIN "horses" h ON h."id" = o."horseId"
      WHERE h."userId" IS NOT NULL${inGroup(sql`h."userId"`)}
    ) AS "earned"
    GROUP BY "subjectId"
    HAVING SUM("amount") > 0`;
};

/** Wins and shows of every horse with enough shows, as lifetimeRecords gives them. */
export const trialHorseRecords = (way, only) => {
  if (way === 'A') {
    return sql`
      SELECT t."horseId" AS "subjectId", t."wins", t."shows" FROM "horse_career_totals" t
      WHERE t."shows" >= ${minShows}${only(sql`t."horseId"`)}`;
  }
  return sql`
    WITH "fresh" AS MATERIALIZED (
      SELECT r."horseId", (COUNT(*) FILTER (WHERE r."placement" = 1))::int AS "wins",
             COUNT(*)::int AS "shows"
      FROM "competition_results" r
      WHERE r."placement" IS NOT NULL AND ${after(sql`r."id"`)}${only(sql`r."horseId"`)}
      GROUP BY r."horseId")
    SELECT t."horseId" AS "subjectId", t."wins" + COALESCE(f."wins", 0) AS "wins",
           t."shows" + COALESCE(f."shows", 0) AS "shows"
    FROM "horse_career_totals" t LEFT JOIN "fresh" f ON f."horseId" = t."horseId"
    WHERE t."shows" >= ${minShows}${only(sql`t."horseId"`)}
    UNION ALL
    SELECT t."horseId", t."wins" + f."wins", t."shows" + f."shows"
    FROM "fresh" f JOIN "horse_career_totals" t ON t."horseId" = f."horseId"
    WHERE t."shows" < ${minShows} AND t."shows" + f."shows" >= ${minShows}
    UNION ALL
    SELECT f."horseId", f."wins", f."shows" FROM "fresh" f
    WHERE f."shows" >= ${minShows}
      AND NOT EXISTS (SELECT 1 FROM "horse_career_totals" t WHERE t."horseId" = f."horseId")`;
};

/** The tables of the trial, made with SQL: the Prisma client is not touched. */
export const tableStatements = [
  `CREATE TABLE "player_career_totals" (
     "playerId" text PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE,
     "wins" int NOT NULL, "shows" int NOT NULL)`,
  `CREATE TABLE "horse_entrant_prizes" (
     "horseId" int NOT NULL REFERENCES "horses"("id") ON DELETE CASCADE,
     "entrantUserId" text NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
     "amount" numeric(12,2) NOT NULL, "sinceTracked" numeric(12,2) NOT NULL,
     PRIMARY KEY ("horseId", "entrantUserId"))`,
  'CREATE INDEX "horse_entrant_prizes_entrant" ON "horse_entrant_prizes" ("entrantUserId")',
  `CREATE TABLE "horse_career_totals" (
     "horseId" int PRIMARY KEY REFERENCES "horses"("id") ON DELETE CASCADE,
     "wins" int NOT NULL, "shows" int NOT NULL)`,
  'CREATE INDEX "horse_career_totals_shows" ON "horse_career_totals" ("shows")',
  'CREATE TABLE "career_totals_mark" ("id" int PRIMARY KEY, "lastResultId" int NOT NULL)',
  'INSERT INTO "career_totals_mark" VALUES (1, 0)',
];

export const totalTables = ['player_career_totals', 'horse_entrant_prizes', 'horse_career_totals'];

/** Adds the results above `mark` up to `top` to the totals, one statement a table, and moves the mark. */
export async function addToTotals(tx, mark, top) {
  const range = sql`r."id" > ${mark}::int AND r."id" <= ${top}::int`;
  await tx.$executeRaw`
    INSERT INTO "player_career_totals" AS t ("playerId", "wins", "shows")
    SELECT r."entrantUserId", COUNT(*) FILTER (WHERE r."placement" = 1), COUNT(*)
    FROM "competition_results" r
    WHERE ${range} AND r."placement" IS NOT NULL AND r."entrantUserId" IS NOT NULL
    GROUP BY 1 ORDER BY 1
    ON CONFLICT ("playerId")
    DO UPDATE SET "wins" = t."wins" + EXCLUDED."wins", "shows" = t."shows" + EXCLUDED."shows"`;
  await tx.$executeRaw`
    INSERT INTO "horse_career_totals" AS t ("horseId", "wins", "shows")
    SELECT r."horseId", COUNT(*) FILTER (WHERE r."placement" = 1), COUNT(*)
    FROM "competition_results" r
    WHERE ${range} AND r."placement" IS NOT NULL
    GROUP BY 1 ORDER BY 1
    ON CONFLICT ("horseId")
    DO UPDATE SET "wins" = t."wins" + EXCLUDED."wins", "shows" = t."shows" + EXCLUDED."shows"`;
  await tx.$executeRaw`
    INSERT INTO "horse_entrant_prizes" AS t ("horseId", "entrantUserId", "amount", "sinceTracked")
    SELECT r."horseId", r."entrantUserId", SUM(r."prizeWon"),
           COALESCE(SUM(r."prizeWon") FILTER (WHERE r."createdAt" >= ${tracked}::timestamp), 0)
    FROM "competition_results" r
    WHERE ${range} AND r."prizeWon" > 0 AND r."entrantUserId" IS NOT NULL
    GROUP BY 1, 2 ORDER BY 1, 2
    ON CONFLICT ("horseId", "entrantUserId")
    DO UPDATE SET "amount" = t."amount" + EXCLUDED."amount",
                  "sinceTracked" = t."sinceTracked" + EXCLUDED."sinceTracked"`;
  await tx.$executeRaw`UPDATE "career_totals_mark" SET "lastResultId" = ${top}::int WHERE "id" = 1`;
}

/**
 * Way A: what a settlement adds in its own transaction, after the monthly rows. `players` is
 * true for the player rows and false for the horse rows and the prizes, so the writes keep the
 * order player monthly, player career, horse monthly, horse career, horse and entrant.
 * `oneByOne` writes a statement a row, as the monthly totals do; else a statement a table.
 */
export async function addAtSettlement(db, results, players, oneByOne) {
  const sum = (keyOf, fields) => {
    const rows = new Map();
    for (const result of results) {
      const key = keyOf(result);
      if (key === null) {
        continue;
      }
      const row = rows.get(key) ?? { result, values: fields(result).map(() => 0) };
      fields(result).forEach((value, i) => (row.values[i] += value));
      rows.set(key, row);
    }
    return [...rows.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map(key => rows.get(key));
  };
  const write = async (rows, statement) => {
    for (const some of oneByOne ? rows.map(row => [row]) : [rows]) {
      if (some.length > 0) {
        await db.$executeRaw(statement(join(some)));
      }
    }
  };
  const winAndShow = r => [r.placement === 1 ? 1 : 0, 1];
  if (players) {
    await write(
      sum(r => r.ownerId || null, winAndShow).map(
        ({ result, values }) => sql`(${result.ownerId}, ${values[0]}::int, ${values[1]}::int)`,
      ),
      values => sql`
        INSERT INTO "player_career_totals" AS t ("playerId", "wins", "shows") VALUES ${values}
        ON CONFLICT ("playerId")
        DO UPDATE SET "wins" = t."wins" + EXCLUDED."wins", "shows" = t."shows" + EXCLUDED."shows"`,
    );
    return;
  }
  await write(
    sum(r => r.horseId, winAndShow).map(
      ({ result, values }) => sql`(${result.horseId}::int, ${values[0]}::int, ${values[1]}::int)`,
    ),
    values => sql`
      INSERT INTO "horse_career_totals" AS t ("horseId", "wins", "shows") VALUES ${values}
      ON CONFLICT ("horseId")
      DO UPDATE SET "wins" = t."wins" + EXCLUDED."wins", "shows" = t."shows" + EXCLUDED."shows"`,
  );
  await write(
    sum(
      r => (r.ownerId && Number(r.prize) > 0 ? r.horseId : null),
      r => [Number(r.prize)],
    ).map(
      ({ result, values }) =>
        sql`(${result.horseId}::int, ${result.ownerId}, ${values[0]}::numeric, ${values[0]}::numeric)`,
    ),
    values => sql`
      INSERT INTO "horse_entrant_prizes" AS t ("horseId", "entrantUserId", "amount", "sinceTracked")
      VALUES ${values}
      ON CONFLICT ("horseId", "entrantUserId")
      DO UPDATE SET "amount" = t."amount" + EXCLUDED."amount",
                    "sinceTracked" = t."sinceTracked" + EXCLUDED."sinceTracked"`,
  );
}
