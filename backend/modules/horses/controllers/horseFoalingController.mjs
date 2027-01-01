/**
 * Horse Foaling Controller
 *
 * Equoria-xod8b (child A of Equoria-mh937): extracted from horseController.mjs.
 * Owns createFoal (begin delayed pregnancy for a pair the caller owns). The
 * former resetHorseLastFed E2E helper was removed (Equoria-mwjst): it let any
 * owner rewind the daily feed authority.
 *
 * Equoria-q4uem.9: the breeding rules moved to services/breedingPairRules.mjs
 * (shared with stud bookings, same messages). The pregnancy claim is now one
 * wrapped transaction that also pins the sire to the caller (a stallion sold
 * after the route's ownership check can no longer sire a free pregnancy),
 * honours the pending-request lock (owner ruling S-Q4, 2026-10-16) and writes
 * the BreedingRecord (S-Q7: own pair, stud fee 0).
 */
import { gestationDays } from '../../../constants/time.mjs';
import { getHorseById } from '../services/horseRouteQueries.mjs';
import {
  validateBreedingPair,
  heldPairRefusal,
  holdBreedingPairTx,
  pregnancyClaimData,
  breedingDayFeedingsTx,
  pendingRequestMessage,
} from '../services/breedingPairRules.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { lockWeeklyTaskPlayerTx, recordWeeklyTaskProgressTx } from '../../events/index.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { pinHorseOwnerTx } from '../services/horseOwnershipService.mjs';
import { horseSexFilterValues } from '../../../../packages/database/horseSexCanonical.mjs';

/** Failures thrown out of the claim transaction; mapped to a response after rollback. */
function claimFailure(code, details = {}) {
  return Object.assign(new Error(code), { claimFailure: code, ...details });
}

