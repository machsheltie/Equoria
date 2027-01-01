/**
 * Trainer Controller
 * Handles CRUD and assignment operations for trainers.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { hiredStaffFee } from '../../../constants/staffLevels.mjs';
import { publicStaffRow, staffLabels } from '../../../utils/staffPublicView.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { staffAssignRefusal } from '../../../errors/staffAssignRefusalCodes.mjs';
// Equoria-6p398.14 follow-up: a retired horse (21+, not in foal) is given no new trainer.
import { assertHorseTakesNewStaffTx, openStaffFamiliarityTx } from '../../horses/index.mjs';
import { getTrainerRosterCap } from '../config/trainerConfig.mjs';
import { assertHorseOldEnoughForTrainer } from '../services/trainerHorseAgeRule.mjs';

/**
 * Build an error the assignment catch blocks turn into a specific HTTP
 * status. Mirrors riderController.mjs's helper.
 *
 * @param {number} status
 * @param {string} message
 * @param {string|null} [code] - machine-readable refusal code
 */
function httpError(status, message, code = null) {
  const error = new Error(message);
  error.status = status;
  if (code) {
    error.code = code;
  }
  return error;
}

/**
 * GET /api/trainers/user/:userId
 */
export async function getUserTrainers(req, res) {
  try {
    const userId = req.user.id;
    const trainers = await prisma.trainer.findMany({
      where: { userId, retired: false },
      include: {
        assignments: {
          where: { isActive: true },
          select: { id: true, horseId: true, startDate: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    // Equoria-no441: allow-listed fields plus authored labels only.
    const formatted = trainers.map(t =>
      publicStaffRow('trainer', {
        ...t,
        // Equoria-nawn5, owner ruling q226: what one session costs is the trainer's
        // star level's price.
        sessionRate: hiredStaffFee(t),
        name: `${t.firstName} ${t.lastName}`,
        assignedHorseId: t.assignments[0]?.horseId ?? null,
      }),
    );

    res.status(200).json({
      success: true,
      message: 'Trainers retrieved successfully',
      data: formatted,
    });
  } catch (error) {
    logger.error(`[trainerController] getUserTrainers error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to get trainers', data: null });
  }
}

/**
 * GET /api/trainers/roster-cap
 * How many trainers this player may hold (owner rulings 2026-10-28, q222/q245: by the
 * player's level): the same number the hire path enforces, so the trainer page never
 * shows a different limit.
 */
export async function getTrainerRosterLimit(req, res) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { level: true },
    });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found', data: null });
    }
    const playerLevel = Number.isInteger(user.level) && user.level >= 1 ? user.level : 1;
    const activeTrainers = await prisma.trainer.count({
      where: { userId: req.user.id, retired: false },
    });
    res.status(200).json({
      success: true,
      message: 'Trainer roster limit retrieved',
      data: { rosterCap: getTrainerRosterCap(playerLevel), playerLevel, activeTrainers },
    });
  } catch (error) {
    logger.error(`[trainerController] getTrainerRosterLimit error: ${error.message}`);
    res
      .status(500)
      .json({ success: false, message: 'Failed to get the trainer limit', data: null });
  }
}

/**
 * GET /api/trainers/assignments
 */
export async function getTrainerAssignments(req, res) {
  try {
    const userId = req.user.id;
    const assignments = await prisma.trainerAssignment.findMany({
      where: { userId, isActive: true },
      include: {
        trainer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            personality: true,
            starLevel: true,
          },
        },
        horse: { select: { id: true, name: true } },
      },
      orderBy: { startDate: 'desc' },
    });

    const formatted = assignments.map(a => ({
      id: a.id,
      trainerId: a.trainerId,
      horseId: a.horseId,
      horseName: a.horse.name,
      trainerName: `${a.trainer.firstName} ${a.trainer.lastName}`,
      // Equoria-r8a6h: the horse page shows who trains it and the per-session fee.
      trainerPersonality: a.trainer.personality,
      trainerPersonalityLabel: staffLabels('trainer', a.trainer).personalityLabel,
      trainerSessionRate: hiredStaffFee(a.trainer),
      // Equoria-nawn5: the trainer's star level, shown with the name.
      trainerStarLevel: a.trainer.starLevel,
      startDate: a.startDate,
      isActive: a.isActive,
    }));

    res.status(200).json({
      success: true,
      message: 'Trainer assignments retrieved successfully',
      data: formatted,
    });
  } catch (error) {
    logger.error(`[trainerController] getTrainerAssignments error: ${error.message}`);
    res
      .status(500)
      .json({ success: false, message: 'Failed to get trainer assignments', data: null });
  }
}

/**
 * POST /api/trainers/assignments
 * Body: { trainerId, horseId, notes? }
 */
export async function assignTrainer(req, res) {
  const userId = req.user.id;
  const { trainerId, horseId, notes } = req.body;
  try {
    // A trainer trains any number of the player's horses (owner ruling 2026-12-25,
    // chat-1225-trainers, Equoria-sriba; old contract: one). A horse has one trainer,
    // and a trainer and horse are together once. Everything runs in one transaction,
    // locking the account, the horse row and then the trainer row (User -> Horse -> staff):
    //   - the horse lock makes two assigns of one horse take turns, so the second sees
    //     the first's row and either replaces it or is refused as the same pair;
    //   - the trainer lock makes an assign and the trainer leaving take turns
    //     (Equoria-n7mxo), so no horse is left with a trainer who is gone.
    const assignment = await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        // Equoria-2eho9: the lock the new row's foreign key takes, taken before the horse and
        // the trainer. The undo of a time-back holds its Owner's account and then wants the
        // trainers.
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR KEY SHARE`;

        const trainer = await tx.trainer.findFirst({ where: { id: trainerId, userId } });
        if (!trainer) {
          throw httpError(404, 'Trainer not found');
        }

        // Equoria-oey96.24: retired trainers cannot be assigned (PRD-06 §2.3).
        // A retired trainer the player owns IS found, so reject with a
        // distinct 400 (a business-rule rejection, like "already assigned to
        // this horse" below) rather than folding it into the 404 not-found
        // path. The UI already hides retired trainers
        // (getUserTrainers filters retired:false); this is the
        // assign-endpoint boundary enforcement so a direct API call cannot
        // bypass the display-layer filter.
        if (trainer.retired) {
          throw httpError(400, 'Cannot assign a retired trainer', staffAssignRefusal.staffRetired);
        }

        // Equoria-j8s5c: LOCK the owned Horse row (lock order User -> Horse ->
        // staff). Assigning replaces the horse's trainer, so a concurrent assign
        // of a DIFFERENT trainer to this horse must wait here and then see this
        // assignment when it deactivates the horse's active one below; the
        // trainer-row lock alone never serialised two trainers on one horse.
        const [horse] = await tx.$queryRaw`
          SELECT "id", "age", "dateOfBirth" FROM "horses"
          WHERE "id" = ${horseId} AND "userId" = ${userId} FOR UPDATE`;
        if (!horse) {
          throw httpError(404, 'Horse not found');
        }

        // Owner ruling 2026-10-23: a retired horse (21+, not in foal) takes no new
        // trainer — 400 'horseRetired'. The horse row is already locked above.
        await assertHorseTakesNewStaffTx(tx, horseId);
        assertHorseOldEnoughForTrainer(horse);

        // Lock the trainer row (real write — touches `updatedAt`), so a dismissal or
        // retirement of this trainer waits for this assignment and then ends it.
        // Equoria-n7mxo: the write re-checks the player and `retired`, because the
        // trainer may have left since the read above.
        const lockedTrainer = await tx.trainer.updateMany({
          where: { id: trainerId, userId, retired: false },
          data: { updatedAt: new Date() },
        });
        if (lockedTrainer.count !== 1) {
          const stillHeld = await tx.trainer.findFirst({
            where: { id: trainerId, userId },
            select: { id: true },
          });
          throw stillHeld
            ? httpError(400, 'Cannot assign a retired trainer', staffAssignRefusal.staffRetired)
            : httpError(404, 'Trainer not found');
        }

        // The same pair again writes nothing: the running assignment keeps its row and
        // its start day.
        const samePair = await tx.trainerAssignment.findFirst({
          where: { trainerId, horseId, isActive: true },
          select: { id: true },
        });
        if (samePair) {
          throw httpError(
            400,
            'This trainer is already assigned to this horse.',
            staffAssignRefusal.alreadyOnHorse,
          );
        }

        // Deactivate existing trainer on this horse
        await tx.trainerAssignment.updateMany({
          where: { horseId, isActive: true },
          data: { isActive: false },
        });

        const created = await tx.trainerAssignment.create({
          data: { trainerId, horseId, userId, notes, isActive: true },
        });
        // Equoria-40uae: the horse's familiarity with this trainer, kept across
        // assignments (a returning trainer resumes it).
        await openStaffFamiliarityTx(tx, { kind: 'trainer', horseId, staffId: trainerId });
        return created;
      }),
      { message: 'Trainer assignments are busy right now, please retry in a moment.' },
    );

    res
      .status(201)
      .json({ success: true, message: 'Trainer assigned successfully', data: assignment });
  } catch (error) {
    if (typeof error?.status === 'number') {
      return res.status(error.status).json({
        success: false,
        message: error.message,
        // A machine-readable refusal code when the error carries one ('horseRetired').
        ...(error.code ? { code: error.code } : {}),
        data: null,
      });
    }
    logger.error(`[trainerController] assignTrainer error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to assign trainer', data: null });
  }
}

/**
 * DELETE /api/trainers/assignments/:id
 */
export async function deleteTrainerAssignment(req, res) {
  try {
    const userId = req.user.id;
    const assignmentId = parseInt(req.params.id, 10);

    const assignment = await prisma.trainerAssignment.findFirst({
      where: { id: assignmentId, userId },
    });
    if (!assignment) {
      return res.status(404).json({ success: false, message: 'Assignment not found' });
    }

    // Only an active assignment is ever ended. An ended row's updatedAt is the day it ended (the
    // trait care-day reader relies on it), so a repeat must write nothing. The guarded
    // updateMany is the authority and is safe against a concurrent end (Equoria-kst75).
    const ended = await prisma.trainerAssignment.updateMany({
      where: { id: assignmentId, userId, isActive: true },
      data: { isActive: false },
    });
    if (ended.count !== 1) {
      return res.status(409).json({
        success: false,
        message: 'That trainer assignment is no longer active. Please reload your stable.',
        data: null,
      });
    }

    res.status(200).json({ success: true, message: 'Trainer unassigned successfully', data: null });
  } catch (error) {
    logger.error(`[trainerController] deleteTrainerAssignment error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to unassign trainer', data: null });
  }
}

/**
 * DELETE /api/trainers/:id/dismiss
 */
export async function dismissTrainer(req, res) {
  const userId = req.user.id;
  const trainerId = parseInt(req.params.id, 10);
  try {
    // Equoria-bvddn.8: deactivating the active assignment rows and retiring
    // the trainer were two separate, unwrapped statements — a crash or a
    // concurrent assign between them could leave assignments deactivated but
    // the trainer not retired (or vice versa). Both now commit together.
    // Equoria-n7mxo: the trainer row first, then its assignments, the order
    // assignTrainer uses. An assign already holding the trainer finishes first and
    // the assignment it made is ended here; a later one finds the trainer retired.
    // No horse row is locked.
    await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        const left = await tx.trainer.updateMany({
          where: { id: trainerId, userId },
          data: { retired: true },
        });
        if (left.count !== 1) {
          throw httpError(404, 'Trainer not found');
        }
        await tx.trainerAssignment.updateMany({
          where: { trainerId, isActive: true },
          data: { isActive: false },
        });
      }),
      { message: 'Trainer assignments are busy right now, please retry in a moment.' },
    );

    logger.info(`[trainerController] Trainer ${trainerId} dismissed by user ${userId}`);

    res.status(200).json({ success: true, message: 'Trainer dismissed successfully', data: null });
  } catch (error) {
    if (typeof error?.status === 'number') {
      return res.status(error.status).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[trainerController] dismissTrainer error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to dismiss trainer', data: null });
  }
}
