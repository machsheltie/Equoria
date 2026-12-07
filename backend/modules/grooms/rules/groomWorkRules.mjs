/**
 * groomWorkRules.mjs — may this groom work right now? (Equoria-mwjst)
 *
 * Owned by the grooms module (Equoria-car5d.5 moved it out of backend/utils): the
 * grooms care paths re-export it from groomEngagementService, and the conformation
 * entry transaction and the shared entry rules read it through the grooms barrel
 * to check the presenting groom. One rule, one place. Pure: no imports.
 */

/**
 * May this groom groom a horse right now?
 *
 * PURE, and takes the groom row the caller already fetched, so adding the check
 * to a care path costs no extra query. The three refusals, in the order a caller
 * should report them:
 *   - retired      — the game ended their career (Equoria-m9lz1).
 *   - inactive     — `isActive: false`.
 *   - fee unpaid   — the player's grace period: "The groom can't groom horse until
 *                    paid for that week but they don't officially lose the groom
 *                    once until they fail to pay for a whole week."
 *
 * @param {{ retired?: boolean, isActive?: boolean, feeUnpaidSince?: Date|null, name?: string }} groom
 * @returns {{ allowed: boolean, reason: string|null, code: string|null }}
 */
export function checkGroomMayWork(groom) {
  if (!groom) {
    return { allowed: false, reason: 'Groom not found', code: 'notFound' };
  }
  if (groom.retired) {
    return {
      allowed: false,
      reason: `${groom.name ?? 'This groom'} has retired and can no longer work.`,
      code: 'retired',
    };
  }
  if (groom.isActive === false) {
    return {
      allowed: false,
      reason: `${groom.name ?? 'This groom'} is not currently working.`,
      code: 'inactive',
    };
  }
  if (groom.feeUnpaidSince) {
    return {
      allowed: false,
      reason:
        `${groom.name ?? 'This groom'} is waiting on this week's fee and cannot work until it ` +
        'is paid. They stay on your staff for one week; after a full week unpaid they return to ' +
        'the grooms for hire.',
      code: 'feeUnpaid',
    };
  }
  return { allowed: true, reason: null, code: null };
}
