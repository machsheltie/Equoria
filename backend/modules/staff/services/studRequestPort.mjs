/**
 * The port a time-back declines a stallion's pending stud requests through (Equoria-wa1ze).
 *
 * What happens to them when he leaves stud is the horses module's rule (owner ruling S-Q2,
 * 2026-10-16). The horses module imports the staff barrel, so staff cannot import horses
 * without a module cycle. The app layer hands the staff module the rule once at start-up:
 * backend/app/routers.mjs calls registerStudRequestDecline (as it does for
 * contentRulesPort.mjs and horseTraitViewPort.mjs).
 */

let declineForSire = null;

/**
 * @param {(tx: object, params: { sireId: number, reason: string, lockedOwnerIds?: Set<string> }) => Promise<object[]>} declinePendingRequestsForSire
 */
export function registerStudRequestDecline(declinePendingRequestsForSire) {
  declineForSire = declinePendingRequestsForSire;
}

/**
 * Decline every pending request on a stallion inside `tx`; throws when not registered.
 * @returns {Promise<Array<{ userId: string, type: string, payload: object }>>} the
 *   notifications written, for the caller to finalize after its commit
 */
export async function declineStudRequestsTx(tx, params) {
  if (!declineForSire) {
    throw new Error('Declining stud requests was not registered at start-up');
  }
  return declineForSire(tx, params);
}
