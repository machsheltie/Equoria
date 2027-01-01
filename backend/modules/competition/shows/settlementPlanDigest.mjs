/**
 * The digest that ties the owner's Run Show to the Test Run before it (Equoria-ehlbj). Moved
 * unchanged from showQuarantineResolution.mjs (Equoria-gs41g, file-size gate).
 */

import { createHash } from 'node:crypto';

/** The digest of what a plan pays, so Run Show only runs what was tested. */
export function planDigest(show, plan) {
  const payload = JSON.stringify({
    showId: show.id,
    kind: plan.kind,
    placements: plan.pending.map(p => [p.staged.horseId, p.staged.placement, p.prize]),
    vanished: (plan.vanished ?? []).map(p => [p.staged.horseId, p.staged.placement, p.prize]),
    unpaidPrizeShare: plan.unpaidPrizeShare,
    prizeRefund: plan.prizeRefund,
    prizeEscrow: show.prizeEscrow,
    feeEscrow: show.feeEscrow,
  });
  return createHash('sha256').update(payload).digest('hex');
}
