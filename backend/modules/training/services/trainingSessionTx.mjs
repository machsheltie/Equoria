/**
 * The write side of one training session, as a single transaction
 * (Equoria-bvddn.17).
 *
 * A training session used to be separate autocommit writes (cooldown claim,
 * TrainingLog insert, a read-then-write of the discipline score, a
 * read-then-write of the gained stat, and the owner XP award), so a failure
 * part-way spent the week's cooldown with no gain, and a concurrent stat write
 * (e.g. a show payout) was overwritten by training's stale absolute value.
 *
 * Every write here commits or rolls back together, and the score gain is an
 * in-database increment on the committed row value. The horse is locked first and
 * updated once, with everything the session changes on it (Equoria-j480q): from a
 * second update on, PostgreSQL checks all the horse's references again, and the
 * breeder's account is not one this transaction holds. The caller computes all
 * inputs (modifiers, XP amount) before calling. Training never writes a horse
 * stat (owner rulings 2026-10-19 and 2026-10-21), with one exception: an active
 * Focused trait adds +2 to one of the discipline's three scoring stats, inside
 * this same transaction (Equoria-issgt, focusedTraining.mjs). An active Eager
 * Learner adds +1 to the discipline score gain, also inside it (Equoria-br8s1), and
 * the trainer's stars add 1 more now and then (Q-DESK-974 A, trainerStarGain.mjs):
 * the part-point waiting on the horse moves in the same UPDATE.
 *
 * Trainer fee (owner ruling 2026-10-22, Equoria-3kegj): the owner pays the
 * horse's assigned trainer the star level's price once, inside this transaction,
 * after the cooldown claim: a second click loses the claim and is never charged.
 * A trainer is required (owner ruling 2026-10-26, Equoria-r8a6h), so the trainer
 * is read and locked here too (Equoria-jt69g): with none, or when it cannot be
 * read, the session is refused and nothing is written.
 *
 * Shown price (Equoria-6ylxn.3): the fee is compared with the one the pressed button
 * showed, on those same locked rows, before the debit. Any other fee is refused and
 * nothing is written.
 *
 * Lock order: User, burn account, Horse, trainer, trainer assignment.
 */
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { addXpToUserCore } from '../../users/index.mjs';
import { recordWeeklyTaskProgressTx } from '../../events/index.mjs';
import {
  RetryableTransactionError,
  isRetryableTxError,
  withRetryableTxMapping,
} from '../../../utils/retryableTransaction.mjs';
import logger from '../../../utils/logger.mjs';
import { trainerRequiredReason, trainingRefusal } from './trainingEligibility.mjs';
import { focusedStatGain } from './focusedTraining.mjs';
import { disciplineGainBreakdown } from './eagerLearnerTraining.mjs';
import { addTrainerStarGain } from './trainerStarGain.mjs';
import { hiredStaffFee } from '../../../constants/staffLevels.mjs';
import {
  assertShownPrice,
  debitMoneyOrThrow,
  InsufficientFundsError,
  lockSystemAccountTx,
  recordTransactionTx,
  systemAccountBurn,
} from '../../economy/index.mjs';

/**
 * The per-training fee for a session with `trainer` (the horse's active
 * assigned trainer, or null): its star level's price, whenever the trainer was
 * hired (Equoria-nawn5, owner ruling q226). Null means there is nobody to train
 * the horse, never a free session.
 *
 * @param {object|null} trainer
 * @returns {{trainerId:number, trainerName:string, amount:number}|null}
 */
function trainingFeeFor(trainer) {
  const fee = trainer ? hiredStaffFee(trainer) : 0;
  if (!(fee > 0)) {
    return null;
  }
  return {
    trainerId: trainer.id,
    trainerName: `${trainer.firstName} ${trainer.lastName}`,
    amount: fee,
  };
}

