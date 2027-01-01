/**
 * Stud bookings (Equoria-q4uem.9).
 *
 * Owner rulings (Stacey):
 *   2026-10-12  Breeding a mare to ANOTHER player's stallion charges that
 *               stallion's player-set studFee, paid by the mare owner to the
 *               stallion owner. Breeding a pair you own is free. The game never
 *               derives a fee.
 *   2026-10-15  Public Stud completes automatically. S1 the fee shown at
 *               confirm is a contract (a changed fee answers 409 with the new
 *               fee). S2 no limit on how often a stallion is bred. S3 the foal
 *               belongs to the mare's owner at birth. S4 a fee of 0 is a free
 *               stud. S5 notify the stallion owner of a public booking.
 *   2026-10-16  S-Q4 a mare with a pending private request may not be bred
 *               elsewhere. S-Q7 one BreedingRecord per breeding records the
 *               breeding and the stud fee paid.
 *
 * Money correctness (design ws9 v4 §3):
 *   - Every failure after the snapshot read THROWS: a value returned from the
 *     $transaction callback commits, and the debit and credit happen before the
 *     horse pins, so a return there would mint or burn coin.
 *   - User rows first, ascending id (the repository lock ruling), then horse
 *     rows in ascending id, then the BreedingRecord insert. All writes are
 *     inline in this file. Both owners' rows, also when the fee is 0: the record
 *     and the notice refer to the stallion's owner (Equoria-f2kol).
 *   - The booking's one time is read once both horses are held, so a booking
 *     that waited past Eastern midnight begins on the new day (Equoria-a7fvr).
 *   - The fee moves through transferUserMoneyOrThrow (Equoria-e7tgc.3): a
 *     guarded debit (money >= fee), the credit and both ledger rows on this
 *     transaction.
 *   - The sire pin re-proves the listing at commit (owner, Public Stud, fee,
 *     color), so an unlist, reprice, new shade or sale that lands mid-request rolls everything
 *     back and the fee only ever reaches the stallion's owner at commit.
 *   - The dam claim (inFoalSinceDate IS NULL, owner pinned) is the idempotency
 *     point: a double submit's loser matches 0 rows and its money rolls back.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { lockWeeklyTaskPlayerTx, recordWeeklyTaskProgressTx } from '../../events/index.mjs';
import { gestationDays } from '../../../constants/time.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import {
  withRetryableTxMapping,
  RetryableTransactionError,
} from '../../../utils/retryableTransaction.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';
import {
  validateBreedingPair,
  heldPairRefusal,
  holdBreedingPairTx,
  pregnancyClaimData,
  breedingDayFeedingsTx,
  pendingRequestMessage,
} from '../../horses/index.mjs';
import {
  InsufficientFundsError,
  TransferPayeeNotFoundError,
  transferUserMoneyOrThrow,
} from '../../economy/index.mjs';
import {
  publicStud,
  busyMessage,
  stallionUnavailable,
  mareNotFound,
  BookingRefusal,
  ClaimLost,
  feeOf,
  feePredicate,
  feeChanged,
  colorOf,
  colorPredicate,
  looksAsShown,
  colorChanged,
  assertNeverRepaintedTx,
  resolveLostClaim,
} from '../services/studBookingShared.mjs';

/**
 * POST /api/v1/studs/:sireId/bookings
 * Body: { damId: int >= 1, expectedStudFee: int >= 0, color?: string | null }
 * `color` is the one the page showed (Q-DESK-1281): another by now is refused, free.
 * Book the caller's mare to another player's PUBLIC stud.
 */
