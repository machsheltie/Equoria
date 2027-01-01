/**
 * Rider Controller
 * Handles CRUD and assignment operations for riders.
 *
 * Mirrors groomController.mjs patterns with ownership protection.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { hiredStaffFee } from '../../../constants/staffLevels.mjs';
import { publicStaffRow } from '../../../utils/staffPublicView.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
// Equoria-6p398.14 follow-up: a retired horse (21+, not in foal) is given no new rider.
import { assertHorseTakesNewStaffTx, openStaffFamiliarityTx } from '../../horses/index.mjs';
import { liveHorseAgeYears } from '../../../utils/horseAge.mjs';
import { minActiveAgeYears } from '../../../constants/horseAgePolicy.mjs';
import { maxHorsesPerRider, getRiderRosterCap } from '../config/riderConfig.mjs';
import { getStableLevel } from '../../users/index.mjs';
import {
  ensureGrowthProfileTx,
  revealedGrowthView,
} from '../../../services/staffGrowthService.mjs';
import { letRiderGoTx } from '../services/riderUnpaidService.mjs';
import { staffAssignRefusal } from '../../../errors/staffAssignRefusalCodes.mjs';

/**
 * Build an error the assignment catch blocks turn into a specific HTTP status.
 * Mirrors the inventory controller's helper: `status` is the numeric code the
 * local catch reads (retryableTransaction.mjs documents the three idioms).
 *
 * @param {number} status
 * @param {string} message
 */
function httpError(status, message, code = null) {
  const error = new Error(message);
  error.status = status;
  if (code) {
    error.code = code;
  }
  return error;
}

/** Machine-readable codes for a refused rider assignment; for branching, never shown. */
export const riderAssignRefusal = Object.freeze({
  horseTooYoung: 'horseTooYoung',
  riderAtCapacity: 'riderAtCapacity',
});

/**
 * Message for a request that names a horse the caller no longer owns.
 * Same wording as the inventory controller's ownership guard — a former owner
 * acting on a sold horse gets one consistent, honest answer across the app.
 */
const horseNotYours = 'That horse is no longer yours. Please reload your stable.';

/**
 * Message for a request that names an assignment which is no longer the
 * horse's current one (already unassigned, or superseded by a replacement).
 * Rejecting is the only honest outcome: the requested end state already holds,
 * and continuing would clear a rider this request never chose.
 */
const assignmentNotCurrent =
  'That rider assignment is no longer active. Please reload your stable.';

/**
 * GET /api/riders/roster-cap
 * How many riders this player may hold (2-6 by stable level): the same number the hire
 * path enforces, so the riders page never draws a different count (Equoria-3lejp).
 */
export async function getRiderRosterLimit(req, res) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { level: true },
    });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found', data: null });
    }
    const stableLevel = getStableLevel(user);
    const activeRiders = await prisma.rider.count({
      where: { userId: req.user.id, retired: false },
    });
    res.status(200).json({
      success: true,
      message: 'Rider roster limit retrieved',
      data: { rosterCap: getRiderRosterCap(stableLevel), stableLevel, activeRiders },
    });
  } catch (error) {
    logger.error(`[riderController] getRiderRosterLimit error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to get the rider limit', data: null });
  }
}

/**
 * GET /api/riders/user/:userId
 * Returns all active riders for the authenticated user.
 */
export async function getUserRiders(req, res) {
  try {
    const userId = req.user.id;
    const riders = await prisma.rider.findMany({
      where: { userId, retired: false },
      include: {
        assignments: {
          where: { isActive: true },
          select: { id: true, horseId: true, startDate: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    // Equoria-no441: allow-listed fields plus authored labels, never the whole row.
    const formatted = riders.map(r =>
      publicStaffRow('rider', {
        ...r,
        // Equoria-nawn5, owner ruling q226: what this rider costs a week is its star
        // level's price.
        weeklyRate: hiredStaffFee(r),
        name: `${r.firstName} ${r.lastName}`,
        assignedHorseId: r.assignments[0]?.horseId ?? null,
        // No hire date: hired by an older server during a deploy (Equoria-cs5sh.3).
        hiredDate: (r.hiredAt ?? r.createdAt).toISOString(),
        totalCompetitions: r.totalCompetitions,
        totalWins: r.totalWins,
      }),
    );

    res.status(200).json({
      success: true,
      message: 'Riders retrieved successfully',
      data: formatted,
    });
  } catch (error) {
    logger.error(`[riderController] getUserRiders error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to get riders', data: null });
  }
}

