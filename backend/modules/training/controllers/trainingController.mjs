import {
  getTrainableHorses,
  activeTrainingCooldownEnd,
} from '../services/trainingModelService.mjs';
import { freshTrainingReads } from '../services/trainingStatusReads.mjs';
import { PriceChangedError, sendPriceChanged } from '../../economy/index.mjs';
import { getHorseById } from '../../horses/index.mjs';
import { commitTrainingSession } from '../services/trainingSessionTx.mjs';
import { disciplineGainBreakdown } from '../services/eagerLearnerTraining.mjs';
import { addTrainerStarGain } from '../services/trainerStarGain.mjs';
import { msPerWeek } from '../../../constants/time.mjs';
import { breedAllowsDiscipline } from '../../../utils/gaitedBreed.mjs';
import { liveHorseAgeYears } from '../../../utils/horseAge.mjs';
import { asFlagObject } from '../../../utils/jsonbArrayGuard.mjs';
import { activeTraitKeys, playerTraitLabels } from '../../traits/index.mjs';
import logger from '../../../utils/logger.mjs';
import { invalidateCache, invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import {
  canonicalTrainingDiscipline,
  trainingRefusal,
  trainingRefusalReason,
  unknownDisciplineReason,
} from '../services/trainingEligibility.mjs';

/**
 * Check if a horse is eligible to train in a specific discipline
 * @param {number} horseId - ID of the horse to check
 * @param {string} discipline - Discipline to train in
 * @param {object} [reads] - where the horse and its trainer are read from
 *   (services/trainingStatusReads.mjs); every call reads again by default
 * @returns {Object} - Eligibility result with eligible boolean and reason string
 * @throws {Error} - If validation fails or database error occurs
 */
async function canTrain(horseId, discipline, reads) {
  try {
    // Validate input parameters
    if (horseId === undefined || horseId === null) {
      throw new Error('Horse ID is required');
    }

    if (!discipline) {
      throw new Error('Discipline is required');
    }

    // Validate horseId is a positive integer
    const parsedHorseId = parseInt(horseId, 10);
    if (isNaN(parsedHorseId) || parsedHorseId <= 0) {
      throw new Error('Horse ID must be a positive integer');
    }

    logger.info(
      `[trainingController.canTrain] Checking training eligibility for horse ${parsedHorseId} in ${discipline}`,
    );

    // One spelling for every gate and write: 'gaited' is Gaited (Equoria-i42xr).
    const canonical = canonicalTrainingDiscipline(discipline);
    if (!canonical) {
      return { eligible: false, reason: unknownDisciplineReason };
    }

    // Compute eligibility fresh from DB on every call (the all-disciplines status
    // shares one read within its own request only).
    // Caching eligibility results is unsafe: negative results ("cooldown active")
    // become stale as the cooldown expires, and the test infrastructure
    // manipulates trainingLog timestamps directly, bypassing cache invalidation.
    // `await` so a rejection lands in the catch below and is wrapped (Equoria-5pjex).
    return await computeCanTrain(
      parsedHorseId,
      canonical,
      reads ?? freshTrainingReads(parsedHorseId),
    );
  } catch (error) {
    logger.error(
      `[trainingController.canTrain] Error checking training eligibility: ${error.message}`,
    );
    throw new Error(`Training eligibility check failed: ${error.message}`, { cause: error });
  }
}

/**
 * Compute training eligibility from the DB.
 * Always called fresh — eligibility results are not cached.
 */
async function computeCanTrain(parsedHorseId, discipline, reads) {
  // Fetch horse upfront — needed for age check and trait requirements
  const horse = await reads.horse();
  if (!horse) {
    logger.warn(`[trainingController.canTrain] Horse ${parsedHorseId} not found`);
    return {
      eligible: false,
      reason: 'Horse not found',
    };
  }

  // The live age (Equoria-5b2nj, utils/horseAge.mjs): a birthday the nightly job
  // has not recorded yet counts at once, so a horse that turned 21 today is retired
  // now. The same rule as getTrainableHorses() and the training verdict.
  const effectiveAge = liveHorseAgeYears(horse);

  // Age window 3..20 (retires at 21) and Fair-or-better health: one shared
  // rule set with the trainable-horses list (services/trainingEligibility.mjs,
  // Equoria-2nacc, Equoria-oey96.15, Equoria-u0jop, Equoria-du9bn). effectiveAge is
  // helper-derived (getHorseAge -> getHorseAgeYears, Equoria-vdw5), never inline ms-math.
  // Reasons are distinct per state so the eligibility surface can label them separately.
  const refusal = trainingRefusalReason(horse, effectiveAge);
  if (refusal) {
    logger.info(
      `[trainingController.canTrain] Horse ${parsedHorseId} cannot train (age=${effectiveAge}): ${refusal}`,
    );
    return { eligible: false, reason: refusal };
  }

  // A trainer is required (owner ruling 2026-10-26, Equoria-r8a6h).
  const noTrainer = await reads.trainerRefusal(horse);
  if (noTrainer) {
    logger.info(`[trainingController.canTrain] Horse ${parsedHorseId} has no assigned trainer`);
    return { eligible: false, reason: noTrainer, code: trainingRefusal.trainerRequired };
  }

  // Gaited is a breed property: only gaited breeds train Gaited, whatever
  // traits the horse carries (owner ruling 2026-10-19, Equoria-uszhf).
  if (!breedAllowsDiscipline(horse.breed, discipline)) {
    logger.info(
      `[trainingController.canTrain] Horse ${parsedHorseId} is not a gaited breed; cannot train ${discipline}`,
    );
    return {
      eligible: false,
      reason: 'Only gaited breeds can train in Gaited',
    };
  }

  // Cooldown (one training per horse per week, any discipline): Horse.trainingCooldown
  // is the one source, the same column the train call claims atomically
  // (Equoria-w0qb7). TrainingLog is history only.
  const cooldownEnd = activeTrainingCooldownEnd(horse.trainingCooldown);
  if (cooldownEnd) {
    logger.info(
      `[trainingController.canTrain] Horse ${parsedHorseId} still in training cooldown until ${cooldownEnd.toISOString()}`,
    );
    return {
      eligible: false,
      reason: 'Training cooldown active for this horse',
    };
  }

  // Horse is eligible to train
  logger.info(
    `[trainingController.canTrain] Horse ${parsedHorseId} is eligible to train in ${discipline}`,
  );
  return {
    eligible: true,
    reason: null,
  };
}

// Owner ruling 2026-10-23 (Equoria-576c0.1): a weekly session adds +5 to the trained
// discipline. Later rulings add to it, never scale it: an active Eager Learner's +1, and
// 1 more now and then from a trainer with 2 or more stars (Q-DESK-974 A).
const trainingDisciplineGain = 5;
/** Player XP per weekly session (the long-standing base amount, now never scaled). */
const trainingPlayerXp = 5;

/** The result trainHorse returns when it refuses a session (nothing was written). */
const refusal = (reason, code = null) => ({
  success: false,
  reason,
  ...(code ? { code } : {}),
  updatedHorse: null,
  message: `Training not allowed: ${reason}`,
  nextEligible: null,
});

/**
 * Train a horse in a specific discipline (with eligibility validation and trait effects)
 * @param {number} horseId - ID of the horse to train
 * @param {string} discipline - Discipline to train in
 * @param {{ actorUserId?: string, shownPrice?: unknown }} [options] - actorUserId: the
 *   player who pressed Train. They pay, and the session runs only while they still own the
 *   horse (Equoria-kiwe5). Omitted by internal callers: the horse's owner is used.
 *   shownPrice: the fee on the pressed button; internal callers leave it out, never null.
 * @param {{ rng?: () => number }} [options] - rng: random source for an active
 *   Focused trait's stat pick (Equoria-issgt); Math.random by default
 * @returns {Object} - Training result with success status, updated horse, and next eligible date
 * @throws {Error} - If validation fails or training is not allowed
 */
async function trainHorse(
  horseId,
  requestedDiscipline,
  { actorUserId = null, shownPrice, rng = Math.random } = {},
) {
  // The canonical name ('Gaited', not 'gaited') is what the gates check and the
  // score is written under (Equoria-i42xr); an unknown name is refused below.
  const discipline = canonicalTrainingDiscipline(requestedDiscipline) ?? requestedDiscipline;
  try {
    logger.info(
      `[trainingController.trainHorse] Attempting to train horse ${horseId} in ${discipline}`,
    );

    // Check if horse is eligible to train
    const eligibilityCheck = await canTrain(horseId, discipline);

    if (!eligibilityCheck.eligible) {
      logger.warn(`[trainingController.trainHorse] Training rejected: ${eligibilityCheck.reason}`);
      return refusal(eligibilityCheck.reason, eligibilityCheck.code);
    }

    // Get horse data with traits for effect calculations
    const horse = await getHorseById(horseId);
    if (!horse) {
      throw new Error('Horse not found');
    }

    // The horse's active traits (the gate every trait effect reads), for the log only.
    const allTraits = activeTraitKeys(horse.epigeneticModifiers);

    logger.info(
      `[trainingController.trainHorse] Horse ${horseId} has traits: ${allTraits.length > 0 ? allTraits.join(', ') : 'none'}`,
    );

    // Owner ruling 2026-10-22 (Equoria-0d4wa): no trait blocks training — there
    // is no burnout. Bad health (canTrain above) is the only consequence gate.

    // Equoria-bvddn.17: a training session is ONE unit of work. Everything the
    // session writes — owner XP, the cooldown claim, the TrainingLog row and
    // the discipline-score gain — commits in a single transaction, so a
    // failure at any step leaves the cooldown unclaimed and nothing
    // half-applied. All inputs (modifiers, XP amount) are computed BEFORE the
    // transaction; the transaction only writes. The score gain is an
    // in-database increment on the committed row value, never a JS
    // read-then-write, so a concurrent writer is never overwritten.
    const parsedHorseId = parseInt(horseId, 10);

    // Equoria-0ihyi: the cooldown claim inside the transaction below is the
    // AUTHORITATIVE gate — canTrain() above is only a fast-path pre-check. The
    // trainer and its fee are decided there too (Equoria-jt69g).
    const cooldownNow = new Date();
    // One training per horse per week (owner ruling 2026-10-22): the column holds
    // exactly one week, and every reader of train-ability reads it (Equoria-w0qb7).
    const nextEligibleClaim = new Date(cooldownNow.getTime() + msPerWeek);

    // OWNER RULING 2026-10-23 (Equoria-576c0.1): a weekly session adds +5 to the
    // trained discipline. No trait, temperament or trainer scaling. The Eager Learner
    // and trainer-star points are added inside the transaction. (Old contract,
    // Equoria-oey96.7: max(1, round(5 * (1 + trait trainingXpModifier) * (1 + trainer net))).)
    const baseDisciplineIncrease = trainingDisciplineGain;

    // Owner rulings 2026-10-19 and 2026-10-21: training adds to the trained
    // discipline's score and never raises a horse stat, in every discipline.

    // OWNER RULING q31 (2026-10-23, Equoria-576c0.1): the PLAYER XP a session
    // awards is flat too, the same amount every session, with no trait or
    // score scaling. (Old contract: round(5 * (1 + trait trainingXpModifier)),
    // floor 1.) Horses never earn XP from training.
    const baseXp = trainingPlayerXp;

    // The player who pressed Train pays (Equoria-kiwe5). The owner read above can be
    // stale; the claim below re-checks ownership on the locked row.
    const ownerId = actorUserId ?? horse.userId ?? null;
    if (!ownerId) {
      logger.warn(
        `[trainingController.trainHorse] Horse ${horse.id} (${horse.name}) has no userId - XP cannot be awarded`,
      );
    }

    const txResult = await commitTrainingSession({
      horseId: parsedHorseId,
      ownerId,
      horseName: horse.name,
      discipline,
      xpAmount: baseXp,
      cooldownNow,
      nextEligible: nextEligibleClaim,
      disciplineScoreIncrease: baseDisciplineIncrease,
      shownPrice,
      rng,
    });
    if (txResult?.refused) {
      return refusal(txResult.refused, txResult.code);
    }
    if (!txResult) {
      logger.info(
        `[trainingController.trainHorse] Atomic cooldown claim lost the race for horse ${horseId}`,
      );
      return refusal('Training cooldown active for this horse');
    }

    const { trainingLog, updatedHorse, xpCore, trainingFee, focusedGain, disciplineGain } =
      txResult;
    // Equoria-br8s1: the committed gain (base 5, +1 with an active Eager Learner, +1 when
    // the trainer's stars complete a point).
    const disciplineScoreIncrease = disciplineGain.total;

    if (xpCore) {
      logger.info(
        `[trainingController.trainHorse] Awarded ${baseXp} XP to user ${ownerId} for training${xpCore.leveledUp ? ` - LEVEL UP to ${xpCore.currentLevel}!` : ''}`,
      );
      // Post-commit, so a reader can never cache a value from a rolled-back tx.
      try {
        await invalidateCache(`user:progress:${ownerId}`);
      } catch (cacheErr) {
        logger.warn(
          `[trainingController.trainHorse] Failed to invalidate user progress cache: ${cacheErr.message}`,
        );
      }
    }

    const nextEligible = nextEligibleClaim;

    logger.info(
      `[trainingController.trainHorse] Successfully trained horse ${horseId} in ${discipline} (Log ID: ${trainingLog.id}, Score +${disciplineScoreIncrease})`,
    );

    // Owner ruling 2026-10-21 (Equoria-dea06): trainers are fixed NPCs. A
    // session awards the trainer no XP and never changes its generated level.

    // Bust ALL eligibility cache entries for this horse so the next check
    // for any discipline sees the new cooldown state immediately.
    // Invalidating by prefix covers the trained discipline AND all others
    // (which are now blocked by the global cooldown).
    invalidateCachePattern(`training:eligibility:${parseInt(horseId, 10)}:*`).catch(err => {
      logger.warn(
        `[trainingController.trainHorse] Failed to invalidate eligibility cache: ${err.message}`,
      );
    });

    return {
      success: true,
      updatedHorse,
      disciplineScoreIncrease,
      // Equoria-br8s1: explicit breakdown of that gain.
      disciplineGain,
      // Equoria-o1x6g: surface the REAL awarded XP (a flat 5, q31) so the
      // route + frontend result modal can show the actual XP row instead of
      // inferring it from traitEffects.xpModifier (a trait-only delta, not the
      // awarded amount).
      xpAwarded: baseXp,
      // Equoria-3kegj: the trainer fee this session charged.
      trainingFee,
      // Equoria-issgt: the stat an active Focused raised (present only when it fired).
      ...(focusedGain ? { focusedStatGain: focusedGain } : {}),
      message: `Horse trained successfully in ${discipline}. +${disciplineScoreIncrease} added.`,
      nextEligible: nextEligible.toISOString(),
      traitEffects: {
        // Equoria-suky9: only the traits whose training effect changed this session (Eager
        // Learner's +1, Focused's stat raise), read from the committed result. It used to list
        // every revealed trait, so a revealed Brave read as "applied" to training.
        appliedTraits: [
          ...(disciplineGain.eagerLearner > 0 ? ['eagerLearner'] : []),
          ...(focusedGain ? ['focused'] : []),
        ],
        xpModifier: 0, // player XP is flat (q31); kept so the response shape is stable
      },
    };
  } catch (error) {
    // A fee the button no longer shows is a refusal, not a fault (Equoria-6ylxn.3).
    if (error instanceof PriceChangedError) {
      throw error;
    }
    logger.error(`[trainingController.trainHorse] Training failed: ${error.message}`);
    // Equoria-7x9po idiom: a transient transaction timeout keeps its 503 so the
    // route can tell the player to retry, instead of being re-wrapped as a 500.
    if (error?.status === 503) {
      throw error;
    }
    throw new Error(`Training failed: ${error.message}`, { cause: error });
  }
}

/**
 * Get training status for a horse in a specific discipline
 * @param {number} horseId - ID of the horse to check
 * @param {string} discipline - Discipline to check
 * @param {object} [reads] - where the answer's facts are read from
 *   (services/trainingStatusReads.mjs): the all-disciplines status passes one set of shared
 *   reads; every call reads again by default
 * @returns {Object} - Training status with eligibility, last training date, and cooldown info
 * @throws {Error} - If validation fails or database error occurs
 */
async function getTrainingStatus(
  horseId,
  requestedDiscipline,
  reads = freshTrainingReads(horseId),
) {
  // Equoria-i42xr: the history lookup reads the canonical name the log stores.
  const discipline = canonicalTrainingDiscipline(requestedDiscipline) ?? requestedDiscipline;
  try {
    logger.info(
      `[trainingController.getTrainingStatus] Getting training status for horse ${horseId} in ${discipline}`,
    );

    // Get eligibility check (now uses global cooldown)
    const eligibilityCheck = await canTrain(horseId, discipline, reads);

    // Get additional status information with error handling
    let lastTrainingDateInDiscipline = null;
    let lastTrainingDateAny = null;

    try {
      lastTrainingDateInDiscipline = await reads.lastTrainingIn(discipline);
    } catch (error) {
      logger.warn(
        `[trainingController.getTrainingStatus] Error getting last training date: ${error.message}`,
      );
    }

    try {
      lastTrainingDateAny = await reads.lastTraining();
    } catch (error) {
      logger.warn(
        `[trainingController.getTrainingStatus] Error getting recent training: ${error.message}`,
      );
    }

    // The cooldown is Horse.trainingCooldown, the column the train call claims
    // (Equoria-w0qb7); the last session date is shown from TrainingLog (history).
    let cooldownEnd = null;
    // The horse's own score in this discipline (Equoria-t6rdk), so the training
    // popup previews the real "current + 5", never "0 + 5". Null for a name that
    // is no discipline.
    let score = null;
    // Equoria-i6lbj: the gain the next session will add, from the same two functions the
    // training transaction uses (5, +1 for an active Eager Learner, +1 when the trainer's
    // stars complete a point; a hidden or dormant trait is inert and never shows). With no
    // trainer there is no star point. Null when unknown.
    let expectedDisciplineGain = null;
    // Equoria-0oay8: a failed read is not swallowed. A status without the cooldown
    // would read as "Ready" for a horse that may be resting, so the error goes up to
    // the outer catch and the route answers 500.
    const horseRow = await reads.horse();
    cooldownEnd = activeTrainingCooldownEnd(horseRow?.trainingCooldown);
    // The same live age the eligibility verdict uses (Equoria-9tne4).
    const horseAge = horseRow ? liveHorseAgeYears(horseRow) : null;
    if (canonicalTrainingDiscipline(discipline)) {
      const stored = asFlagObject(horseRow?.disciplineScores)[discipline];
      score = Number.isFinite(stored) ? stored : 0;
      const gain = disciplineGainBreakdown(horseRow?.epigeneticModifiers, trainingDisciplineGain);
      const starShare = await reads.starShare();
      expectedDisciplineGain = starShare
        ? addTrainerStarGain(gain, starShare).disciplineGain.total
        : gain.total;
    }

    let cooldownInfo = null;
    if (cooldownEnd) {
      const remainingTime = cooldownEnd.getTime() - Date.now();
      cooldownInfo = {
        active: true,
        remainingDays: Math.ceil(remainingTime / (1000 * 60 * 60 * 24)),
        remainingHours: Math.ceil(remainingTime / (1000 * 60 * 60)),
        lastTrainingDate: lastTrainingDateAny,
      };
    } else if (lastTrainingDateAny) {
      cooldownInfo = {
        active: false,
        remainingDays: 0,
        remainingHours: 0,
        lastTrainingDate: lastTrainingDateAny,
      };
    }

    // Frontend reads `nextEligibleDate` per-discipline to compute the
    // global cooldown banner (components/horse/TrainingTab.tsx →
    // getGlobalCooldown): the column's value while the cooldown runs, else null.
    const nextEligibleDate = cooldownEnd ? cooldownEnd.toISOString() : null;

    const status = {
      eligible: eligibilityCheck.eligible,
      reason: eligibilityCheck.reason,
      ...(eligibilityCheck.code ? { code: eligibilityCheck.code } : {}),
      horseAge,
      score,
      expectedDisciplineGain,
      lastTrainingDate: lastTrainingDateInDiscipline, // Still show discipline-specific for UI
      nextEligibleDate, // ISO string when cooldown is active, null otherwise
      cooldown: cooldownInfo,
    };

    logger.info(
      `[trainingController.getTrainingStatus] Training status retrieved for horse ${horseId}: eligible=${status.eligible}`,
    );

    return status;
  } catch (error) {
    logger.error(
      `[trainingController.getTrainingStatus] Error getting training status: ${error.message}`,
    );
    throw new Error(`Training status check failed: ${error.message}`, { cause: error });
  }
}

/**
 * Route handler for POST /train endpoint
 * @param {Object} req - Express request object with horseId and discipline in body
 * @param {Object} res - Express response object
 */
async function trainRouteHandler(req, res) {
  try {
    const { horseId } = req.body;
    // The response reads the score under the canonical name (Equoria-i42xr).
    const discipline = canonicalTrainingDiscipline(req.body.discipline) ?? req.body.discipline;

    logger.info(
      `[trainingController.trainRouteHandler] Training request for horse ${horseId} in ${discipline}`,
    );

    // A request with no price is null, never undefined, so it is refused (Equoria-6ylxn.3).
    const result = await trainHorse(horseId, discipline, {
      actorUserId: req.user?.id ?? null,
      shownPrice: req.body.price ?? null,
    });

    if (result.success) {
      // Extract the updated score for the specific discipline
      const disciplineScores = asFlagObject(result.updatedHorse?.disciplineScores);
      const updatedScore = disciplineScores[discipline] || 0;

      // Use actual discipline score increase computed by trainHorse
      const actualIncrease = result.disciplineScoreIncrease ?? 5;

      // Format response with trait effects information.
      // Equoria-o1x6g: the route previously DROPPED the real awarded XP and the
      // authoritative disciplineScoreIncrease that trainHorse() already
      // computed, leaving the XP row wired to traitEffects.xpModifier (a
      // trait-only delta, not the award) and scoreGain recomputed client-side
      // (drifting from the real value). Surface both. Existing fields
      // (updatedScore, nextEligibleDate, traitEffects) keep their shape —
      // the frontend already relies on them (appliedTraits now holds authored labels). temperamentEffects was removed by
      // owner ruling 2026-10-21 (temperament has no training modifier).
      res.json({
        success: true,
        message: `${result.updatedHorse.name} trained in ${discipline}. +${actualIncrease} added.`,
        updatedScore,
        // Authoritative score delta computed by trainHorse: the total, never its parts.
        // null-coalesced to 5 above for the message; surface the same value as
        // a first-class field.
        disciplineScoreIncrease: actualIncrease,
        // Real awarded XP (post-trait, floor-1). null only if
        // trainHorse somehow omitted it (older return shape) — keep it explicit.
        xpAwarded: result.xpAwarded ?? null,
        trainingFee: result.trainingFee ?? 0, // Equoria-3kegj: the trainer fee charged
        // Equoria-issgt, Equoria-br8s1 (Codex desk-round-1203): players never read a
        // trait's numbers or code names. trainHorse's focusedStatGain and
        // disciplineGain breakdown stay internal; the total above is the approved
        // player-facing value. (Old contract: both were sent here.)
        nextEligibleDate: result.nextEligible,
        traitEffects: {
          // Only the traits that changed this session (trainHorse's applied results),
          // as authored labels, never stored ids (Equoria-suky9).
          appliedTraits: Object.values(playerTraitLabels(result.traitEffects?.appliedTraits)),
          xpModifier: result.traitEffects?.xpModifier ?? 0,
        },
      });
    } else {
      // Return failure response for ineligible training
      res.status(400).json({
        success: false,
        message: result.message,
        ...(result.code ? { code: result.code } : {}),
      });
    }
  } catch (error) {
    if (error instanceof PriceChangedError) {
      return sendPriceChanged(res, error);
    }
    logger.error(`[trainingController.trainRouteHandler] Error: ${error.message}`);
    if (error?.status === 503) {
      return res.status(503).json({
        success: false,
        message: error.message,
        ...(error.code ? { code: error.code } : {}),
      });
    }
    res.status(500).json({
      success: false,
      message: 'Failed to train horse',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error',
    });
  }
}

export { canTrain, trainHorse, getTrainingStatus, getTrainableHorses, trainRouteHandler };
