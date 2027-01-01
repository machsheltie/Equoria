/**
 * The one show-entry transaction (enterShowTx) and the entry window it re-checks
 * (openForEntriesWhere). POST /competition/enter and the conformation entry run it, via
 * competitionRouteQueries.enterShowDeferredTx.
 *
 * Moved unchanged out of showEscrowTx.mjs (Equoria-t6jpd.8, file-size gate), which keeps what
 * moves a show's escrow after the entry.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { entryWindowWhere } from '../rules/showEntryWindow.mjs';
import { checkEntryEligibility, holdEntryStaffTx } from '../services/entryEligibility.mjs';
import {
  systemAccountShowEscrow,
  creditSystemAccount,
  recordTransaction,
} from '../../economy/index.mjs';
import { recordWeeklyTaskProgressTx } from '../../events/index.mjs';

/**
 * The Show row filter that is true only while a show takes entries: still
 * `open`, past its openDate and before its closeDate (Equoria-mwjst). A null
 * date leaves that side unbounded, exactly as the callers' pre-transaction
 * checks have always read it. It is the WHERE of the status-scoped feeEscrow
 * increment in the entry transaction (enterShowTx, which
 * services/competitionRouteQueries.enterShowDeferredTx runs), so the entry window is
 * enforced atomically with the debit and the entry, not only by an earlier read.
 *
 * @param {number} showId
 * @param {Date} [now]
 */
export function openForEntriesWhere(showId, now = new Date()) {
  return { id: showId, ...entryWindowWhere(now) };
}

/**
 * The ONE show-entry transaction (Equoria-mwjst: POST /api/v1/competition/enter
 * and the conformation entry run this body via
 * competitionRouteQueries.enterShowDeferredTx, so a fix can never land on one
 * path only; the duplicate POST /api/v1/shows/:id/enter door was removed by
 * owner ruling Q-DESK-511 A, Equoria-xfzxz). Debits the entrant
 * the entryFee, credits SystemAccount[showEscrow], increments the per-show
 * feeEscrow, creates the ShowEntry and writes the entrant's debit ledger row
 * with the balance after it — all in one transaction, so a fee can never be
 * debited without the escrow credit, the entry row and its ledger record.
 *
 * Takes the pre-read `show` snapshot as a parameter; the DB status is
 * re-asserted INSIDE the tx (see the Equoria-8pb6w guard) so a stale snapshot
 * cannot let an entry land on a show the executor has already claimed.
 *
 * `prepareEntry(tx)`, when given, runs after the shared entry rules and before
 * any money moves, and returns extra ShowEntry fields; the conformation entry
 * passes its in-transaction rules here and gets back the presenting groom.
 *
 * Throws an EntryRefusalError (the shared entry rules, Equoria-576c0 B9, or
 * prepareEntry's), `insufficientFunds` or `entryClosed` (mapped to HTTP by
 * the caller).
 *
 * @param {object} input
 * @param {object} input.show
 * @param {number} input.showId
 * @param {number} input.horseId
 * @param {string} input.userId
 * @param {(tx: object) => Promise<{ groomId?: number, groomSnapshot?: object }>} [input.prepareEntry]
 * @param {string} [busyMessage] - the 503 message when the transaction cannot get through
 */