/**
 * GET /api/riders/assignments
 * Returns all active rider assignments for the authenticated user.
 */
export async function getRiderAssignments(req, res) {
  try {
    const userId = req.user.id;
    const assignments = await prisma.riderAssignment.findMany({
      where: { userId, isActive: true },
      include: {
        rider: { select: { id: true, firstName: true, lastName: true, starLevel: true } },
        horse: { select: { id: true, name: true } },
      },
      orderBy: { startDate: 'desc' },
    });

    const formatted = assignments.map(a => ({
      id: a.id,
      riderId: a.riderId,
      horseId: a.horseId,
      horseName: a.horse.name,
      riderName: `${a.rider.firstName} ${a.rider.lastName}`,
      // Equoria-nawn5: the horse page's Care Team shows the rider's star level.
      riderStarLevel: a.rider.starLevel,
      startDate: a.startDate,
      isActive: a.isActive,
    }));

    res.status(200).json({
      success: true,
      message: 'Rider assignments retrieved successfully',
      data: formatted,
    });
  } catch (error) {
    logger.error(`[riderController] getRiderAssignments error: ${error.message}`);
    res
      .status(500)
      .json({ success: false, message: 'Failed to get rider assignments', data: null });
  }
}

/**
 * POST /api/riders/assignments
 * Assign a rider to a horse.
 * Body: { riderId, horseId, notes? }
 */
