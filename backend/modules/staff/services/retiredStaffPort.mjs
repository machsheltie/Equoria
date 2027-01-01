/**
 * The port a time-back undo releases a retired horse's staff through (Equoria-2eho9).
 *
 * What retirement ends is the horses module's rule (horseRetirementStaff.mjs). The horses module
 * imports the staff barrel, so staff cannot import horses without a module cycle. The app layer
 * hands the staff module the rule once at start-up: backend/app/routers.mjs calls
 * registerRetiredStaffRelease (as it does for studRequestPort.mjs).
 */

let releaseIfRetired = null;

/**
 * @param {(tx: object, horseId: number, now?: Date) => Promise<object|null>} releaseStaffIfRetiredTx
 */
export function registerRetiredStaffRelease(releaseStaffIfRetiredTx) {
  releaseIfRetired = releaseStaffIfRetiredTx;
}

/**
 * Release one horse's staff if it is 21 or over on the Eastern day of `now`, inside `tx`, which
 * holds the horse's row; throws when not registered.
 */
export async function releaseRetiredHorseStaffTx(tx, horseId, now) {
  if (!releaseIfRetired) {
    throw new Error('Releasing a retired horse’s staff was not registered at start-up');
  }
  return releaseIfRetired(tx, horseId, now);
}
