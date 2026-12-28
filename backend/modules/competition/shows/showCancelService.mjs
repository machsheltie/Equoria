/**
 * The owner's cancel of a show that has not run (Equoria-mm47a).
 *
 * Owner ruling Q-DESK-801 (2026-12-15, design draft 3.5, P-25k..P-25m): after a
 * show is created its entry fee and prize cannot be changed and it cannot be
 * cancelled by anyone but the game owner. The one door is the owner-only admin
 * route POST /api/v1/admin/shows/:id/cancel (adminRoutes.mjs, ownerOnly).
 *
 * What a cancel does, in one Prisma transaction:
 *   - the show must still be `open` or `closed` (it has not run); one that is
 *     executing, completed, quarantined or already cancelled is refused and
 *     nothing changes;
 *   - the show becomes `cancelled` (a guarded conditional update, so a second
 *     cancel finds nothing to cancel and changes nothing);
 *   - every entrant's fee is refunded in full from the show's held fees, also when the
 *     horse was deleted since and its entry went with it: the player's own ledger still has
 *     that fee (Equoria-p23de);
 *   - the prize is never paid: a club show's held prize goes back to the club's
 *     treasury (returnClubShowPrizeInTx); a player-hosted show's held prize goes
 *     back to its host, as an unentered show's does; a game-paid theme show's is
 *     burned (burnUnwonPrizeTx, Equoria-4m2ca.6), as the overnight run burns it
 *     for one nobody entered; any other show with no host or club keeps it.
 *
 * Lock order, as the entry, settlement and Run Show take theirs: the nightly-job
 * barrier (shared) first, then the User rows (creator and entrants, ascending),
 * then the club row, then the show row (the guarded update), then the system
 * escrow account (inside the refunds). An entry that lands after the claim finds
 * the show no longer open and rolls back; one that committed between the read
 * and the claim is caught by the re-read (its fee's ledger row too, should its
 * horse be gone already) and the cancel is retried by the owner.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { takeJobBarrierSharedTx } from '../../staff/index.mjs';
import { lockUserRowsTx, refundWithdrawnEntryFeeInTx } from './showEscrowTx.mjs';
import { lockClubRowTx, settleUnenteredShowPrizeInTx } from './clubShowService.mjs';

/** Shows that have not run: the only ones an owner can cancel. */
const cancellableStatuses = ['open', 'closed'];

/** A cancel that was refused; nothing was changed. */
export class ShowCancelRefusal extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'ShowCancelRefusal';
    this.code = code;
    this.status = status;
  }
}

const entryFeeLabels = showId => ({
  debitCategory: 'showCancelledEntryRefund',
  creditCategory: 'showCancelledEntryFeeRefund',
  debitDescription: `Entry fee refund for cancelled show ${showId}`,
  creditDescription: `Entry fee returned: show ${showId} was cancelled`,
});

async function readShowWithEntries(tx, showId) {
  const show = await tx.show.findUnique({
    where: { id: showId },
    select: {
      id: true,
      status: true,
      createdByUserId: true,
      createdByClubId: true,
      entries: { select: { id: true, userId: true, feePaid: true } },
    },
  });
  if (!show) {
    throw new ShowCancelRefusal('showNotFound', 'No such show.', 404);
  }
  return show;
}

/**
 * The fees still owed for entries that are gone (Equoria-p23de). Deleting a horse deletes its
 * entry, but the player's debit stays in the ledger and names that entry. A fee a withdrawal
 * already gave back is not owed again: refund rows name only the show, so they are taken off
 * the player's own gone entries, never below nothing.
 *
 * @param {object} tx
 * @param {{ id: number, entries: Array<{ id: number }> }} show - as just read on `tx`
 * @returns {Promise<Array<{ userId: string, amount: number }>>} one per fee owed
 */
