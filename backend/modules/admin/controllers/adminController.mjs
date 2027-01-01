/**
 * AdminController
 *
 * Extracted from inline route handlers in adminRoutes.mjs.
 * All handlers require admin role (enforced at router level in app.mjs).
 *
 * Routes:
 *   POST /api/admin/traits/evaluate      — run tonight's trait pass now (Owner only, Q-DESK-509)
 *   GET  /api/admin/foals/development    — get foals in development (ages 0–1)
 *   GET  /api/admin/traits/definitions   — the trait list with rarities (Owner only, Q-DESK-509)
 *   GET  /api/admin/traits/analytics     — the trait-reveal totals (Owner only, Q-DESK-509)
 *   POST /api/admin/horses/age           — manually trigger horse aging for all horses (Owner only, q341)
 *   POST /api/admin/horses/:id/set-age   — set a specific horse's game age (Owner only, q341)
 *   POST /api/admin/shows/:id/cancel     — cancel a show that has not run (Owner only, Q-DESK-801)
 *   POST /api/admin/foaling/trigger      — deliver overdue foals now (real time; no fast-forward)
 */

import cronJobService from '../../../services/cronJobs.mjs';
import nightlyTraitRevealJob from '../../../services/jobs/nightlyTraitRevealJob.mjs';
import {
  StudRequestOwnersChangedError,
  declinePendingRequestsForSire,
  holdHorsesAndParentsTx,
  listHorsePrestigeLedger,
  lockAccountsForStudEndTx,
  minBreedingAgeYears,
  runFoalingJob,
  runWithAccountsFirst,
} from '../../horses/index.mjs';
import { finishHorseAge, planHorseAge, writeHorseAgeTx } from '../../../utils/horseAgingSystem.mjs';
import {
  getTraitRevelationAnalytics,
  traitRosterIds,
  getTraitMetadata,
} from '../../traits/index.mjs';
import { can, recordOwnerAgeChangeTx } from '../../staff/index.mjs';
import { cancelShowByOwner, ShowCancelRefusal } from '../../competition/index.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { birthDateForAge, sexAtAge } from '../../../utils/horseAge.mjs';
import { finalizeNotificationAfterCommit } from '../../../utils/notificationService.mjs';
import { listedStudStatuses, studStatuses } from '../../../constants/schema.mjs';
import { listFoalsInDevelopment } from '../services/foalDevelopmentService.mjs';

// GET /cron/status, GET /cron/health and GET /sse/metrics moved to the Owner's
// Steward's Office (owner ruling 2026-10-28 q158, Equoria-s6cd0):
// GET /api/v1/staff/server-health/job-status, /job-health and /live-connections.
// POST /cron/start and POST /cron/stop were retired (q158; q377: holding the
// nightly jobs is the Owner's alone, through the durable job hold).

/**
 * Run a scheduled job's pass by hand the way its schedule does (Equoria-puj1e.5,
 * docs/features/admin-time-back.md "Nightly-job hold"): through the monitor, so
 * the run is in the cron run log a time-back reads, under the job's own advisory
 * lock, and refused while the owner holds the nightly jobs. Answers the 409 and
 * returns null when the run did not happen; otherwise returns the pass's result.
 */
async function runAsScheduled(res, jobName, handler, lockKey = jobName) {
  const result = await cronJobService.runWithHeartbeat(jobName, handler, {
    applyLock: true,
    lockKey,
  });
  if (result === null) {
    res.status(409).json({
      success: false,
      code: 'jobsHeld',
      message: 'The nightly jobs are held, or another run is in progress. Try again once they run.',
    });
  }
  return result;
}

/**
 * POST /api/admin/traits/evaluate
 * Manually run the canonical nightly trait reveal pass.
 */