export function enterShowTx(
  { show, showId, horseId, userId, prepareEntry = null },
  busyMessage = 'Show entry service is busy right now, please retry in a moment.',
) {
  return withRetryableTxMapping(
    prisma.$transaction(
      async tx => {
        // Equoria-576c0 B9: the shared entry rules, FIRST — before any money
        // moves — so a refusal leaves the wallet untouched and creates no
        // ShowEntry; INSIDE the tx so the reads are atomic with the entry.
        await checkEntryEligibility(tx, { show, showId, horseId, userId });
        // Lock order (Equoria-qc7cx): the show row BEFORE the horse and the groom, the
        // Parade horse's (holdEntryStaffTx, Equoria-n92w8) or the presenting one
        // prepareEntry locks, as the conformation settlement claims the show
        // and then locks the grooms presenting in it. Taken after the groom, an
        // entry at the close with a groom already presenting in this show held
        // the groom while it waited for the claimed show, and the settlement
        // waited for the groom: a deadlock. This only takes the lock (the mode
        // the status-scoped update below takes); that update still decides
        // whether the show takes entries, so the refusals keep their order.
        // Its window is judged on the clock read here, before the entry can
        // queue on the show: an entry queued before the close and let through
        // while the show is still open is in, as when it queued on that update
        // (Equoria-fzmiy).
        const enteredAt = new Date();
        await tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${showId} FOR NO KEY UPDATE`;
        await holdEntryStaffTx(tx, { show, horseId, userId });
        const extra = prepareEntry ? await prepareEntry(tx) : {};
        if (show.entryFee > 0) {
          const debited = await tx.user.updateMany({
            where: { id: userId, money: { gte: show.entryFee } },
            data: { money: { decrement: show.entryFee } },
          });
          if (debited.count === 0) {
            throw new Error('insufficientFunds');
          }
        }
        // Equoria-8pb6w: atomic entry-window guard. A status-scoped conditional
        // updateMany (increment == entryFee, which is 0 for a free show) BOTH
        // applies the feeEscrow increment AND re-checks status='open' INSIDE the
        // tx, taking a row lock. count===0 => the executor already claimed the
        // show ('open' -> 'executing') between the pre-tx guard and now => throw
        // entryClosed to roll back the fee debit + entry (surfaced as HTTP 409).
        // Free shows (entryFee 0) carry no natural increment, so the increment:0
        // no-op still performs the status-scoped lock + recheck — without it a
        // free entry would silently bypass the guard.
        // Equoria-mwjst: the same predicate re-checks the open/close window.
        //
        // Lock order (Equoria-ifnhc): the show row (locked above) BEFORE the
        // escrow account, as every settlement takes them (its show claim or show
        // row, then the escrow account). Taken after it, an entry landing at the
        // close held the escrow account while it waited for the show the
        // settlement had claimed, and the settlement waited for the escrow
        // account: deadlock.
        const stillOpen = await tx.show.updateMany({
          where: openForEntriesWhere(showId, enteredAt),
          data: { feeEscrow: { increment: show.entryFee } },
        });
        if (stillOpen.count === 0) {
          throw new Error('entryClosed');
        }
        if (show.entryFee > 0) {
          // Equoria-si69u: route the entry fee to SystemAccount[showEscrow]
          // instead of directly to the creator's wallet. At show execute time
          // the accumulated feeEscrow is paid out to the creator IF they
          // still exist; otherwise it's burned via SystemAccount[burn]. This
          // makes account deletion mid-show economically safe — money is
          // never silently lost to a null counterparty.
          //
          // Self-entry (entrant === creator) is still recorded into escrow.
          // Pre-si69u we skipped the round-trip because the same wallet
          // owned both sides of the move; post-si69u the escrow is a
          // DIFFERENT counterparty (SystemAccount), so the self-entry
          // really is a transfer worth recording — the creator paid their
          // own fee into escrow and will get it back at execute time IF
          // they're still around.
          await creditSystemAccount(tx, systemAccountShowEscrow, show.entryFee, {
            category: 'showEntryFeeEscrow',
            description: `Entry fee for show ${showId}`,
            linkedUserId: userId,
            metadata: { showId, horseId },
          });
        }

        // groomId/groomSnapshot: the conformation entry's presenting groom and its
        // scoring fields as entered (absent for ridden; a Json column takes no
        // plain null, so the snapshot is omitted rather than passed as null).
        // Written under the show's lock: the pages of a show's field count on its entry ids
        // rising in the order the entries commit (getShowEntriesPage, Equoria-71g96).
        const entry = await tx.showEntry.create({
          data: {
            showId,
            horseId,
            userId,
            feePaid: show.entryFee,
            groomId: extra.groomId ?? null,
            ...(extra.groomSnapshot ? { groomSnapshot: extra.groomSnapshot } : {}),
          },
        });

        // Equoria-m1wpx: the weekly "enter 3 shows" task counts the show, not the
        // entry: further horses of the same player in this show add nothing.
        await recordWeeklyTaskProgressTx(tx, {
          userId,
          kind: 'enterShows',
          showId,
          at: entry.createdAt,
        });

        // The entrant's own record of the fee, with the balance it left
        // (Equoria-mwjst: both routes write it; before, only one did).
        if (show.entryFee > 0) {
          const after = await tx.user.findUnique({
            where: { id: userId },
            select: { money: true },
          });
          await recordTransaction(
            {
              userId,
              type: 'debit',
              amount: show.entryFee,
              category: 'competitionEntry',
              description: `Entry fee for show ${showId}`,
              balanceAfter: after.money,
              metadata: { horseId, showId, entryId: entry.id },
            },
            tx,
          );
        }
        return entry;
      },
      { timeout: 30000 },
    ),
    { message: busyMessage },
  );
}