export async function bookPublicStud(req, res) {
  const requesterId = req.user.id;
  const sireId = Number(req.params.sireId);
  const damId = Number(req.body.damId);
  const expectedStudFee = Number(req.body.expectedStudFee);
  const shownColor = req.body.color;
  let stallionOwnerId = null;
  let color = null;

  try {
    const result = await withRetryableTxMapping(
      prisma.$transaction(
        async tx => {
          // ── Snapshot reads (every value is re-proved by a guarded write) ──
          const dam = await tx.horse.findUnique({ where: { id: damId } });
          if (!dam || dam.userId !== requesterId) {
            throw new BookingRefusal(404, mareNotFound);
          }
          const sire = await tx.horse.findUnique({
            where: { id: sireId },
            include: { birthShade: { select: { horseId: true } } },
          });
          if (!sire || sire.studStatus !== publicStud || !sire.userId) {
            throw new BookingRefusal(404, stallionUnavailable);
          }
          if (sire.userId === requesterId) {
            throw new BookingRefusal(400, {
              success: false,
              code: 'ownStallion',
              message: 'This is your own stallion. Breed your mare to him free from his page.',
            });
          }
          const fee = feeOf(sire);
          if (fee !== expectedStudFee) {
            throw feeChanged(fee);
          }
          if (!looksAsShown(shownColor, sire)) {
            throw colorChanged();
          }
          color = colorOf(sire);
          stallionOwnerId = sire.userId;

          const verdict = await validateBreedingPair({ sire, dam, client: tx });
          if (!verdict.ok) {
            throw new BookingRefusal(verdict.status, { success: false, message: verdict.message });
          }

          const [mareOwner, stallionOwner] = await Promise.all([
            tx.user.findUnique({ where: { id: requesterId }, select: { username: true } }),
            tx.user.findUnique({ where: { id: stallionOwnerId }, select: { username: true } }),
          ]);

          // ── Money: User rows first (the helper locks them in ascending id) ──
          if (!(fee > 0)) {
            // A free booking moves no money, but both owners are still locked before the horses,
            // ascending id: the weekly task recorder below takes the mare's owner
            // (Equoria-m1wpx), and the record and the notice check that the stallion's owner is
            // there (FOR KEY SHARE, Equoria-f2kol).
            const lockMareOwner = () => lockWeeklyTaskPlayerTx(tx, requesterId);
            const lockStallionOwner = () =>
              tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${stallionOwnerId} FOR KEY SHARE`;
            if (stallionOwnerId < requesterId) {
              await lockStallionOwner();
              await lockMareOwner();
            } else {
              await lockMareOwner();
              await lockStallionOwner();
            }
          } else {
            try {
              await transferUserMoneyOrThrow(tx, {
                fromUserId: requesterId,
                toUserId: stallionOwnerId,
                amount: fee,
                debitCategory: 'studFeePaid',
                creditCategory: 'studFeeReceived',
                debitDescription: `Stud fee: ${dam.name} to ${sire.name}`,
                creditDescription: `Stud fee: ${sire.name} covered ${dam.name}`,
                metadata: { damId, sireId },
              });
            } catch (error) {
              if (error instanceof TransferPayeeNotFoundError) {
                throw new BookingRefusal(409, {
                  success: false,
                  code: 'studOwnerUnavailable',
                  message: "The stallion's owner can't take bookings right now.",
                });
              }
              if (!(error instanceof InsufficientFundsError)) {
                throw error;
              }
              // Review M-d: a booking that queued behind another breeding of
              // this mare (a double submit) can find the money already spent.
              // A fresh read (it sees that breeding's commit) says which loss
              // it really is: the mare, not the money.
              const current = await tx.horse.findUnique({
                where: { id: damId },
                select: { userId: true, inFoalSinceDate: true },
              });
              if (!current || current.userId !== requesterId || current.inFoalSinceDate) {
                throw new ClaimLost('DAM');
              }
              throw new BookingRefusal(400, {
                success: false,
                code: 'insufficientFunds',
                message: `You need ${fee.toLocaleString('en-US')} EQ to pay this stud fee.`,
              });
            }
          }

          // ── Horses second, ascending id ──
          // Equoria-a7fvr: both horses held, then the one time this breeding is dated by.
          const now = await holdBreedingPairTx(tx, { sireId, damId });
          // Equoria-kwdrn: a feed she had earlier today is the first of her 7 days.
          const feedings = await breedingDayFeedingsTx(tx, damId, now);
          const pinSire = async () => {
            const pinned = await tx.horse.updateMany({
              where: {
                id: sireId,
                userId: stallionOwnerId,
                studStatus: publicStud,
                ...feePredicate(fee),
                ...colorPredicate(color),
              },
              data: { studFee: fee },
            });
            if (pinned.count !== 1) {
              throw new ClaimLost('SIRE');
            }
          };
          const claimDam = async () => {
            const claimed = await tx.horse.updateMany({
              where: { id: damId, userId: requesterId, inFoalSinceDate: null },
              data: pregnancyClaimData({ sireId, now, feedings }),
            });
            if (claimed.count !== 1) {
              throw new ClaimLost('DAM');
            }
          };
          if (sireId < damId) {
            await pinSire();
            await claimDam();
          } else {
            await claimDam();
            await pinSire();
          }
          if (shownColor === undefined) {
            await assertNeverRepaintedTx(tx, sireId);
          }

          // Equoria-wa1ze: staff may have changed an age, or midnight passed, since the check above.
          const refusal = await heldPairRefusal(tx, { sireId, damId, now });
          if (refusal) {
            throw new BookingRefusal(refusal.status, {
              success: false,
              message: refusal.message,
            });
          }

          // Owner ruling S-Q4: with the dam row held, a fresh read sees any
          // committed PENDING private request for her.
          const pending = await tx.breedingRecord.findFirst({
            where: { damId, status: 'PENDING' },
            select: { id: true },
          });
          if (pending) {
            throw new BookingRefusal(409, {
              success: false,
              code: 'mareHasPendingRequest',
              message: pendingRequestMessage(dam.name),
            });
          }

          // ── Last claim write: the record of this breeding (S-Q7) ──
          const record = await tx.breedingRecord.create({
            data: {
              kind: 'publicStud',
              status: 'COMPLETED',
              fee,
              sireId,
              damId,
              mareOwnerId: requesterId,
              stallionOwnerId,
              sireName: sire.name,
              damName: dam.name,
              mareOwnerName: mareOwner?.username ?? '',
              stallionOwnerName: stallionOwner?.username ?? '',
              resolvedAt: now,
            },
          });
          // Equoria-m1wpx: the weekly "breed a mare" task counts the mare's owner (who booked).
          await recordWeeklyTaskProgressTx(tx, {
            userId: requesterId,
            kind: 'breedMare',
            damId,
            at: now,
          });

          const notification = {
            userId: stallionOwnerId,
            type: 'studBooked',
            payload: {
              recordId: record.id,
              sireId,
              sireName: sire.name,
              damName: dam.name,
              mareOwnerName: mareOwner?.username ?? '',
              fee,
            },
          };
          await createNotificationTx(
            tx,
            notification.userId,
            notification.type,
            notification.payload,
          );

          const balance = await tx.user.findUnique({
            where: { id: requesterId },
            select: { money: true },
          });
          return {
            record,
            fee,
            bredAt: now,
            damName: dam.name,
            stallionOwnerName: stallionOwner?.username ?? '',
            newBalance: Number(balance.money),
            notification,
          };
        },
        { timeout: 30000 },
      ),
      { message: busyMessage },
    );

    finalizeNotificationAfterCommit(
      result.notification.userId,
      result.notification.type,
      result.notification.payload,
    );

    const foalDueDate = startOfGameDayIndex(gameDayIndex(result.bredAt) + gestationDays);
    logger.info(
      `[studBooking] dam ${damId} booked to public stud ${sireId}; fee ${result.fee}; record ${result.record.id}`,
    );
    return res.status(200).json({
      success: true,
      message: `${result.damName} is now in foal. The foal will be born in 7 days.`,
      data: {
        pregnancyStarted: true,
        damId,
        sireId,
        foalDueDate: foalDueDate.toISOString(),
        studFeePaid: result.fee,
        newBalance: result.newBalance,
        recordId: result.record.id,
        stallionOwner: { username: result.stallionOwnerName },
      },
    });
  } catch (error) {
    if (error instanceof BookingRefusal) {
      return res.status(error.status).json(error.body);
    }
    if (error instanceof ClaimLost) {
      // Review M-a: this read runs inside the catch, so its own failure must
      // be caught too (Express 4 would leave the request hanging).
      try {
        const [status, body] = await resolveLostClaim(error.which, {
          sireId,
          damId,
          requesterId,
          stallionOwnerId,
          expectedStudFee,
          studStatus: publicStud,
          color,
        });
        return res.status(status).json(body);
      } catch (readError) {
        logger.error(
          `[studBooking] could not resolve a lost ${error.which} claim: ${readError.message}`,
        );
        return res.status(500).json({ success: false, message: 'Internal server error' });
      }
    }
    if (error instanceof RetryableTransactionError) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    logger.error(`[studBooking] bookPublicStud failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Internal server error' });
  }
}
