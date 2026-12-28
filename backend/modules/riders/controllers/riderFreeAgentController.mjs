/**
 * Riders-for-hire pool: list and hire (owner ruling 2026-10-28, q177; Equoria-xlw03).
 *
 * GET  /api/riders/free-agents        new riders, and riders let go at their current level;
 *                                     Expert first; optional level, personality, limit, offset
 * POST /api/riders/free-agents/hire   { riderId } — one week at the rider's level's price
 *
 * The pool predicate and the list projection live in riderFreeAgentPool.mjs. A hire is
 * the marketplace hire's money path (debit + burn, ledger row, this pay week paid) on an
 * existing rider row, claimed under that row's lock with a guarded update on the pool
 * predicate, so two players cannot both get the same rider. The weekly retirement notice
 * locks the same row first (riderRetirementService.mjs). A rider another player has just
 * hired is refused as that and nothing more (Equoria-cs5sh.7); every other refusal is the
 * one plain "not available" answer, never a reason (Equoria-cs5sh.2).
 * Hiring a rider nobody ever hired puts a new one in its place, in the same transaction
 * (Equoria-cs5sh.4).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import {
  recordTransactionTx,
  debitMoneyOrThrow,
  InsufficientFundsError,
  systemAccountBurn,
} from '../../economy/index.mjs';
import { getRiderRosterCap } from '../config/riderConfig.mjs';
import { getStableLevel } from '../../users/index.mjs';
import { RosterCapExceededError } from '../../../errors/index.mjs';
import { staffHireRefusal } from '../../../errors/staffHireRefusalCodes.mjs';
import { hiredStaffFee } from '../../../constants/staffLevels.mjs';
import { readKeysetParams } from '../../../utils/paginationHelper.mjs';
import { getRiderPayWeekStart, riderPayWeekKey } from '../services/riderPayWeek.mjs';
import { listFreeAgentRiders, riderFreeAgentWhere } from '../services/riderFreeAgentPool.mjs';
import { createNewcomerTx } from '../services/riderPoolNewcomers.mjs';
import { riderDebtOnHireTx } from '../services/riderUnpaidService.mjs';
import {
  riderFeeUnpaidNotificationType,
  tellRiderHiredBackTx,
} from '../services/riderUnpaidNotice.mjs';
import { finalizeNotificationAfterCommit } from '../../../utils/notificationService.mjs';

const notAvailableMessage = 'That rider is not available for hire';
const hiredAwayMessage = 'That rider was hired by someone else a moment ago.';
/** How long after a hire "a moment ago" is still true of a list read before it. */
const momentAgoMs = 5 * 60 * 1000;

/**
 * Another player hired this rider a moment ago. Read from the owner and the hire date only,
 * so the answer never depends on, or shows, whether the rider has retired.
 */
async function wasJustHiredAway(riderId, userId) {
  const taken = await prisma.rider.findFirst({
    where: {
      id: riderId,
      AND: [{ userId: { not: null } }, { userId: { not: userId } }],
      hiredAt: { gte: new Date(Date.now() - momentAgoMs) },
    },
    select: { id: true },
  });
  return taken !== null;
}

/** The rider left the pool after the offer was read; the message is player-facing. */
class FreeAgentRiderUnavailableError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'FreeAgentRiderUnavailableError';
    this.status = status;
  }
}

/** GET /api/riders/free-agents */
export async function listFreeAgentRidersHandler(req, res) {
  try {
    // ?limit (20, at most 100) and ?offset (or the older ?page); the route checks the filters.
    const { limit, skip } = readKeysetParams(req.query);
    const { level, personality } = req.query;
    const { riders, total } = await listFreeAgentRiders(prisma, {
      limit,
      skip,
      level,
      personality,
    });
    res.status(200).json({
      success: true,
      message: `Retrieved ${riders.length} riders available for hire`,
      data: {
        riders,
        total,
        pagination: { total, limit, offset: skip, hasMore: skip + limit < total },
      },
    });
  } catch (error) {
    logger.error(`[riderFreeAgentController] Error listing free agents: ${error.message}`);
    res
      .status(500)
      .json({ success: false, message: 'Failed to retrieve riders for hire', data: null });
  }
}