/**
 * The horse's active, not-retired trainer, with the trainer row and its assignment
 * locked until the session commits (Equoria-jt69g). Unassigning, dismissing, retiring
 * and replacing a trainer all change the assignment row, so none can land between
 * this read and the fee. The trainer row holds the star level, which sets the fee, so
 * it is read under its own lock too (Equoria-6ylxn.3): a change under way is waited
 * for and its new fee is the one compared and charged. The trainer comes first and
 * then the assignment, the order assigning, letting go and retiring use
 * (Equoria-n7mxo). Between the two the trainer can only leave: giving the horse
 * another one needs the horse row this transaction holds.
 *
 * A failed read is not "no trainer": it throws a 503 coded trainerUnavailable.
 *
 * @param {object} tx - interactive transaction client, holding the horse row
 * @param {number} horseId
 * @returns {Promise<object|null>}
 */
async function lockAssignedTrainerTx(tx, horseId) {
  try {
    const [trainer] = await tx.$queryRaw`
      SELECT t."id", t."firstName", t."lastName", t."starLevel"
      FROM "trainer_assignments" a
      JOIN "trainers" t ON t."id" = a."trainerId"
      WHERE a."horseId" = ${horseId} AND a."isActive" AND NOT t."retired"
      ORDER BY a."id"
      LIMIT 1
      FOR SHARE OF t`;
    if (!trainer) {
      return null;
    }
    const assigned = await tx.$queryRaw`
      SELECT "id" FROM "trainer_assignments"
      WHERE "horseId" = ${horseId} AND "trainerId" = ${trainer.id} AND "isActive"
      FOR SHARE`;
    return assigned.length > 0 ? trainer : null;
  } catch (error) {
    if (isRetryableTxError(error)) {
      throw error; // withRetryableTxMapping answers it as "busy"
    }
    logger.error(
      `[trainingSessionTx.lockAssignedTrainerTx] Could not read the trainer of horse ${horseId}: ${error.message}`,
    );
    const unavailable = new RetryableTransactionError(
      "We couldn't reach your trainer, so nothing was charged. Please try again in a moment.",
    );
    unavailable.code = trainingRefusal.trainerUnavailable;
    unavailable.cause = error;
    throw unavailable;
  }
}

