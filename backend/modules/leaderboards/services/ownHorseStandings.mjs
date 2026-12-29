/**
 * Where a player's own horses stand on a horse board (Equoria-yaagy.2, "My horses in the
 * running"): each horse's place, and the horse one place higher.
 *
 * The whole board is ranked in one statement, in the board's own order (value, then horse
 * id), and only the player's horses are kept. So their places, names and differences are
 * from one moment.
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { boards, ofPlayers } from './boardRecords.mjs';
import { secondaryStatsOf, toPercent } from './boardService.mjs';

export const isHorseBoard = name => boards[name]?.kind === 'horse';

/**
 * How far ahead the next horse is, in the board's own unit. Win % is in points to one
 * decimal; a gap too small for that is told in words, because 0 means level.
 */
function differenceOf(board, ahead, own) {
  if (board.stat !== 'winPercentage') {
    return ahead - own;
  }
  const points = toPercent(ahead - own);
  return points === 0 && ahead !== own ? 'less than 0.1' : points;
}

/**
 * The horses of `horseIds` that are on the board, best place first.
 *
 * @param {string} boardName - a horse board (isHorseBoard).
 * @param {'overall'|'monthly'} period
 * @param {number[]} horseIds - the player's horses, at least one.
 * @param {{ month: string, discipline?: string, playerIds?: string[], client?: object }} options
 *   the game month of the monthly boards; discipline for the discipline board; playerIds
 *   narrows the board to the horses of those players, as on the Friends board.
 * @returns {Promise<Array<{ horseId: number, horseName: string, rank: number,
 *   primaryStat: number, secondaryStats: object,
 *   ahead: { horseId: number, horseName: string, difference: number | string } | null }>>}
 */
export async function loadOwnHorseStandings(boardName, period, horseIds, options) {
  const { month, discipline, playerIds, client = prisma } = options;
  const board = boards[boardName];
  const whole = board.records(period, { month, discipline });
  const records = playerIds ? ofPlayers(board.kind, whole, playerIds) : whole;
  const rows = await client.$queryRaw(Prisma.sql`
    WITH "ranked" AS (
      SELECT "subjectId", "value", "wins", "shows",
             (ROW_NUMBER() OVER "inOrder")::int AS "rank",
             LAG("subjectId") OVER "inOrder" AS "aheadId",
             LAG("value") OVER "inOrder" AS "aheadValue"
      FROM (${records}) AS "board"
      WINDOW "inOrder" AS (ORDER BY "value" DESC, "subjectId" ASC)
    ), "own" AS MATERIALIZED (
      SELECT * FROM "ranked" WHERE "subjectId" = ANY(${horseIds}::int[])
    )
    SELECT "own".*, h."name" AS "horseName", a."name" AS "aheadName"
    FROM "own"
    JOIN "horses" h ON h."id" = "own"."subjectId"
    LEFT JOIN "horses" a ON a."id" = "own"."aheadId"
    ORDER BY "own"."rank"`);

  return rows.map(row => {
    const value = Number(row.value);
    const percent = board.stat === 'winPercentage' ? toPercent(value) : null;
    return {
      horseId: row.subjectId,
      horseName: row.horseName,
      rank: row.rank,
      primaryStat: percent ?? value,
      secondaryStats: secondaryStatsOf(board, period, row, percent),
      ahead:
        row.aheadId === null
          ? null
          : {
              horseId: row.aheadId,
              horseName: row.aheadName,
              difference: differenceOf(board, Number(row.aheadValue), value),
            },
    };
  });
}