export async function assignRider(req, res) {
  const userId = req.user.id;
  const { riderId, horseId, notes } = req.body;
  try {
    // Equoria-6p398.6 (finding 6): the rider row and the assignment rows are ONE
    // state change. They commit together, in the project's lock order — User, Horse,
    // then staff rows — and the horse lock re-asserts CURRENT
    // ownership so a horse sold between this request's reads and its writes can
    // never be handed the former owner's rider.
    const assignment = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        // Equoria-2eho9: the lock the new row's foreign key takes, taken before the horse and
        // the rider. The undo of a time-back holds its Owner's account and then wants the riders.
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR KEY SHARE`;

        // Verify rider belongs to user
        const rider = await tx.rider.findFirst({ where: { id: riderId, userId } });
        if (!rider) {
          throw httpError(404, 'Rider not found');
        }

        // Equoria-oey96.24: retired riders cannot be assigned (PRD-05 §2.3). A
        // retired rider the player owns IS found, so reject with a distinct 400
        // (a business-rule rejection, matching the sibling "already assigned to
        // a horse" 400 below) rather than folding it into the 404 not-found
        // path — "not found" would be a misleading message for a rider the
        // player owns. The UI already hides retired riders (getUserRiders
        // filters retired:false); this is the assign-endpoint boundary
        // enforcement so a direct API call cannot bypass the display filter.
        if (rider.retired) {
          throw httpError(400, 'Cannot assign a retired rider', staffAssignRefusal.staffRetired);
        }

        // Verify horse belongs to user
        const horse = await tx.horse.findFirst({
          where: { id: horseId, userId },
          select: { id: true },
        });
        if (!horse) {
          throw httpError(404, 'Horse not found');
        }

        // Owner ruling 2026-10-23: a retired horse (21+, not in foal) takes no new
        // rider — 400 'horseRetired'. This locks the HORSE row first (lock order),
        // so the nightly birthday release cannot slip between check and assign.
        await assertHorseTakesNewStaffTx(tx, horseId);

        // HORSE row before staff. The RiderAssignment row is the one record of who rides
        // the horse (the Horse.rider JSON copy is gone, Equoria-97se). The
        // `userId` predicate on the locked read is the authoritative ownership
        // check — no row means the horse changed hands after the read above, and
        // the whole assignment rolls back rather than writing a rider onto a
        // stranger's horse.
        const claimed = await tx.$queryRaw`
          SELECT "id", "name", "age", "dateOfBirth" FROM "horses"
          WHERE "id" = ${horseId} AND "userId" = ${userId} FOR UPDATE`;
        if (claimed.length !== 1) {
          throw httpError(409, horseNotYours);
        }
        // A horse is ridden from 3, the age it can enter shows (Equoria-y2ksc). Read
        // on the locked row, at its live age (a third birthday counts at once).
        if (liveHorseAgeYears(claimed[0]) < minActiveAgeYears) {
          throw httpError(
            400,
            `${claimed[0].name} is too young for a rider. Horses are ridden from age ${minActiveAgeYears}.`,
            riderAssignRefusal.horseTooYoung,
          );
        }

        // Equoria-j8s5c: then LOCK the rider row (a real write, as the trainer
        // flow does) BEFORE the "already assigned" read, so a concurrent assign
        // of this same rider to ANOTHER horse waits here and then sees this
        // assignment. Without it both read "not assigned" and the rider went
        // active on two horses. Horse before staff keeps the lock order.
        // Equoria-r9u5k: the lock is a guarded write that re-checks `retired`,
        // so a rider the weekly job retired after the read above is refused.
        // Equoria-jj38m: and the player, so a rider let go meanwhile is refused too.
        const lockedRider = await tx.rider.updateMany({
          where: { id: riderId, userId, retired: false },
          data: { updatedAt: new Date() },
        });
        if (lockedRider.count !== 1) {
          const stillHeld = await tx.rider.findFirst({
            where: { id: riderId, userId },
            select: { id: true },
          });
          throw stillHeld
            ? httpError(400, 'Cannot assign a retired rider', staffAssignRefusal.staffRetired)
            : httpError(404, 'Rider not found');
        }

        // One rider rides up to twenty horses (owner ruling 2026-10-28, q254,
        // Equoria-r2wix; old contract: one). Counted under the rider lock above, so
        // two assigns cannot both take the last place.
        const ridden = await tx.riderAssignment.findMany({
          where: { riderId, isActive: true },
          select: { horseId: true },
        });
        if (ridden.some(a => a.horseId === horseId)) {
          throw httpError(
            400,
            'Rider is already assigned to this horse.',
            staffAssignRefusal.alreadyOnHorse,
          );
        }
        if (ridden.length >= maxHorsesPerRider) {
          const full = httpError(
            400,
            `${rider.firstName} ${rider.lastName} already rides ${maxHorsesPerRider} horses. Unassign one first.`,
            riderAssignRefusal.riderAtCapacity,
          );
          full.maxAllowed = maxHorsesPerRider;
          throw full;
        }

        // Staff rows after the horse: deactivate any existing active rider on this horse.
        await tx.riderAssignment.updateMany({
          where: { horseId, isActive: true },
          data: { isActive: false },
        });

        const created = await tx.riderAssignment.create({
          data: { riderId, horseId, userId, notes, isActive: true },
        });
        // Equoria-40uae: the horse's familiarity with this rider, kept across
        // assignments (a returning rider resumes it; no start bonus again).
        await openStaffFamiliarityTx(tx, { kind: 'rider', horseId, staffId: riderId });
        return created;
      }),
      { message: 'Rider assignments are busy right now, please retry in a moment.' },
    );

    logger.info(
      `[riderController] Rider ${riderId} assigned to horse ${horseId} by user ${userId}`,
    );

    res.status(201).json({
      success: true,
      message: 'Rider assigned successfully',
      data: assignment,
    });
  } catch (error) {
    if (typeof error?.status === 'number') {
      return res.status(error.status).json({
        success: false,
        message: error.message,
        // A machine-readable refusal code when the error carries one ('horseRetired').
        ...(error.code ? { code: error.code } : {}),
        // A full rider's refusal names the limit, so the page says the right number.
        data: error.maxAllowed ? { maxAllowed: error.maxAllowed } : null,
      });
    }
    logger.error(`[riderController] assignRider error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to assign rider', data: null });
  }
}

/**
 * DELETE /api/riders/assignments/:id
 * Remove (deactivate) a rider assignment.
 */