// A plain timestamp column holds UTC wall time. A Date bound into raw SQL would be converted in
// the session's time zone, so the instant goes in as text (horseFeedService.mjs does the same).
const utc = date => Prisma.sql`(${date.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;

// Thrown inside the transaction when the atomic cooldown claim loses the race,
// so every write already made in it rolls back; caught by identity below.
const cooldownClaimLost = Symbol('trainingCooldownClaimLost');
// Thrown when the horse changed hands before the claim (Equoria-kiwe5).
const ownershipLost = Symbol('trainingOwnershipLost');
// Thrown when the horse has no trainer once the session holds it (Equoria-jt69g).
const trainerGone = Symbol('trainingTrainerGone');

/** Said to a player whose horse was sold while the session was being recorded. */
export const horseNoLongerYoursReason = 'That horse is no longer yours. Please reload your stable.';

/**
 * @param {object} p
 * @param {number} p.horseId - parsed integer horse id
 * @param {string|null} p.ownerId - the paying player: receives the XP, pays the
 *   trainer fee, and must still own the horse for the claim to succeed (null: no
 *   XP, no fee, no ownership check)
 * @param {string} p.horseName
 * @param {string} p.discipline
 * @param {number} p.xpAmount - owner XP (>= 1)
 * @param {Date} p.cooldownNow - claim succeeds if trainingCooldown is null or <= this
 * @param {Date} p.nextEligible - the new trainingCooldown value
 * @param {number} p.disciplineScoreIncrease - the base gain; an active Eager Learner's
 *   +1 and a trainer-star point that is due are added inside the transaction (see
 *   disciplineGain in the result)
 * @param {unknown} [p.shownPrice] - the fee the pressed button showed (Equoria-6ylxn.3):
 *   anything but the fee now is refused, null included. Left out by callers with no
 *   button: no check.
 * @param {() => number} [p.rng] - random source in [0, 1) for Focused's stat pick
 * @returns {Promise<{trainingLog:object, updatedHorse:object, xpCore:object|null,
 *   trainingFee:number, focusedGain:{stat:string, amount:number}|null,
 *   disciplineGain:{base:number, eagerLearner:number, trainerStars?:number, total:number}}|{refused:string, code?:string}|null>}
 *   focusedGain is the Focused stat raise (null when none); trainingFee is the trainer fee charged (0 with no ownerId); null when the
 *   cooldown claim lost; { refused } when the horse changed hands, has no trainer
 *   (coded trainerRequired) or the owner cannot pay the fee (nothing was written
 *   in any of these).
 * @throws {RetryableTransactionError} 503 when the stable is busy, or coded
 *   trainerUnavailable when the trainer cannot be read (nothing was written)
 * @throws {PriceChangedError} the fee is no longer the shown one (nothing was written)
 */
export async function commitTrainingSession({
  horseId,
  ownerId,
  horseName,
  discipline,
  xpAmount,
  cooldownNow,
  nextEligible,
  disciplineScoreIncrease,
  shownPrice,
  rng = Math.random,
}) {
  // Set inside the transaction; the "Not enough EQ" refusal names it.
  let trainerFee = null;
  try {
    return await withRetryableTxMapping(
      prisma.$transaction(async tx => {
        // Lock order User -> Horse (codebase convention). The owner XP award is
        // part of the same session (Equoria-jvi3u's tx-aware core), so it is
        // written FIRST: if the cooldown claim then loses, or any later write
        // fails, the XP and its audit row roll back with everything else.
        let xpCore = null;
        if (ownerId) {
          xpCore = await addXpToUserCore(
            tx,
            ownerId,
            xpAmount,
            `Trained horse ${horseName} in ${discipline}`,
          );
        }

        // The burn account ahead of the horse, the order every money movement uses:
        // the fee is only known under the locks below, too late to take it in order.
        if (ownerId) {
          await lockSystemAccountTx(tx, systemAccountBurn);
        }

        // Equoria-0ihyi: atomic cooldown claim. The horse is held, then read by a new
        // statement, which sees what the last racer committed: only the first finds the
        // cooldown over, and holds the horse until its UPDATE below moves it forward; a
        // loser rolls back.
        // Equoria-kiwe5: the claim also requires the payer to still own the
        // horse, so a horse sold mid-request is not trained on the seller's
        // coins and the buyer's week is not used.
        // Equoria-br8s1: the trait lists come from this locked row, so an active Eager
        // Learner or Focused cannot change between check and write. The trainer-star
        // part-point is hidden, so it is named.
        await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horseId} FOR NO KEY UPDATE`;
        const claimed = await tx.horse.findFirst({
          where: {
            id: horseId,
            ...(ownerId ? { userId: ownerId } : {}),
            OR: [{ trainingCooldown: null }, { trainingCooldown: { lte: cooldownNow } }],
          },
          select: { epigeneticModifiers: true, trainerStarCarry: true },
        });
        if (!claimed) {
          if (ownerId) {
            const current = await tx.horse.findUnique({
              where: { id: horseId },
              select: { userId: true },
            });
            if (current?.userId !== ownerId) {
              throw ownershipLost;
            }
          }
          throw cooldownClaimLost;
        }

        // Equoria-jt69g: the trainer the horse has NOW trains it and is paid.
        // None: refused, whatever the caller's earlier check saw.
        // The same row sets the fee and the star share (Q-DESK-974 A).
        const trainer = await lockAssignedTrainerTx(tx, horseId);
        trainerFee = trainingFeeFor(trainer);
        if (!trainerFee) {
          throw trainerGone;
        }
        if (shownPrice !== undefined) {
          assertShownPrice(shownPrice, trainerFee.amount);
        }

        // Equoria-3kegj: the trainer's per-training fee, on the User row this
        // transaction already holds. An owner who cannot pay rolls everything
        // back ({ refused }).
        const trainingFee = ownerId ? trainerFee.amount : 0;
        if (trainingFee > 0) {
          const feeMetadata = { trainerId: trainerFee.trainerId, horseId, discipline };
          await debitMoneyOrThrow(tx, {
            userId: ownerId,
            amount: trainerFee.amount,
            systemAccount: systemAccountBurn,
            category: 'trainingFeeBurn',
            description: `Training fee — ${trainerFee.trainerName}`,
            metadata: feeMetadata,
          });
          await recordTransactionTx(tx, {
            userId: ownerId,
            type: 'debit',
            amount: trainerFee.amount,
            category: 'trainingFee',
            description: `${trainerFee.trainerName} trained ${horseName} in ${discipline}`,
            metadata: feeMetadata,
          });
        }

        const { disciplineGain, carryAfter } = addTrainerStarGain(
          disciplineGainBreakdown(claimed.epigeneticModifiers, disciplineScoreIncrease),
          { starLevel: trainer.starLevel, carry: claimed.trainerStarCarry },
        );
        const scoreIncrease = disciplineGain.total;

        // Equoria-issgt: an ACTIVE Focused adds +2 to one randomly chosen scoring
        // stat of this discipline. The column name is one of the discipline table's
        // own stats (getDisciplineStats), never anything the player sent.
        const focusedGain = focusedStatGain(claimed.epigeneticModifiers, discipline, rng);
        const focusedStat = focusedGain && Prisma.raw(`"${focusedGain.stat}"`);
        const raiseFocusedStat = focusedGain
          ? Prisma.sql`, ${focusedStat} = ${focusedStat} + ${focusedGain.amount}`
          : Prisma.empty;

        // The one write to the horse (Equoria-j480q): cooldown, score, star share and
        // the Focused stat. updatedAt is named: only Prisma's own updates set it.
        // disciplineScores[discipline] += increase, on the committed value.
        // A non-object column (null / array / scalar) starts from {} — the
        // same four-part guard asFlagObject applies on the read side.
        // RETURNING gives the score this increment produced, so the session's
        // log row records the real before/after pair (Equoria-ky2ob).
        const [scoreRow] = await tx.$queryRaw(Prisma.sql`
          UPDATE "horses" SET "disciplineScores" = jsonb_set(
            CASE WHEN jsonb_typeof("disciplineScores") = 'object' THEN "disciplineScores" ELSE '{}'::jsonb END,
            ARRAY[${discipline}]::text[],
            to_jsonb(COALESCE(("disciplineScores" ->> ${discipline})::numeric, 0) + ${scoreIncrease}),
            true),
            "trainerStarCarry" = ${carryAfter},
            "trainingCooldown" = ${utc(nextEligible)},
            "updatedAt" = ${utc(new Date())}
            ${raiseFocusedStat}
          WHERE "id" = ${horseId}
          RETURNING ("disciplineScores" ->> ${discipline})::numeric AS "scoreAfter"`);

        // The columns hold whole scores; a legacy fractional score is not
        // representable, so that session records no pair rather than a
        // rounded one.
        const after = Number(scoreRow?.scoreAfter);
        const before = after - scoreIncrease;
        const recorded = Number.isInteger(after) && Number.isInteger(before);

        const trainedAt = new Date();
        const trainingLog = await tx.trainingLog.create({
          data: {
            horseId,
            discipline,
            trainedAt,
            scoreBefore: recorded ? before : null,
            scoreAfter: recorded ? after : null,
          },
        });

        // Equoria-m1wpx: the weekly "train a horse" task counts this session.
        if (ownerId) {
          await recordWeeklyTaskProgressTx(tx, {
            userId: ownerId,
            kind: 'trainHorse',
            horseId,
            at: trainedAt,
          });
        }

        const updatedHorse = await tx.horse.findUnique({
          where: { id: horseId },
          include: { breed: true, user: true },
        });

        return { trainingLog, updatedHorse, xpCore, trainingFee, focusedGain, disciplineGain };
      }),
      { message: 'The stable is busy right now, please try training again in a moment.' },
    );
  } catch (txError) {
    if (txError === cooldownClaimLost) {
      return null;
    }
    if (txError === ownershipLost) {
      return { refused: horseNoLongerYoursReason };
    }
    if (txError === trainerGone) {
      return {
        refused: trainerRequiredReason(horseName),
        code: trainingRefusal.trainerRequired,
      };
    }
    if (txError instanceof InsufficientFundsError && trainerFee) {
      return {
        refused: `Not enough EQ to pay ${trainerFee.trainerName}'s training fee of ${trainerFee.amount.toLocaleString('en-US')} EQ`,
      };
    }
    throw txError;
  }
}