/** POST /api/riders/free-agents/hire */
export async function hireFreeAgentRider(req, res) {
  const userId = req.user.id;
  const riderId = Number.parseInt(req.body?.riderId, 10);
  try {
    const offer = await prisma.rider.findFirst({
      where: { id: riderId, ...riderFreeAgentWhere },
      select: { id: true, firstName: true, lastName: true, starLevel: true },
    });
    if (!offer) {
      if (await wasJustHiredAway(riderId, userId)) {
        return res.status(409).json({ success: false, message: hiredAwayMessage, data: null });
      }
      return res.status(404).json({ success: false, message: notAvailableMessage, data: null });
    }
    // One week at the rider's CURRENT level's price, as any hire (q226, q177).
    const hiringCost = hiredStaffFee(offer);
    const riderName = `${offer.firstName} ${offer.lastName}`;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { money: true, level: true },
    });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found', data: null });
    }
    const rosterCap = getRiderRosterCap(getStableLevel(user));

    let result;
    try {
      result = await withRetryableTxMapping(
        prisma.$transaction(async tx => {
          // Lock order (riderUnpaidService.mjs): the player and the burn account, then the rider.
          const moneyAfter = await debitMoneyOrThrow(tx, {
            userId,
            amount: hiringCost,
            systemAccount: systemAccountBurn,
            category: 'riderHireBurn',
            description: `Rider hire fee — ${riderName}`,
            metadata: { riderId, freeAgent: true },
          });
          // Lock the rider, THEN claim it in a second statement: the pool predicate also
          // reads another table, and a claim that itself waited for the lock would still
          // see that table as it was before the wait.
          const [locked] = await tx.$queryRaw`
            SELECT "userId", "hiredAt", "personality"
            FROM "riders" WHERE "id" = ${riderId} FOR UPDATE`;
          // One instant for the hire date and the pay week it pays for (Equoria-cs5sh.3).
          const hiredAt = new Date();
          const claimed = await tx.rider.updateMany({
            where: { id: riderId, ...riderFreeAgentWhere },
            data: { userId, hiredAt, freeAgentSince: null, feeUnpaidSince: null },
          });
          if (claimed.count !== 1) {
            throw locked?.userId && locked.userId !== userId
              ? new FreeAgentRiderUnavailableError(409, hiredAwayMessage)
              : new FreeAgentRiderUnavailableError(404, notAvailableMessage);
          }
          const rosterCount = await tx.rider.count({ where: { userId, retired: false } });
          if (rosterCount > rosterCap) {
            throw new RosterCapExceededError(
              `You have reached your rider roster cap of ${rosterCap}. Dismiss a rider or raise your stable level before hiring another.`,
            );
          }
          // The hidden retirement age was rolled when the rider was first hired and stays
          // with the row; only the retirement services touch it (Equoria-or2ua).
          // The hire charge is this pay week's pay (q111), as for a marketplace hire. A
          // rider let go earlier this same week already has this week's 'paid' row (one
          // per rider per week, a partial unique index), which equally stops the Monday
          // pass charging the week twice, so none is added.
          const payWeekStart = getRiderPayWeekStart(hiredAt);
          const weekKey = riderPayWeekKey(payWeekStart);
          const paidThisWeek = await tx.riderSalaryPayment.findFirst({
            where: { riderId, weekKey, status: 'paid' },
            select: { id: true },
          });
          if (!paidThisWeek) {
            await tx.riderSalaryPayment.create({
              // Dated with the hire itself: the row's own default is the database's clock.
              data: {
                riderId,
                userId,
                amount: hiringCost,
                weekKey,
                paymentDate: hiredAt,
                status: 'paid',
              },
            });
          }
          // A player hiring back a rider they still owe cannot ride it until Pay Rider takes
          // the debt (q142, Equoria-tpxbu).
          const feeUnpaidSince = await riderDebtOnHireTx(tx, { riderId, userId, payWeekStart });
          let unpaidNotice = null;
          if (feeUnpaidSince) {
            await tx.rider.update({ where: { id: riderId }, data: { feeUnpaidSince } });
            const owed = { riderId, userId, unpaidSince: feeUnpaidSince };
            unpaidNotice = await tellRiderHiredBackTx(tx, owed);
          }
          await recordTransactionTx(tx, {
            userId,
            type: 'debit',
            amount: hiringCost,
            category: 'riderHire',
            description: `Hired rider ${riderName}`,
            metadata: { riderId, freeAgent: true },
          });
          // A rider nobody had hired before is replaced by a new one like it. Read from the
          // locked row: the claim has set hiredAt since, and the offer may be out of date.
          // Last, and only inserts: it takes no lock another player could be holding.
          if (locked.hiredAt === null) {
            await createNewcomerTx(tx, { personality: locked.personality });
          }
          return { moneyAfter, unpaidNotice };
        }),
        { message: 'The riders for hire are busy right now, please retry in a moment.' },
      );
    } catch (txErr) {
      if (txErr instanceof FreeAgentRiderUnavailableError) {
        return res
          .status(txErr.status)
          .json({ success: false, message: txErr.message, data: null });
      }
      if (txErr instanceof RosterCapExceededError) {
        return res.status(400).json({
          success: false,
          code: staffHireRefusal.rosterCapReached,
          message: txErr.message,
          data: { maxAllowed: rosterCap },
        });
      }
      if (txErr instanceof InsufficientFundsError) {
        return res.status(400).json({
          success: false,
          code: staffHireRefusal.insufficientFunds,
          message: `Insufficient funds. Hiring costs ${hiringCost.toLocaleString('en-US')} EQ (one week upfront)`,
          data: { required: hiringCost },
        });
      }
      throw txErr;
    }

    if (result.unpaidNotice) {
      finalizeNotificationAfterCommit(userId, riderFeeUnpaidNotificationType, result.unpaidNotice);
    }
    logger.info(`[riderFreeAgentController] User ${userId} hired rider ${riderId} from the pool`);
    return res.status(201).json({
      success: true,
      message: `Hired ${riderName}`,
      data: {
        rider: { id: riderId, name: riderName, starLevel: offer.starLevel },
        cost: hiringCost,
        remainingMoney: result.moneyAfter,
      },
    });
  } catch (error) {
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[riderFreeAgentController] Error hiring free agent: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Failed to hire rider', data: null });
  }
}
