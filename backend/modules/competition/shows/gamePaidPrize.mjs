/**
 * The game's prize at its ridden and team theme shows (Equoria-4m2ca.6, Q-DESK-583 A): 10 times
 * the entry fee, in new coins held in SystemAccount[showEscrow] from the moment the show opens.
 * The entry fees leave the game (settled to the burn account, as for any show nobody made), and
 * what nobody wins of the prize is burned too, once everyone who placed has been paid.
 *
 * Whoever opens such a show (Equoria-4m2ca.8) writes `prize` and `prizeEscrow` on its row from
 * gamePaidPrizeOf and holds the total with holdGamePaidPrizeInTx, in the same transaction.
 *
 * showEscrowTx.mjs calls into this file, so it must never import that one.
 */

import {
  systemAccountBurn,
  systemAccountShowEscrow,
  creditSystemAccount,
  debitSystemAccountOrThrow,
} from '../../economy/index.mjs';
import { isGamePaidShow, lacksEventClass } from '../rules/competitionRewards.mjs';

/** The prize is this many times the entry fee (Q-DESK-583 A). */
const prizePerFee = 10;

/**
 * The prize the game pays at one show.
 *
 * @param {number} fee - the coins one entry pays: a team's fee is what the whole team pays
 * @returns {number}
 */
export function gamePaidPrizeOf(fee) {
  return fee * prizePerFee;
}

/**
 * Put the prizes of the shows being opened into the show escrow account, on the caller's
 * transaction: the total of one show or of a whole set. A total of 0 moves nothing.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number} coins
 */
export async function holdGamePaidPrizeInTx(tx, coins) {
  if (coins === 0) {
    return;
  }
  await creditSystemAccount(tx, systemAccountShowEscrow, coins, {
    category: 'showGamePaidPrizeEscrow',
    description: 'Prize held for theme shows of the game',
  });
}

/**
 * The show as a settlement must see it: with its Prestige event class, read on the settlement's
 * transaction when the show handed in does not carry it and its rules need it (a recovery's show
 * does not). Any other show is returned as it was.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ id: number }} show
 */
export async function withEventClassTx(tx, show) {
  if (!lacksEventClass(show)) {
    return show;
  }
  const { prestigeEventClass } = await tx.show.findUnique({
    where: { id: show.id },
    select: { prestigeEventClass: true },
  });
  return { ...show, prestigeEventClass };
}

/**
 * Burn what a game-paid show's prize escrow still holds: the places nobody took, or the whole
 * prize of a show nobody entered or that was cancelled. Call it only when nothing is owed from
 * that escrow any more, because it takes all of it. It locks the show row, then the escrow and
 * burn accounts, on the caller's transaction, and does nothing for every other show. A second
 * call finds nothing left.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number} showId
 * @returns {Promise<number>} the coins burned
 */
export async function burnUnwonPrizeTx(tx, showId) {
  const rows = await tx.$queryRaw`
    SELECT "id", "showType", "prestigeEventClass", "hostUserId", "createdByUserId",
           "createdByClubId", "prizeEscrow" FROM "shows" WHERE "id" = ${showId} FOR NO KEY UPDATE`;
  const show = rows[0];
  if (!show || !isGamePaidShow(show)) {
    return 0;
  }
  const unwon = Number(show.prizeEscrow);
  if (!(unwon > 0)) {
    return 0;
  }
  const taken = await tx.show.updateMany({
    where: { id: showId, prizeEscrow: { gte: unwon } },
    data: { prizeEscrow: { decrement: unwon } },
  });
  if (taken.count !== 1) {
    return 0;
  }
  await debitSystemAccountOrThrow(tx, systemAccountShowEscrow, unwon, {
    category: 'showBurnUnwonPrize',
    description: `Unwon prize of theme show ${showId}`,
    metadata: { showId },
  });
  await creditSystemAccount(tx, systemAccountBurn, unwon, {
    category: 'showBurnUnwonPrize',
    description: `Unwon prize of theme show ${showId}`,
  });
  return unwon;
}
