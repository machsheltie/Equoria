/**
 * The coins of one placing (Equoria-cjz1j.1): lifted unchanged out of the ridden placement
 * payout (settleEntryInTx) so the Conformation settlement pays its placings by the same steps
 * and the same ledger category.
 */

import { systemAccountShowEscrow, debitSystemAccountOrThrow } from '../../economy/index.mjs';

/**
 * Move `paid` coins, already taken off the show's own prizeEscrow (takeEscrowedPrizeInTx),
 * from SystemAccount[showEscrow] to the player who entered the horse, and add them to the
 * horse's lifetime winnings. Runs in the caller's transaction, which holds the player's User
 * row, the show row and the horse row, in that order.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ showId: number, userId: string, horseId: number|null, placement: number,
 *   paid: number }} prize - `horseId` null: the horse is gone, only its entrant is paid
 */
export async function payPlacementPrizeInTx(tx, { showId, userId, horseId, placement, paid }) {
  if (!(paid > 0)) {
    return;
  }
  // Equoria-si69u: the share leaves SystemAccount[showEscrow] in the same tx as the
  // Show.prizeEscrow decrement.
  await debitSystemAccountOrThrow(tx, systemAccountShowEscrow, paid, {
    category: 'showPayoutPrize',
    description: `Prize payout for show ${showId}, placement ${placement}`,
    linkedUserId: userId,
    metadata: { showId, placement },
  });
  await tx.user.update({
    where: { id: userId },
    data: { money: { increment: paid } },
  });
  if (horseId !== null) {
    // Equoria-xal4m: the horse's lifetime winnings (Horse.totalEarnings, leaderboard and horse
    // pages) grow with the same prize in the same tx: totalEarnings == SUM(prizeWon) of results.
    await tx.horse.update({
      where: { id: horseId },
      data: { totalEarnings: { increment: paid } },
    });
  }
}
