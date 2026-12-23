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
 *   - fee unpaid   — some week is owed: "The groom can't groom horse until paid for
 *                    that week but they don't officially lose the groom once until
 *                    they fail to pay for a whole week." Every owed week, even when
 *                    this one is paid (owner ruling Q-DESK-1017 B).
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
        `${groom.name ?? 'This groom'} cannot work: this week's fee or an older one is owed. ` +
        'They work again once every owed week is paid.',
      code: 'feeUnpaid',
    };
  }
  return { allowed: true, reason: null, code: null };
}