/**
 * Begin a delayed pregnancy on the dam mare.
 *
 * Phase B (feed-system redesign 2026-04-29) & Equoria-kvire (BF-06 2026-12-04):
 * breeding no longer creates a foal Horse row. This handler validates sire/dam,
 * then sets the mare's `inFoalSinceDate`, `pregnancySireId`,
 * `pregnancyFeedingsByTier`, and `pendingFoalName`. The foaling job (B5)
 * materialises the foal +7 days later via `foalingService.createFoalFromPregnancy()`,
 * which atomically clears the pregnancy and stamps `lastBredDate` so the mare's
 * 7-day breeding cooldown starts at foaling rather than conception.
 *
 * Response shape: 200 with
 *   { success, message, data: { pregnancyStarted, damId, sireId, foalDueDate } }
 *
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
export async function createFoal(req, res) {
  try {
    const { name, sireId, damId } = req.body;

    logger.info(
      `[horseController.createFoal] Beginning pregnancy: sire ${sireId}, dam ${damId} (foal name "${name}")`,
    );

    // sireId and damId are required; name is optional and stored as pending
    // intent on the dam for the foaling job to honour when the foal is born. The
    // foal's breed is never a request field: it is the parents' breed, and the
    // pair must share one (owner ruling 2026-10-20, Equoria-5nwwf).
    if (!sireId || !damId) {
      return res.status(400).json({
        success: false,
        message: 'sireId and damId are required for foal creation',
        data: null,
      });
    }

    // Validate that sire and dam exist.
    const [sire, dam] = await Promise.all([getHorseById(sireId), getHorseById(damId)]);

    if (!sire) {
      return res.status(404).json({
        success: false,
        message: `Sire with ID ${sireId} not found`,
        data: null,
      });
    }

    if (!dam) {
      return res.status(404).json({
        success: false,
        message: `Dam with ID ${damId} not found`,
        data: null,
      });
    }

    // Every breeding rule, in its long-standing order and wording. All checks
    // run BEFORE any DB mutation; a refusal starts no pregnancy and stamps no
    // cooldown.
    const verdict = await validateBreedingPair({ sire, dam });
    if (!verdict.ok) {
      return res
        .status(verdict.status)
        .json({ success: false, message: verdict.message, data: null });
    }

    const ownerId = req.user.id;

    // ── ATOMIC OPTIMISTIC CLAIM (Equoria-9gsxg; Equoria-q4uem.9) ────────────
    // A guarded UPDATE on the dam row is the linearisation point for "this
    // breed claimed the pregnancy": WHERE id = ? AND userId = caller AND
    // inFoalSinceDate IS NULL, evaluated by Postgres against the COMMITTED row,
    // so the loser of a race matches 0 rows and neither starts a second
    // pregnancy nor re-stamps the cooldown. Both rows are held a little before
    // it, only so the time is read after the wait (Equoria-a7fvr); the UPDATE
    // still decides the race.
    //
    // The sire is pinned the same way (WHERE id = ? AND userId = caller AND
    // male; on his 3rd birthday he may still be stored as a Colt, Equoria-wa1ze):
    // the route checked ownership BEFORE this transaction, so a stallion sold in
    // between used to sire a free pregnancy. Both rows are written in ascending
    // id order (the repository lock ruling).
    //
    // With the dam row held, a fresh read of her PENDING private-stud request
    // enforces owner ruling S-Q4 (2026-10-16): she may not be bred elsewhere
    // while one waits. A request that committed while this claim waited on the
    // dam row is visible to that read (a new statement under READ COMMITTED).
    //
    // Owner ruling S-Q7 (2026-10-16): every breeding leaves one BreedingRecord;
    // an own pair pays no stud fee, so its fee is 0.
    const bredAt = await withRetryableTxMapping(
      prisma.$transaction(
        async tx => {
          // Equoria-m1wpx: the owner's row before the horses (lock order User -> Horse); the
          // weekly task recorder below takes it, and a purchase that holds the owner waits
          // for the horse.
          await lockWeeklyTaskPlayerTx(tx, ownerId);
          // Equoria-a7fvr: both horses held, then the one time this breeding is dated by.
          const now = await holdBreedingPairTx(tx, { sireId: sire.id, damId: dam.id });
          // Equoria-kwdrn: a feed she had earlier today is the first of her 7 days.
          const feedings = await breedingDayFeedingsTx(tx, dam.id, now);
          const pinSire = async () => {
            const pinned = await pinHorseOwnerTx(tx, {
              horseId: sire.id,
              ownerId,
              guard: { sex: { in: horseSexFilterValues('Stallion') } },
            });
            if (pinned !== 1) {
              throw claimFailure('sireNotOwned');
            }
          };
          const claimDam = async () => {
            const { count: affected } = await tx.horse.updateMany({
              where: { id: dam.id, userId: ownerId, inFoalSinceDate: null },
              data: pregnancyClaimData({
                sireId: sire.id,
                name,
                now,
                feedings,
              }),
            });
            if (affected === 0) {
              throw claimFailure('damNotClaimable');
            }
          };
          if (sire.id < dam.id) {
            await pinSire();
            await claimDam();
          } else {
            await claimDam();
            await pinSire();
          }

          // Equoria-wa1ze: staff may have changed an age, or midnight passed, since the check above.
          const refusal = await heldPairRefusal(tx, { sireId: sire.id, damId: dam.id, now });
          if (refusal) {
            throw claimFailure('cannotBreedNow', { refusal });
          }

          const pending = await tx.breedingRecord.findFirst({
            where: { damId: dam.id, status: 'PENDING' },
            select: { id: true },
          });
          if (pending) {
            throw claimFailure('mareHasPendingRequest', { damName: dam.name });
          }

          const owner = await tx.user.findUnique({
            where: { id: ownerId },
            select: { username: true },
          });
          await tx.breedingRecord.create({
            data: {
              kind: 'ownPair',
              status: 'COMPLETED',
              fee: 0,
              sireId: sire.id,
              damId: dam.id,
              mareOwnerId: ownerId,
              stallionOwnerId: ownerId,
              sireName: sire.name,
              damName: dam.name,
              mareOwnerName: owner?.username ?? '',
              stallionOwnerName: owner?.username ?? '',
              resolvedAt: now,
            },
          });
          // Equoria-m1wpx: the weekly "breed a mare" task counts the mare just bred.
          await recordWeeklyTaskProgressTx(tx, {
            userId: ownerId,
            kind: 'breedMare',
            damId: dam.id,
            at: now,
          });
          return now;
        },
        { timeout: 30000 },
      ),
      { message: 'The breeding barn is busy right now, please retry in a moment.' },
    );

    // 00:00 Eastern on the day the nightly foaling run delivers (bred day + 7).
    const foalDueDate = startOfGameDayIndex(gameDayIndex(bredAt) + gestationDays);

    logger.info(
      `[horseController.createFoal] Pregnancy started for dam ${damId} (sire ${sireId}); foal due ${foalDueDate.toISOString()}`,
    );

    return res.status(200).json({
      success: true,
      message: `${dam.name} is now in foal. The foal will be born in 7 days.`,
      data: {
        pregnancyStarted: true,
        damId,
        sireId,
        foalDueDate: foalDueDate.toISOString(),
      },
    });
  } catch (error) {
    if (error.claimFailure === 'sireNotOwned') {
      // Byte-identical to the route's ownership 404 (horseFoalRoutes.mjs).
      return res.status(404).json({ success: false, message: 'Sire not found' });
    }
    if (error.claimFailure === 'cannotBreedNow') {
      return res
        .status(error.refusal.status)
        .json({ success: false, message: error.refusal.message, data: null });
    }
    if (error.claimFailure === 'mareHasPendingRequest') {
      return res.status(409).json({
        success: false,
        code: 'mareHasPendingRequest',
        message: pendingRequestMessage(error.damName),
        data: null,
      });
    }
    if (error.claimFailure === 'damNotClaimable') {
      // Rolled back. Tell apart "sold mid-request" (the route's ownership 404)
      // from "a concurrent breed already claimed her" (the long-standing 400).
      const current = await getHorseById(req.body.damId);
      if (!current || current.userId !== req.user.id) {
        return res.status(404).json({ success: false, message: 'Dam not found' });
      }
      logger.info(
        `[horseController.createFoal] Lost-update conflict: dam ${req.body.damId} already claimed by a concurrent breed`,
      );
      return res.status(400).json({
        success: false,
        message: `${current.name} is already in foal.`,
        data: null,
      });
    }
    if (error.statusCode === 503) {
      return res.status(503).json({ success: false, message: error.message, data: null });
    }

    logger.error(`[horseController.createFoal] Error starting pregnancy: ${error.message}`);

    res.status(500).json({
      success: false,
      message: 'Internal server error during pregnancy start',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      data: null,
    });
  }
}

// Lineage gathering + mare feed-quality assessment moved to
// `services/foalingService.mjs` as part of the B3 delayed-foaling refactor.
// Foal materialisation now happens in `foalingService.createFoalFromPregnancy()`
// when the foaling job (B5) fires +7 days after `createFoal` flips the dam
// into the in-foal state.
