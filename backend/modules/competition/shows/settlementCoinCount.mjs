/**
 * The coin count around the owner's settlement of a quarantined show (Equoria-ehlbj): what its
 * accounts hold before and after, and whether every coin that left went somewhere. Moved
 * unchanged from showQuarantineResolution.mjs (Equoria-gs41g, file-size gate).
 */

import { systemAccountBurn, systemAccountShowEscrow } from '../../economy/index.mjs';

/** The coins the settlement can move: the accounts it pays and the escrow and burn accounts. */
export async function countCoins(tx, userIds, show) {
  // A club show's prize and unpaid share go to its club's treasury (Equoria-yu25a), which counts as paid out.
  const [users, club, accounts, held] = await Promise.all([
    tx.user.findMany({ where: { id: { in: userIds } }, select: { money: true } }),
    show.createdByClubId
      ? tx.club.findUnique({
          where: { id: show.createdByClubId },
          select: { treasuryBalance: true },
        })
      : null,
    tx.systemAccount.findMany({
      where: { name: { in: [systemAccountShowEscrow, systemAccountBurn] } },
      select: { name: true, balance: true },
    }),
    tx.show.findUnique({ where: { id: show.id }, select: { prizeEscrow: true, feeEscrow: true } }),
  ]);
  const balance = name => accounts.find(a => a.name === name)?.balance ?? 0;
  return {
    players: users.reduce((sum, u) => sum + u.money, 0) + (club?.treasuryBalance ?? 0),
    escrowAccount: balance(systemAccountShowEscrow),
    burnAccount: balance(systemAccountBurn),
    showEscrow: held.prizeEscrow + held.feeEscrow,
  };
}

/**
 * Coins in = coins out: the total across the paid accounts, the escrow account
 * and the burn account is unchanged, and the escrow account lost exactly what
 * this show's escrow columns lost.
 */
export function checkConservation(before, after) {
  const total = c => c.players + c.escrowAccount + c.burnAccount;
  const escrowOut = before.escrowAccount - after.escrowAccount;
  const showEscrowOut = before.showEscrow - after.showEscrow;
  const coinsBurned = after.burnAccount - before.burnAccount;
  const balanced = total(before) === total(after) && escrowOut === showEscrowOut;
  return {
    balanced,
    coinsIn: escrowOut,
    coinsOut: after.players - before.players + coinsBurned,
    coinsBurned,
    showEscrowOut,
  };
}
