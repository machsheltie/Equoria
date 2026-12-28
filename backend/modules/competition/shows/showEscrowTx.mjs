/**
 * Show money-movement transactions (extracted from showController for
 * testability + file-size discipline — Equoria-8pb6w).
 *
 * Houses settleShowFeeEscrow, the executeClosedShows fee-settlement tx whose
 * tx-internal invariants the Equoria-8pb6w tests exercise deterministically (the
 * entry tx, enterShowTx, is in showEntryTx.mjs),
 * plus refundUnpaidPrizeShareInTx, the unpaid-prize-share refund that runs
 * inside the executor's first-place payout tx (Equoria-w7fnz), and
 * takeEscrowedPrizeInTx, the guarded prize decrement of every placement payout.
 *
 * settleShowFeeEscrow is pulled out of showController so a test can call it directly,
 * with an injectable Prisma client, rather than racing an HTTP call against the cron.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { paysFeesToPlacings } from '../rules/competitionRewards.mjs';
import { burnUnwonPrizeTx } from './gamePaidPrize.mjs';
import {
  systemAccountShowEscrow,
  systemAccountBurn,
  creditSystemAccount,
  debitSystemAccountOrThrow,
  recordTransaction,
} from '../../economy/index.mjs';
import { returnToClubTreasuryTx } from '../../community/index.mjs';

/**
 * The game's own Parades (Q-DESK-487, P-24), Conformation Shows (Q-DESK-986) and major events
 * (Q-DESK-1062) pay out 100% of their entry fees to the top three (paysFeesToPlacings).
 * Once the show's entries are final, the fees held for it become its prize pot: they move from
 * feeEscrow to prize and prizeEscrow, so the ordinary placement payout takes them from the
 * show's escrow and nothing is left to settle to a host (there is none) or to burn. The coins
 * stay in SystemAccount[showEscrow]; only the show's own columns
 * change. Runs inside the caller's transaction, takes the show row lock, and moves only what
 * feeEscrow still holds, so a second call moves nothing.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number} showId
 * @returns {Promise<number>} the coins moved into the pot
 */
export async function moveGameHeldFeesToPotInTx(tx, showId) {
  const rows = await tx.$queryRaw`
    SELECT "id", "feeEscrow", "showType", "prestigeEventClass", "hostUserId", "createdByUserId",
           "createdByClubId" FROM "shows" WHERE "id" = ${showId} FOR NO KEY UPDATE`;
  const show = rows[0];
  if (!show || !paysFeesToPlacings(show)) {
    return 0;
  }
  const fees = Number(show.feeEscrow);
  if (!(fees > 0)) {
    return 0;
  }
  const moved = await tx.show.updateMany({
    where: { id: showId, feeEscrow: { gte: fees } },
    data: {
      feeEscrow: { decrement: fees },
      prize: { increment: fees },
      prizeEscrow: { increment: fees },
    },
  });
  return moved.count === 1 ? fees : 0;
}

/**
 * Settle a completed show's accumulated entry-fee escrow (extracted from
 * executeClosedShows for testability — Equoria-8pb6w). If the creator still
 * exists, the accumulated fees move from SystemAccount[showEscrow] into their
 * User.money; if the creator was GDPR-deleted, they move into
 * SystemAccount[burn]. Either path keeps money conservation constant.
 *
 * Exactly once (Equoria-mwjst.1, Codex #1): recovery does not claim the show,
 * so an admin run and the nightly run can settle the same show at once. The
 * read before the transaction is only a fast path; inside the transaction the
 * show row is locked and feeEscrow re-read, and only what is still there is
 * settled, by a decrement that cannot take the column below zero. A second
 * settlement queues on the lock, then finds nothing left: a no-op, not an
 * error. It never settles more than the fast path read, so an increment that
 * raced in after that read stays in the column for a later pass
 * (Equoria-8pb6w). The `client` param defaults to the shared prisma singleton
 * and is injectable so a test can interpose a concurrent increment.
 *
 * Lock order: the creator's User row, then the show row, then the escrow
 * account, as the entry takes the entrant's User row, then the show, then the
 * escrow account (Equoria-ifnhc).
 */