export async function deleteRiderAssignment(req, res) {
  const userId = req.user.id;
  const assignmentId = parseInt(req.params.id, 10);
  try {
    // Equoria-6p398.6 (finding 6): owning the ASSIGNMENT ROW is not authority
    // over the HORSE. The pre-fix endpoint authorized on the row's stored
    // `userId`, accepted an inactive row, and acted on the horse by id with no
    // ownership predicate — so a previous owner (or the same owner's superseded
    // assignment) could end the rider that is currently on the horse. Both
    // facts are now re-proved inside one transaction, in the project's lock
    // order (Horse row, then staff rows):
    //   - the horse must still belong to the caller, and
    //   - this assignment must still be the ACTIVE one.
    // Either predicate failing rolls the transaction back.
    await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        const assignment = await tx.riderAssignment.findFirst({
          where: { id: assignmentId, userId },
          select: { id: true, horseId: true, isActive: true },
        });
        if (!assignment) {
          throw httpError(404, 'Assignment not found');
        }
        // Cheap pre-check so stale-delete spam is rejected without taking an
        // exclusive lock on the horse row and rolling it back. It is NOT the
        // authority — the guarded UPDATE below is, and it re-proves this under
        // a concurrent writer.
        if (!assignment.isActive) {
          throw httpError(409, assignmentNotCurrent);
        }

        // Lock the horse row, but only a horse still owned by the caller.
        const locked = await tx.$queryRaw`
          SELECT "id" FROM "horses" WHERE "id" = ${assignment.horseId} AND "userId" = ${userId} FOR UPDATE`;
        if (locked.length !== 1) {
          throw httpError(409, horseNotYours);
        }

        const deactivated = await tx.riderAssignment.updateMany({
          where: { id: assignmentId, userId, horseId: assignment.horseId, isActive: true },
          data: { isActive: false },
        });
        if (deactivated.count !== 1) {
          throw httpError(409, assignmentNotCurrent);
        }
      }),
      { message: 'Rider assignments are busy right now, please retry in a moment.' },
    );

    logger.info(`[riderController] Assignment ${assignmentId} deactivated by user ${userId}`);

    res.status(200).json({ success: true, message: 'Rider unassigned successfully', data: null });
  } catch (error) {
    if (typeof error?.status === 'number') {
      return res.status(error.status).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[riderController] deleteRiderAssignment error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to unassign rider', data: null });
  }
}

/**
 * GET /api/riders/:id/discovery
 * The rider's discovery profile (owner rulings 2026-10-28, q160; Equoria-xlw03): its
 * level, personality, and ONLY the hidden items its level has revealed, as authored
 * labels. A Rookie shows its personality only; each level-up reveals 3; Expert all.
 */
export async function getRiderDiscovery(req, res) {
  try {
    const userId = req.user.id;
    const riderId = parseInt(req.params.id, 10);

    const rider = await prisma.rider.findFirst({
      where: { id: riderId, userId },
      select: { id: true, starLevel: true, personality: true },
    });
    if (!rider) {
      return res.status(404).json({ success: false, message: 'Rider not found' });
    }

    // A rider hired before growth existed gets its profile now, with as many items
    // revealed as its level shows.
    await withRetryableTxMapping(
      prisma.$transaction(tx => ensureGrowthProfileTx(tx, 'rider', riderId)),
      { message: 'Riders are busy right now, please retry in a moment.' },
    );
    const growth = await revealedGrowthView(prisma, 'rider', rider);

    res.status(200).json({
      success: true,
      message: 'Rider discovery data retrieved',
      data: { riderId, ...growth },
    });
  } catch (error) {
    logger.error(`[riderController] getRiderDiscovery error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to get rider discovery', data: null });
  }
}

/**
 * DELETE /api/riders/:id/dismiss
 * Dismiss a rider from the user's stable. The rider returns to the riders-for-hire pool
 * at its current level with its reveals intact (owner ruling 2026-10-28, q177). A week the
 * player did not pay stays theirs if they hire the rider back (letRiderGoTx).
 */
export async function dismissRider(req, res) {
  const userId = req.user.id;
  const riderId = parseInt(req.params.id, 10);
  try {
    // Refused before any lock: a player cannot hold up another player's rider.
    const held = await prisma.rider.findFirst({
      where: { id: riderId, userId },
      select: { id: true },
    });
    // Equoria-6p398.6 (finding 6): the assignments end and the rider leaves in one transaction.
    const outcome = held
      ? await withRetryableTxMapping(
          prisma.$transaction(tx => letRiderGoTx(tx, { riderId, userId })),
          { message: 'Rider assignments are busy right now, please retry in a moment.' },
        )
      : 'notFound';
    if (outcome === 'notFound') {
      throw httpError(404, 'Rider not found');
    }
    if (outcome === 'retired') {
      throw httpError(400, 'That rider has already retired');
    }

    logger.info(`[riderController] Rider ${riderId} dismissed by user ${userId}`);

    res.status(200).json({ success: true, message: 'Rider dismissed successfully', data: null });
  } catch (error) {
    if (typeof error?.status === 'number') {
      return res.status(error.status).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[riderController] dismissRider error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to dismiss rider', data: null });
  }
}
