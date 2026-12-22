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
 * in-database increment on the committed row value. The caller computes all
 * inputs (modifiers, XP amount) before calling. Training never writes a horse
 * stat (owner rulings 2026-10-19 and 2026-10-21), with one exception: an active
 * Focused trait adds +2 to one of the discipline's three scoring stats, inside
 * this same transaction (Equoria-issgt, focusedTraining.mjs). An active Eager
 * Learner adds +1 to the discipline score gain, also inside it (Equoria-br8s1).
 *
 * Trainer fee (owner ruling 2026-10-22, Equoria-3kegj): when the horse trains
 * with an assigned trainer, the owner pays that trainer's advertised
 * per-training fee (the star level's price) once, inside this transaction. The
 * debit is taken before the cooldown claim, so a second click or a retry that
 * loses the claim rolls its debit back: one charge, one training per week.
 */
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { addXpToUserCore } from '../../users/index.mjs';
import { recordWeeklyTaskProgressTx } from '../../events/index.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { focusedStatGain } from './focusedTraining.mjs';
import { disciplineGainBreakdown } from './eagerLearnerTraining.mjs';
import { hiredStaffFee } from '../../../constants/staffLevels.mjs';
import {
  debitMoneyOrThrow,
  InsufficientFundsError,
  recordTransactionTx,
  systemAccountBurn,
} from '../../economy/index.mjs';

/**
 * The per-training fee for a session with `trainer` (the horse's active
 * assigned trainer, or null): its star level's price. No trainer,
 * no fee. Retirement ends a trainer's assignments, so a retired trainer here is
 * a defensive dead-end and is never paid.
 *
 * @param {object|null} trainer
 * @returns {{trainerId:number, trainerName:string, amount:number}|null}
 */
export function trainingFeeFor(trainer) {
  // Equoria-nawn5, owner ruling q226: the per-session price is the trainer's star
  // level's price, whenever the trainer was hired.
  const fee = trainer ? hiredStaffFee(trainer) : 0;
  if (!trainer || trainer.retired === true || !(fee > 0)) {
    return null;
  }
  return {
    trainerId: trainer.id,
    trainerName: `${trainer.firstName} ${trainer.lastName}`,
    amount: fee,
  };
}

// Thrown inside the transaction when the atomic cooldown claim loses the race,
// so every write already made in it rolls back; caught by identity below.
const cooldownClaimLost = Symbol('trainingCooldownClaimLost');
// Thrown when the horse changed hands before the claim (Equoria-kiwe5).
const ownershipLost = Symbol('trainingOwnershipLost');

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
 * @param {number} p.disciplineScoreIncrease - the flat base gain; an active Eager
 *   Learner's +1 is added inside the transaction (see disciplineGain in the result)
 * @param {() => number} [p.rng] - random source in [0, 1) for Focused's stat pick
 * @param {{trainerId:number, trainerName:string, amount:number}|null} [p.trainerFee] -
 *   the assigned trainer's advertised per-training fee, charged to ownerId
 *   (null or a non-positive amount: nothing is charged)
 * @returns {Promise<{trainingLog:object, updatedHorse:object, xpCore:object|null,
 *   trainingFee:number, focusedGain:{stat:string, amount:number}|null,
 *   disciplineGain:{base:number, eagerLearner:number, total:number}}|{refused:string}|null>}
 *   focusedGain is the Focused stat raise (null when none); trainingFee is the trainer fee charged (0 when none); null when the
 *   cooldown claim lost; { refused } when the owner cannot pay the trainer fee
 *   (nothing was written in either case).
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
  trainerFee = null,
  rng = Math.random,
}) {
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

        // Equoria-3kegj: the trainer's per-training fee, on the User row this
        // transaction already holds (lock order User -> Horse -> staff). An
        // owner who cannot pay rolls everything back ({ refused }).
        const trainingFee = ownerId && trainerFee && trainerFee.amount > 0 ? trainerFee.amount : 0;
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

        // Equoria-0ihyi: atomic cooldown claim. Only the first racer flips
        // trainingCooldown forward and gets count===1; a loser rolls back.
        // Equoria-kiwe5: the claim also requires the payer to still own the
        // horse, so a horse sold mid-request is not trained on the seller's
        // coins and the buyer's week is not used.
        const claim = await tx.horse.updateMany({
          where: {
            id: horseId,
            ...(ownerId ? { userId: ownerId } : {}),
            OR: [{ trainingCooldown: null }, { trainingCooldown: { lte: cooldownNow } }],
          },
          data: { trainingCooldown: nextEligible },
        });
        if (claim.count === 0) {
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

        // Equoria-br8s1: the trait lists are read on the row this transaction has
        // just claimed (locked), so an active Eager Learner cannot change between
        // check and write. The +1 commits or rolls back with the score below.
        const traitRow = await tx.horse.findUnique({
          where: { id: horseId },
          select: { epigeneticModifiers: true },
        });
        const disciplineGain = disciplineGainBreakdown(
          traitRow?.epigeneticModifiers,
          disciplineScoreIncrease,
        );
        const scoreIncrease = disciplineGain.total;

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
            true)
          WHERE "id" = ${horseId}
          RETURNING ("disciplineScores" ->> ${discipline})::numeric AS "scoreAfter"`);

        // The columns hold whole scores; a legacy fractional score is not
        // representable, so that session records no pair rather than a
        // rounded one.
        const after = Number(scoreRow?.scoreAfter);
        const before = after - scoreIncrease;
        const recorded = Number.isInteger(after) && Number.isInteger(before);

        // Equoria-issgt: an ACTIVE Focused adds +2 to one randomly chosen scoring
        // stat of this discipline. Read on the row this transaction has just
        // claimed (locked), so the trait cannot change between check and write;
        // it commits or rolls back with the cooldown claim, the score and the log.
        const focusedGain = focusedStatGain(traitRow?.epigeneticModifiers, discipline, rng);
        if (focusedGain) {
          await tx.horse.update({
            where: { id: horseId },
            data: { [focusedGain.stat]: { increment: focusedGain.amount } },
          });
        }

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
    if (txError instanceof InsufficientFundsError && trainerFee) {
      return {
        refused: `Not enough EQ to pay ${trainerFee.trainerName}'s training fee of ${trainerFee.amount.toLocaleString('en-US')} EQ`,
      };
    }
    throw txError;
  }
}
