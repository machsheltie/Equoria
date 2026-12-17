/**
 * The player's side of the coin ledger (Equoria-qyhir).
 *
 * A money move can leave two kinds of row for one player: the player's own row,
 * and the game's side of the move, written by creditSystemAccount /
 * debitSystemAccountOrThrow and marked `metadata.systemAccountSide` (the escrow
 * or burn account the coins went to or came from, attributed to the player).
 * The game's side runs the other way round: coins that went INTO the game
 * (a credit to the account) left the player, and coins taken OUT of it (a debit)
 * reached the player.
 *
 * The Bank history shows the player's side once:
 *   - when the move also wrote the player's own row (same player, same amount,
 *     written within the same moment (the rows of one transaction are milliseconds apart), the opposite direction), the game's row is hidden;
 *   - when it did not (funding a show prize, a prize payout), the game's row IS the
 *     only record of the move, so it is shown with its direction reversed.
 * Nothing is written or changed; this only decides what the history read returns.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';

/** Ids of the player's game-side rows that duplicate a player row of the same move. */
export async function pairedGameSideRowIds(userId, client = prisma) {
  const rows = await client.$queryRaw`
    SELECT s."id" FROM "user_transactions" s
     WHERE s."userId" = ${userId}
       AND s."metadata"->>'systemAccountSide' IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM "user_transactions" p
          WHERE p."userId" = s."userId"
            AND p."amount" = s."amount"
            AND p."createdAt" BETWEEN s."createdAt" - INTERVAL '2 seconds' AND s."createdAt" + INTERVAL '2 seconds'
            AND p."type" <> s."type"
            AND p."metadata"->>'systemAccountSide' IS NULL
       )`;
  return rows.map(row => row.id);
}

/** True when the row is the game's side of a move rather than the player's own row. */
export function isGameSideRow(metadata) {
  return Boolean(metadata && typeof metadata === 'object' && metadata.systemAccountSide);
}

/** The direction the player experienced: a game-side row runs the other way round. */
export function playerDirection(type, metadata) {
  if (!isGameSideRow(metadata)) {
    return type;
  }
  return type === 'credit' ? 'debit' : 'credit';
}