export async function settleShowFeeEscrow(showId, client = prisma) {
  const read = await readUnsettledFeeEscrow(client, showId);
  if (!read) {
    return;
  }
  await client.$transaction(async tx => {
    await lockUserRowTx(tx, read.createdByUserId);
    await lockClubRowForFeesTx(tx, read.createdByClubId);
    await settleLockedFeeEscrow(tx, showId, read.feeEscrow);
  });
}

/**
 * The same fee-escrow settlement, run inside the CALLER's transaction
 * (Equoria-mwjst). The conformation settlement pays the escrow in the same
 * transaction as its claim and rewards, so a failure anywhere in it leaves the
 * escrow unsettled and the show open — never paid-but-unscored. Settles
 * whatever the locked show row holds (Equoria-mwjst.1). Its callers have paid
 * every placing by then, so a game-paid show's unwon prize is burned here too
 * (Equoria-4m2ca.6). settleShowFeeEscrow must not: it runs after a failed
 * placing as well, whose share is still held.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number} showId
 */
export async function settleShowFeeEscrowInTx(tx, showId) {
  await settleLockedFeeEscrow(tx, showId, Number.POSITIVE_INFINITY);
  await burnUnwonPrizeTx(tx, showId);
}

/**
 * Lock a club show's Club row before its show row (the club-then-show order the
 * executor and the prize returns use), so fee settlement and a prize return
 * never wait on each other crosswise. No-op without a club id (Equoria-gxfn1).
 */