async function feesOwedForGoneEntries(tx, show) {
  const ledgerOfShow = where =>
    tx.userTransaction.findMany({
      where: { ...where, metadata: { path: ['showId'], equals: show.id } },
      select: { userId: true, amount: true, metadata: true },
      orderBy: { id: 'asc' },
    });
  const liveEntryIds = new Set(show.entries.map(entry => entry.id));
  const paid = await ledgerOfShow({ type: 'debit', category: 'competitionEntry' });
  const gone = paid.filter(row => !liveEntryIds.has(row.metadata.entryId));
  if (gone.length === 0) {
    return [];
  }
  const refundedByUser = new Map();
  for (const { userId, amount } of await ledgerOfShow({
    type: 'credit',
    category: { in: ['showWithdrawnEntryFeeRefund', 'showCancelledEntryFeeRefund'] },
  })) {
    refundedByUser.set(userId, (refundedByUser.get(userId) ?? 0) + amount);
  }
  const owed = [];
  for (const { userId, amount } of gone) {
    const back = Math.min(amount, refundedByUser.get(userId) ?? 0);
    refundedByUser.set(userId, (refundedByUser.get(userId) ?? 0) - back);
    if (amount > back) {
      owed.push({ userId, amount: amount - back });
    }
  }
  return owed;
}

/**
 * Cancel a show that has not run: refund every entry fee, never pay the prize.
 *
 * @param {number} showId
 * @returns {Promise<{ showId: number, refundedEntries: number, feesRefunded: number, prizeReturned: number }>}
 *   `refundedEntries` counts every fee given back, those of deleted horses included.
 * @throws {ShowCancelRefusal} not found (404), already run or cancelled (409),
 *   or the field changed while cancelling (409); nothing is changed.
 */
export function cancelShowByOwner(showId) {
  return withRetryableTxMapping(
    prisma.$transaction(
      async tx => {
        await takeJobBarrierSharedTx(tx);
        const seen = await readShowWithEntries(tx, showId);
        const lockedUserIds = new Set(
          [
            seen.createdByUserId,
            ...[...seen.entries, ...(await feesOwedForGoneEntries(tx, seen))].map(
              fee => fee.userId,
            ),
          ].filter(Boolean),
        );
        await lockUserRowsTx(tx, [...lockedUserIds]);
        await lockClubRowTx(tx, seen.createdByClubId);

        const claimed = await tx.show.updateMany({
          where: { id: showId, status: { in: cancellableStatuses } },
          data: { status: 'cancelled', claimedAt: null },
        });
        if (claimed.count !== 1) {
          const now = await tx.show.findUnique({ where: { id: showId }, select: { status: true } });
          throw new ShowCancelRefusal(
            now?.status === 'cancelled' ? 'showAlreadyCancelled' : 'showAlreadyRun',
            now?.status === 'cancelled'
              ? 'This show was already cancelled.'
              : 'This show has already run or is running, so it cannot be cancelled.',
            409,
          );
        }

        const live = await readShowWithEntries(tx, showId);
        const fees = [
          ...live.entries.map(({ userId, feePaid }) => ({ userId, amount: feePaid })),
          ...(await feesOwedForGoneEntries(tx, live)),
        ];
        if (fees.some(fee => !lockedUserIds.has(fee.userId))) {
          throw new ShowCancelRefusal(
            'showFieldChanged',
            'Someone entered this show while it was being cancelled. Nothing was changed; cancel it again.',
            409,
          );
        }

        const paidFees = fees.filter(fee => fee.amount > 0);
        let feesRefunded = 0;
        for (const { userId, amount } of paidFees) {
          const refunded = await refundWithdrawnEntryFeeInTx(
            tx,
            { showId, userId, amount },
            entryFeeLabels(showId),
          );
          if (refunded !== amount) {
            throw new Error(
              `Show ${showId}: the fee escrow could not cover the ${amount}-coin fee of player ${userId}`,
            );
          }
          feesRefunded += refunded;
        }

        const before = await tx.show.findUnique({
          where: { id: showId },
          select: { prizeEscrow: true },
        });
        await settleUnenteredShowPrizeInTx(tx, showId);
        const after = await tx.show.findUnique({
          where: { id: showId },
          select: { prizeEscrow: true },
        });
        return {
          showId,
          refundedEntries: paidFees.length,
          feesRefunded,
          prizeReturned: before.prizeEscrow - after.prizeEscrow,
        };
      },
      { timeout: 30000 },
    ),
    { message: 'Show service is busy right now, please retry in a moment.' },
  );
}