export async function evaluateTraits(req, res) {
  try {
    logger.info(
      '[adminController] POST /api/admin/traits/evaluate - Manual trait evaluation triggered',
    );
    const result = await runAsScheduled(res, nightlyTraitRevealJob.jobName, () =>
      nightlyTraitRevealJob.run(cronJobService),
    );
    if (result === null) {
      return;
    }
    res.json({
      success: true,
      message: 'Manual trait evaluation completed successfully',
      data: result,
    });
  } catch (error) {
    logger.error(`[adminController] POST /api/admin/traits/evaluate error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to complete trait evaluation',
      error: error.message,
    });
  }
}

/**
 * GET /api/admin/foals/development
 * Get all foals in development period for monitoring
 */
export async function getFoalDevelopment(req, res) {
  try {
    logger.info('[adminController] GET /api/admin/foals/development');
    const foals = await listFoalsInDevelopment();
    res.json({ success: true, data: { foals, count: foals.length } });
  } catch (error) {
    logger.error(`[adminController] GET /api/admin/foals/development error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to retrieve foal development data' });
  }
}

/**
 * GET /api/admin/traits/definitions
 * Get all trait definitions for reference
 */
export async function getTraitDefinitions(req, res) {
  try {
    logger.info('[adminController] GET /api/admin/traits/definitions');
    // The 20-trait roster (owner ruling 2026-10-27, q117) with the owner's ruled
    // rarity (q134). Owner only (Q-DESK-509); player routes never send it (q112).
    const definitions = traitRosterIds.map(getTraitMetadata);
    res.json({ success: true, data: definitions });
  } catch (error) {
    logger.error(`[adminController] GET /api/admin/traits/definitions error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to retrieve trait definitions' });
  }
}

/**
 * GET /api/admin/traits/analytics  (also /api/v1/admin/traits/analytics)
 *
 * Global aggregate trait-revelation analytics from TraitHistoryLog (Equoria-yznve):
 * counts by traitName, definitional category and game day, plus a total. Filters:
 *   ?startDate=ISO   inclusive lower bound on timestamp
 *   ?endDate=ISO     inclusive upper bound on timestamp
 *   ?sourceType=str  scope to one sourceType (e.g. 'dailyEvaluation')
 *
 * Owner only (owner ruling Q-DESK-509 A, Equoria-p7g0n; the route's owner gate).
 * Rows for a trait still hidden on its horse count for the owner alone
 * (Equoria-4tleh), so the capability check stays as the second lock.
 */
export async function getTraitRevelationAnalyticsHandler(req, res) {
  try {
    logger.info('[adminController] GET /api/admin/traits/analytics');

    const { startDate, endDate, sourceType } = req.query;

    // Validate date params if provided — reject unparseable values with 400
    // rather than silently treating them as "no filter" (fail-closed input).
    if (startDate !== undefined && Number.isNaN(new Date(startDate).getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid startDate' });
    }
    if (endDate !== undefined && Number.isNaN(new Date(endDate).getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid endDate' });
    }

    const analytics = await getTraitRevelationAnalytics({
      startDate: startDate ?? null,
      endDate: endDate ?? null,
      // qs may parse repeated keys into arrays; coerce to a single string or null.
      sourceType: typeof sourceType === 'string' ? sourceType : null,
      includeHidden: can(req.user, 'traits.hidden.view'),
    });

    res.json({ success: true, data: analytics });
  } catch (error) {
    logger.error(`[adminController] GET /api/admin/traits/analytics error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to retrieve trait analytics' });
  }
}

/**
 * POST /api/v1/admin/horses/age
 * Manually trigger the aging process for ALL horses.
 * Syncs every horse's stored age (in days) from its dateOfBirth.
 * Use this after correcting dateOfBirth values to immediately reflect the change.
 * Runs as the nightly aging job does (run log, lock, hold).
 */
export async function manualHorseAging(req, res) {
  try {
    logger.info('[adminController] POST /api/v1/admin/horses/age — Manual horse aging triggered');
    const result = await runAsScheduled(res, 'dailyHorseAging', () =>
      cronJobService.manualHorseAging(),
    );
    if (result === null) {
      return;
    }
    res.json({ success: true, message: 'Manual horse aging completed', data: result });
  } catch (error) {
    logger.error(`[adminController] POST /api/v1/admin/horses/age error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to run horse aging',
      error: error.message,
    });
  }
}

/**
 * POST /api/v1/admin/horses/:id/set-age
 * Set a horse's game age by deriving a correct dateOfBirth and re-running aging.
 *
 * Body: { gameAge: number }  — desired age in game years (1 game year = 7 real days)
 *
 * Equoria-0ro0p: the birth date and the age it implies are written in one
 * transaction, and a number that names no horse answers 404 with the
 * Steward's Office copy.
 *
 * Equoria-uk236: the accounts it needs are locked before the horse, as everywhere else: the
 * players whose stud requests it may decline, and the horse's owner and breeder, whose foreign
 * keys PostgreSQL checks again when one transaction updates the horse a second time. Equoria-qtkfo:
 * its parents, for the same reason, with it.
 */
export async function setHorseAge(req, res) {
  try {
    const horseId = parseInt(req.params.id, 10);
    const { gameAge } = req.body;

    if (!Number.isInteger(horseId) || horseId <= 0) {
      return res.status(400).json({ success: false, message: 'Invalid horse ID' });
    }
    if (typeof gameAge !== 'number' || gameAge < 0 || gameAge > 30) {
      return res
        .status(400)
        .json({ success: false, message: 'gameAge must be a number between 0 and 30' });
    }

    logger.info(
      `[adminController] POST /api/v1/admin/horses/${horseId}/set-age — gameAge=${gameAge}`,
    );

    // The new dateOfBirth keeps the aging cron consistent going forward; the
    // age it implies is written in the same transaction. The update locks the
    // row, so the stored age the plan starts from cannot move underneath it.
    let written;
    try {
      written = await runWithAccountsFirst(
        async tx => {
          const people = await tx.horse.findUnique({
            where: { id: horseId },
            select: { userId: true, breederId: true },
          });
          const lockedOwnerIds = await lockAccountsForStudEndTx(tx, {
            horseId,
            userIds: [people?.userId, people?.breederId].filter(Boolean),
          });
          await holdHorsesAndParentsTx(tx, [horseId]);
          // One day for the birth date and the age, read anew by each start: midnight may have
          // passed since the last one.
          const now = new Date();
          const horse = await tx.horse.update({
            where: { id: horseId },
            data: { dateOfBirth: birthDateForAge(gameAge, now) },
            select: {
              id: true,
              name: true,
              sex: true,
              dateOfBirth: true,
              age: true,
              studStatus: true,
              userId: true,
              breederId: true,
            },
          });
          // Sold while this waited for the accounts: start over with the new owner's.
          if ([horse.userId, horse.breederId].some(id => id && !lockedOwnerIds.has(id))) {
            throw new StudRequestOwnersChangedError();
          }
          await recordOwnerAgeChangeTx(tx, horseId);
          const plan = planHorseAge(horse, now);
          await writeHorseAgeTx(tx, horseId, plan);
          // Equoria-wa1ze: a horse set below 3 is a filly or colt again, from 3 a mare or stallion.
          const sex = sexAtAge(horse.sex, plan.calculatedAge);
          // No horse stands at stud before 3: his listing ends as if his owner had withdrawn it
          // (horseStudController.unlistHorseAtStud), pending requests declined.
          const leavesStud =
            plan.calculatedAge < minBreedingAgeYears &&
            listedStudStatuses.includes(horse.studStatus);
          if (sex !== horse.sex) {
            await tx.horse.update({ where: { id: horseId }, data: { sex }, select: { id: true } });
          }
          let notifications = [];
          if (leavesStud) {
            await tx.horse.update({
              where: { id: horseId },
              data: { studStatus: studStatuses.none, studFee: 0 },
              select: { id: true },
            });
            notifications = await declinePendingRequestsForSire(tx, {
              sireId: horseId,
              reason: 'listingChanged',
              lockedOwnerIds,
            });
          }
          return { horse, plan, notifications };
        },
        { message: 'The server is busy right now, please retry in a moment.' },
      );
    } catch (error) {
      if (error?.code === 'P2025') {
        return res.status(404).json({ success: false, message: 'No horse has that number.' });
      }
      throw error;
    }
    for (const note of written.notifications) {
      finalizeNotificationAfterCommit(note.userId, note.type, note.payload);
    }
    const result = await finishHorseAge(written.horse, written.plan);

    res.json({
      success: true,
      message: `Horse ${horseId} set to game age ${gameAge} (dateOfBirth: ${written.horse.dateOfBirth.toISOString().split('T')[0]})`,
      data: result,
    });
  } catch (error) {
    logger.error(`[adminController] POST /api/v1/admin/horses/:id/set-age error: ${error.message}`);
    if (error.status === 503) {
      return res.status(503).json({ success: false, message: error.message });
    }
    res.status(500).json({
      success: false,
      message: 'Failed to set horse age',
      error: error.message,
    });
  }
}

/**
 * POST /api/v1/admin/foaling/trigger — "Deliver overdue foals now"
 * (Equoria-puj1e.5, docs/features/admin-time-back.md; owner ruling 2026-10-05:
 * foals wait the full 7 days). Runs the foaling job at the real time, so only
 * mares already past their due day foal. The old clock fast-forward is gone:
 * a body naming `advanceDays` is refused.
 *
 * It runs like the scheduled job: under the same advisory lock, written to the
 * cron run log, and refused while the owner holds the nightly jobs.
 */
export async function triggerFoaling(req, res) {
  try {
    if (req.body?.advanceDays !== undefined) {
      return res.status(400).json({
        success: false,
        code: 'foalingFastForwardRemoved',
        message: 'Foals arrive only when they are due; the clock cannot be moved forward.',
      });
    }
    logger.info('[adminController] POST /api/v1/admin/foaling/trigger — overdue foals only');
    const result = await runAsScheduled(
      res,
      'foaling',
      () => runFoalingJob(),
      'cronJobService:foaling',
    );
    if (result === null) {
      return;
    }
    res.json({
      success: true,
      message: `Overdue foals delivered: ${result.foalsBorn}.`,
      data: result,
    });
  } catch (error) {
    logger.error(`[adminController] POST /api/v1/admin/foaling/trigger error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to run foaling job',
      error: error.message,
    });
  }
}

/**
 * POST /api/admin/shows/:id/cancel — Owner only (owner ruling Q-DESK-801,
 * Equoria-mm47a). Cancels a show that has not run: every entry fee is refunded,
 * the prize is never paid, one transaction; a second cancel is refused and
 * changes nothing.
 */
export async function cancelShow(req, res, next) {
  const showId = Number(req.params.id);
  if (!Number.isInteger(showId) || showId < 1) {
    return res.status(400).json({ success: false, message: 'Invalid show id' });
  }
  try {
    const result = await cancelShowByOwner(showId);
    logger.info(
      `[adminController] Owner cancelled show ${showId}: ${result.feesRefunded} coins of entry fees refunded, ${result.prizeReturned} coins of prize returned`,
    );
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    if (error instanceof ShowCancelRefusal) {
      return res
        .status(error.status)
        .json({ success: false, code: error.code, message: error.message });
    }
    if (error?.status === 503) {
      return res.status(503).json({ success: false, code: 'serviceBusy', message: error.message });
    }
    return next(error);
  }
}

/**
 * GET /api/v1/admin/horses/:id/prestige-ledger?limit=&offset= (Equoria-eonrf)
 *
 * Read-only audit view of one horse's Prestige ledger (bible vol 14: every
 * Prestige change is ledgered for audit and review): the rows oldest first,
 * each with its inputs, weights and rules version. Owner and Admins through
 * the admin router's gate; players never see it.
 */
export async function getHorsePrestigeLedger(req, res) {
  try {
    const horseId = Number(req.params.id);
    if (
      !/^\d+$/.test(String(req.params.id)) ||
      !Number.isSafeInteger(horseId) ||
      horseId <= 0 ||
      horseId > 2147483647
    ) {
      return res.status(400).json({ success: false, message: 'Invalid horse ID' });
    }
    const limit = req.query.limit === undefined ? 50 : Number(req.query.limit);
    const offset = req.query.offset === undefined ? 0 : Number(req.query.offset);
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 200 ||
      !Number.isInteger(offset) ||
      offset < 0
    ) {
      return res.status(400).json({
        success: false,
        message: 'limit must be 1 to 200 and offset 0 or more',
      });
    }
    const horse = await prisma.horse.findUnique({ where: { id: horseId }, select: { id: true } });
    if (!horse) {
      return res.status(404).json({ success: false, message: 'Horse not found' });
    }
    const { total, rows } = await listHorsePrestigeLedger(horseId, { limit, offset });
    return res.json({ success: true, data: { horseId, total, limit, offset, rows } });
  } catch (error) {
    logger.error(
      `[adminController] GET /api/admin/horses/:id/prestige-ledger error: ${error.message}`,
    );
    return res
      .status(500)
      .json({ success: false, message: 'Failed to retrieve the Prestige ledger' });
  }
}