async function lockClubRowForFeesTx(tx, clubId) {
  if (clubId) {
    await tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${clubId} FOR NO KEY UPDATE`;
  }
}

/**
 * Lock a player's User row for the rest of the transaction, as an UPDATE of it
 * would (FOR NO KEY UPDATE: rows that only reference the player are not held
 * up). A settlement takes it BEFORE its show, horse and groom rows, so it runs
 * in the entry's order, User first (Equoria-mwjst.1, Codex #2). No-op for a
 * null id (an erased creator, or a seeded show).
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {string|null|undefined} userId
 */
export async function lockUserRowTx(tx, userId) {
  if (userId) {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  }
}

/**
 * Lock several players' User rows, in ascending id order, so two settlements
 * that pay the same players never take them crosswise (Equoria-ifnhc). The
 * ridden placement payout and the owner's Run Show both lock through this, each
 * before its show row and horses (Run Show only since Equoria-mwjst.2: it used
 * to claim the show first and lock the players FOR UPDATE, which deadlocked with
 * a conformation settlement holding one of their horses). Null ids and repeats
 * are skipped.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {Array<string|null|undefined>} userIds
 */
export async function lockUserRowsTx(tx, userIds) {
  for (const userId of [...new Set(userIds.filter(Boolean))].sort()) {
    await lockUserRowTx(tx, userId);
  }
}

/**
 * Take one placement's prize out of the show's escrow (Equoria-law5w). A
 * guarded conditional decrement: it succeeds only while the live
 * Show.prizeEscrow still holds the whole share, so concurrent settlements can
 * never overdraw it. Returns the coins taken: the share, or 0 when the escrow
 * cannot cover it (logged, because a prize was withheld).
 *
 * Moved verbatim from showExecutionService.mjs (Equoria-72jy8, file-size gate).
 *
 * @returns {Promise<number>}
 */
export async function takeEscrowedPrizeInTx(tx, show, prize, staged) {
  if (prize <= 0) {
    return 0;
  }
  const taken = await tx.show.updateMany({
    where: { id: show.id, prizeEscrow: { gte: prize } },
    data: { prizeEscrow: { decrement: prize } },
  });
  if (taken.count === 1) {
    return prize;
  }
  logger.warn(
    `[showExecutionService] Show ${show.id}: escrow cannot cover the ${prize}-coin prize for placement ${staged.placement} (horse ${staged.horseId}); no prize paid`,
  );
  return 0;
}

/**
 * Refund a show's unpaid prize share to its creator (Equoria-w7fnz; owner ruling
 * 2026-10-19: with fewer than 3 entrants the unpaid share goes back to the
 * creator). Runs inside the caller's payout transaction: decrements the show's
 * prizeEscrow, debits SystemAccount[showEscrow] and credits the creator by
 * `amount`, all with `tx`.
 *
 * The decrement is guarded (Equoria-mwjst.1, as Equoria-law5w guards a prize):
 * it takes the whole amount only while the live prizeEscrow still holds it, so
 * two settlements that both decide to refund pay it once and the escrow never
 * goes below zero. One that finds it gone moves nothing.
 *
 * No creator (a GDPR-erased creator, or a seeded show) is unruled: the amount is
 * left where it is.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ showId: number, creatorId: string|null, amount: number }} refund
 */
export async function refundUnpaidPrizeShareInTx(tx, { showId, creatorId, amount }) {
  if (!creatorId || amount <= 0) {
    return;
  }
  const taken = await tx.show.updateMany({
    where: { id: showId, prizeEscrow: { gte: amount } },
    data: { prizeEscrow: { decrement: amount } },
  });
  if (taken.count !== 1) {
    logger.warn(
      `[showEscrowTx] Show ${showId}: escrow no longer holds the ${amount}-coin unpaid prize share; nothing refunded`,
    );
    return;
  }
  await debitSystemAccountOrThrow(tx, systemAccountShowEscrow, amount, {
    category: 'showRefundUnpaidPrize',
    description: `Unpaid prize share refund for show ${showId}`,
    linkedUserId: creatorId,
    metadata: { showId },
  });
  await creditCreatorInTx(tx, {
    userId: creatorId,
    amount,
    category: 'showUnpaidPrizeRefund',
    description: `Unpaid prize share returned for show ${showId}`,
    metadata: { showId },
  });
}

/**
 * Refund a withdrawn Conformation entry's fee to the player who entered it
 * (Equoria-k1p62.9; owner ruling Q-DESK-482: a horse whose broken data no saved
 * record restores within 7 days is withdrawn, its fee goes back to its owner and
 * the host never receives it). Runs inside the settlement's transaction, before
 * the rest of the fee escrow is settled: decrements the show's feeEscrow
 * (guarded, so it is paid once and never below zero), debits
 * SystemAccount[showEscrow] and credits the entrant, all with `tx`. The caller
 * has locked the entrant's User row before the show row (the entry's order).
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * The ledger wording defaults to a withdrawn horse; the owner's cancel of a show
 * (Equoria-mm47a) passes its own `labels` so the entrant's record names the
 * cancellation. Only wording changes, never the movement.
 *
 * @param {{ showId: number, userId: string|null, amount: number }} refund
 * @param {{ debitCategory: string, creditCategory: string, debitDescription: string,
 *   creditDescription: string }} [labels]
 * @returns {Promise<number>} the coins refunded
 */
export async function refundWithdrawnEntryFeeInTx(tx, { showId, userId, amount }, labels = null) {
  if (!userId || !(amount > 0)) {
    return 0;
  }
  const taken = await tx.show.updateMany({
    where: { id: showId, feeEscrow: { gte: amount } },
    data: { feeEscrow: { decrement: amount } },
  });
  if (taken.count !== 1) {
    logger.warn(
      `[showEscrowTx] Show ${showId}: fee escrow no longer holds the ${amount}-coin fee of a withdrawn entry; nothing refunded`,
    );
    return 0;
  }
  await debitSystemAccountOrThrow(tx, systemAccountShowEscrow, amount, {
    category: labels?.debitCategory ?? 'showWithdrawnEntryRefund',
    description:
      labels?.debitDescription ?? `Entry fee refund for a withdrawn horse in show ${showId}`,
    linkedUserId: userId,
    metadata: { showId },
  });
  await creditCreatorInTx(tx, {
    userId,
    amount,
    category: labels?.creditCategory ?? 'showWithdrawnEntryFeeRefund',
    description:
      labels?.creditDescription ?? `Entry fee returned for a withdrawn horse in show ${showId}`,
    metadata: { showId },
  });
  return amount;
}

/**
 * Credit a show creator's wallet and write their own credit ledger row with the
 * balance the credit produced, on the caller's transaction (Equoria-mwjst).
 * The escrow-side row written by debitSystemAccountOrThrow records the system
 * account's side of the move; this one is the player's.
 */
async function creditCreatorInTx(tx, { userId, amount, category, description, metadata }) {
  const credited = await tx.user.update({
    where: { id: userId },
    data: { money: { increment: amount } },
    select: { money: true },
  });
  await recordTransaction(
    {
      userId,
      type: 'credit',
      amount,
      category,
      description,
      balanceAfter: credited.money,
      metadata,
    },
    tx,
  );
}

/** The show's fee escrow and creator as last committed, or null when there is nothing to settle. */
async function readUnsettledFeeEscrow(client, showId) {
  const settled = await client.show.findUnique({
    where: { id: showId },
    select: { feeEscrow: true, createdByUserId: true, createdByClubId: true },
  });
  if (!settled || settled.feeEscrow <= 0) {
    return null;
  }
  return settled;
}

/**
 * Lock the show row, re-read its feeEscrow and creator, and settle what it
 * still holds, up to `limit` (Equoria-mwjst.1). The decrement is guarded as
 * well as locked, so the column can never go below zero. Every write uses `tx`.
 */
async function settleLockedFeeEscrow(tx, showId, limit) {
  const rows = await tx.$queryRaw`
    SELECT "feeEscrow", "createdByUserId", "createdByClubId" FROM "shows" WHERE "id" = ${showId} FOR NO KEY UPDATE`;
  if (rows.length !== 1) {
    return;
  }
  const amount = Math.min(Number(rows[0].feeEscrow), limit);
  if (!(amount > 0)) {
    return; // a settlement that held the lock first already paid it
  }
  const taken = await tx.show.updateMany({
    where: { id: showId, feeEscrow: { gte: amount } },
    data: { feeEscrow: { decrement: amount } },
  });
  if (taken.count !== 1) {
    return;
  }
  await moveFeeEscrow(tx, showId, {
    feeEscrow: amount,
    createdByUserId: rows[0].createdByUserId,
    createdByClubId: rows[0].createdByClubId,
  });
}

/**
 * Move `settled.feeEscrow`, already taken off the show's feeEscrow, out of
 * SystemAccount[showEscrow] to the creator (or to SystemAccount[burn] when the
 * creator was GDPR-deleted). Every write uses `tx`.
 */
async function moveFeeEscrow(tx, showId, settled) {
  if (!settled.createdByUserId && settled.createdByClubId) {
    // Equoria-gxfn1 (Q-DESK-820 A): a club show's entry fees go into the club's balance.
    const clubExists = await returnToClubTreasuryTx(tx, settled.createdByClubId, 0);
    if (clubExists) {
      await debitSystemAccountOrThrow(tx, systemAccountShowEscrow, settled.feeEscrow, {
        category: 'clubShowFeesToTreasury',
        description: `Entry fees for club show ${showId} paid into the club balance`,
        metadata: { showId, clubId: settled.createdByClubId },
      });
      await returnToClubTreasuryTx(tx, settled.createdByClubId, settled.feeEscrow);
      return;
    }
  }
  // Always debit the escrow account by the full settled amount.
  await debitSystemAccountOrThrow(tx, systemAccountShowEscrow, settled.feeEscrow, {
    category: settled.createdByUserId ? 'showSettleFeesToCreator' : 'showSettleFeesToBurn',
    description: `Fee settlement for show ${showId}`,
    linkedUserId: settled.createdByUserId ?? null,
    metadata: { showId, creatorPresent: !!settled.createdByUserId },
  });
  if (settled.createdByUserId) {
    // Creator still exists → pay them the accumulated fees.
    await creditCreatorInTx(tx, {
      userId: settled.createdByUserId,
      amount: settled.feeEscrow,
      category: 'showEntryFeesReceived',
      description: `Entry fees received for show ${showId}`,
      metadata: { showId },
    });
  } else {
    // Creator GDPR-deleted → move the escrow into the burn account.
    // System-to-system move; no linkedUserId so no ledger row, but
    // the SystemAccount.balance mutations themselves form the audit
    // pair (escrow.balance -= X, burn.balance += X).
    await creditSystemAccount(tx, systemAccountBurn, settled.feeEscrow, {
      category: 'showBurnOrphanedFees',
      description: `Burn orphaned fees for show ${showId} (creator GDPR-deleted)`,
    });
  }
}
