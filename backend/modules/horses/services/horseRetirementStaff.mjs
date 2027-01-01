/**
 * Retired horses keep no staff (Equoria-6p398.14).
 *
 * Owner rulings 2026-10-23 (Stacey):
 * - A horse is retired at age 21 or over on the game clock. There is no separate
 *   retire action.
 * - Its grooms, rider and trainer are removed from it automatically when it turns
 *   21, so no staff member is tied up on, or charged for, a retired horse.
 * - Exception: a mare still in foal when she turns 21 keeps her staff (and can
 *   still be fed and vetted, because the foal depends on it) until she foals.
 *   The foaling transaction then removes them.
 *
 * So the release has three doors: the nightly birthday write (`writeBirthdayTx`,
 * called by horseAgingSystem.updateHorseAge), the foaling claim
 * (`releaseStaffIfRetiredTx`, called by foalingService) and the undo of an outage
 * time-back, which makes a horse 21 again (Equoria-2eho9;
 * `releaseStaffIfBornRetiredTx`, by the staff module's retiredStaffPort). Each runs
 * inside the transaction that changes the horse, after that horse's row is
 * write-locked, and each judges the in-foal flag and the age on the locked row. That makes the birthday and
 * foaling doors safe against each other when the 00:05 aging and foaling jobs touch
 * the same mare: whichever commits second sees the other's write (READ
 * COMMITTED re-reads the row once the lock is granted).
 *
 * Assignments are ENDED, never deleted, exactly as a sale ends them
 * (marketplace horseTransferReconciliation): history survives. Lock order: the
 * horse row first (already locked by the caller), then staff assignment rows.
 */

import { retirementAgeYears } from '../../../constants/horseAgePolicy.mjs';
import { HorseRetiredError } from '../../../errors/HorseRetiredError.mjs';
import { getHorseAgeYears, liveHorseAgeYears } from '../../../utils/horseAge.mjs';

/**
 * End every active groom, rider and trainer assignment on one horse.
 *
 * @param {object} tx - interactive transaction client
 * @param {number} horseId - the locked horse's id
 * @returns {Promise<{ groomAssignmentsEnded: number, riderAssignmentsEnded: number, trainerAssignmentsEnded: number }>}
 */
async function releaseHorseStaff(tx, horseId) {
  const ended = { isActive: false };
  const grooms = await tx.groomAssignment.updateMany({
    where: { foalId: horseId, isActive: true },
    data: { ...ended, endDate: new Date() },
  });
  const riders = await tx.riderAssignment.updateMany({
    where: { horseId, isActive: true },
    data: ended,
  });
  const trainers = await tx.trainerAssignment.updateMany({
    where: { horseId, isActive: true },
    data: ended,
  });
  return {
    groomAssignmentsEnded: grooms.count,
    riderAssignmentsEnded: riders.count,
    trainerAssignmentsEnded: trainers.count,
  };
}

/**
 * The nightly birthday write. Sets the horse's age and, when this birthday is
 * its retirement and it is not in foal, releases its staff in the same
 * transaction.
 *
 * @param {object} tx - interactive transaction client
 * @param {{ horseId: number, age: number, retiring: boolean }} params
 * @returns {Promise<object|null>} the release counts, or null when nothing was released
 */
export async function writeBirthdayTx(tx, { horseId, age, retiring }) {
  const horse = await tx.horse.update({
    where: { id: horseId },
    data: { age },
    select: { inFoalSinceDate: true },
  });
  if (!retiring || horse.inFoalSinceDate !== null) {
    return null;
  }
  return releaseHorseStaff(tx, horseId);
}

/**
 * Release a horse's staff if it is retired. The caller holds the horse's row and
 * knows it is not in foal: foaling, once a mare's pregnancy has been claimed.
 *
 * @param {object} tx - interactive transaction client
 * @param {number} horseId
 * @returns {Promise<object|null>} the release counts, or null when she is not retired
 */
export async function releaseStaffIfRetiredTx(tx, horseId) {
  const horse = await tx.horse.findUnique({
    where: { id: horseId },
    select: { age: true, dateOfBirth: true },
  });
  // Equoria-66qkj: the live age, so a 21st birthday the nightly job has not
  // recorded yet already counts (utils/horseAge.mjs liveHorseAgeYears).
  if (!horse || liveHorseAgeYears(horse) < retirementAgeYears) {
    return null;
  }
  return releaseHorseStaff(tx, horseId);
}

/**
 * Release a horse's staff if its birth date makes it 21 or over, whatever its stored age says:
 * for a time-back undo, which has just put that birth date back (Equoria-2eho9). The stored age
 * can be years behind it when the nightly pass had stopped, and the undo leaves it so; the
 * nightly pass goes by the birth date too. The caller holds the horse's row and knows it is not
 * in foal.
 *
 * @param {object} tx - interactive transaction client
 * @param {number} horseId
 * @returns {Promise<object|null>} the release counts, or null when it is under 21
 */
export async function releaseStaffIfBornRetiredTx(tx, horseId) {
  const horse = await tx.horse.findUnique({
    where: { id: horseId },
    select: { dateOfBirth: true },
  });
  if (!horse || getHorseAgeYears(horse.dateOfBirth) < retirementAgeYears) {
    return null;
  }
  return releaseHorseStaff(tx, horseId);
}

/**
 * Owner ruling 2026-10-23 (Equoria-6p398.14 follow-up): a retired horse — 21 or
 * over and NOT in foal — is given no new groom, rider or trainer. A mare of 21+
 * still in foal is not retired from staff until she foals, so she may be.
 *
 * Call it inside the assignment transaction, before the assignment row is
 * written. It locks the horse row (`FOR UPDATE`; a no-op re-lock when the caller
 * already holds it), so the check and the new assignment are serialised against
 * the nightly birthday write, which locks the same row before releasing staff:
 * either the birthday commits first and this sees age 21, or this commits first
 * and the birthday's release ends the new assignment too. Lock order stays
 * Horse row, then staff rows. A missing horse is left to the caller's own
 * not-found handling.
 *
 * @param {object} tx - interactive transaction client
 * @param {number} horseId
 * @returns {Promise<void>}
 * @throws {HorseRetiredError} 400, code 'horseRetired'
 */
export async function assertHorseTakesNewStaffTx(tx, horseId) {
  const [horse] = await tx.$queryRaw`
    SELECT "age", "dateOfBirth", "inFoalSinceDate" FROM "horses" WHERE "id" = ${horseId} FOR UPDATE`;
  // Equoria-66qkj: the live age (a pending 21st birthday already counts).
  if (horse && liveHorseAgeYears(horse) >= retirementAgeYears && horse.inFoalSinceDate === null) {
    throw new HorseRetiredError();
  }
}
