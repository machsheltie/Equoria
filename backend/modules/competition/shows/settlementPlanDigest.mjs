/**
 * The digest that ties the owner's Run Show to the Test Run before it (Equoria-ehlbj). Its
 * own file since Equoria-gs41g (file-size gate).
 */

import { createHash } from 'node:crypto';
import { vanishedAwardsGivenInTx } from './vanishedShare.mjs';

/**
 * The digest of what a plan pays, so Run Show only runs what was tested. A placing whose horse is
 * gone can get its experience or theme pieces from a recovery that began before the quarantine,
 * and the plan does not show it: what it already has is part of the digest (Equoria-gs41g). Read
 * before the settlement writes anything, under the locks it holds.
 */
export async function planDigest(tx, show, plan) {
  const vanished = [];
  for (const { staged, prize } of plan.vanished ?? []) {
    const given = await vanishedAwardsGivenInTx(tx, show, staged);
    vanished.push([staged.horseId, staged.placement, prize, given]);
  }
  const payload = JSON.stringify({
    showId: show.id,
    kind: plan.kind,
    placements: plan.pending.map(p => [p.staged.horseId, p.staged.placement, p.prize]),
    vanished,
    unpaidPrizeShare: plan.unpaidPrizeShare,
    prizeRefund: plan.prizeRefund,
    prizeEscrow: show.prizeEscrow,
    feeEscrow: show.feeEscrow,
  });
  return createHash('sha256').update(payload).digest('hex');
}
