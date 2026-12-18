/**
 * A Parade pays its whole pot to the horses that placed (Q-DESK-525, Q-DESK-551). A placed
 * horse that is gone before a recovery or an owner's Run Show (its entry and result rows go
 * with it) still earned its share: it is paid to the player who entered it, from the escrow,
 * with no result row (the horse is gone) and never twice (Equoria-3s28k, Codex qrkmj-r5).
 *
 * "Already paid" is read from the payout's ledger row, not from the result row: the result
 * row is deleted with the horse, the ledger row is the entrant's and stays.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import { systemAccountShowEscrow, debitSystemAccountOrThrow } from '../../economy/index.mjs';
import { addXpToUserCore } from '../../users/index.mjs';
import { calculateParadePrize, computePlacementAwards } from '../rules/competitionRewards.mjs';
import { lockUserRowsTx, takeEscrowedPrizeInTx } from './showEscrowTx.mjs';

const payoutCategory = 'showPayoutPrize';

/** The placings a show's payouts already reached a player for: `[{ userId, placement }]`. */
export async function readPaidPlacings(client, showId) {
  const rows = await client.userTransaction.findMany({
    where: { category: payoutCategory, metadata: { path: ['showId'], equals: showId } },
    select: { userId: true, metadata: true },
  });
  return rows.map(row => ({ userId: row.userId, placement: row.metadata?.placement }));
}

/**
 * Split off the staged placings whose horse is gone. Every one is skipped by the horse-bound
 * settlement; a Parade's unpaid ones come back in `vanished` with their share.
 *
 * @returns {{ skipped: Set<number>, vanished: Array<{ staged: object, prize: number }> }}
 */
export function planVanishedPlacings({ show, ordering, results, entries, paidPlacings = [] }) {
  const skipped = new Set(results.map(r => r.horseId));
  const stillEntered = new Set(entries.map(e => e.horseId));
  const vanished = [];
  for (const staged of ordering) {
    if (stillEntered.has(staged.horseId) || skipped.has(staged.horseId)) {
      continue;
    }
    skipped.add(staged.horseId);
    const paid = paidPlacings.some(
      p => p.userId === staged.userId && p.placement === staged.placement,
    );
    const prize = calculateParadePrize(Math.max(0, show.prize), staged.placement, ordering.length);
    if (show.showType === 'parade' && !paid && prize > 0) {
      vanished.push({ staged, prize });
    }
  }
  return { skipped, vanished };
}

/**
 * The owner XP a normal placing earns (20/15/10, never doubled), once per show + placing: the
 * XpEvent row is the record, written in the caller's transaction under the entrant's row lock.
 * The reason text is the once-only key. Returns whether it granted the XP.
 */
async function grantVanishedOwnerXpInTx(tx, showId, userId, placement) {
  const ownerXp = computePlacementAwards(placement).userXp;
  if (!(ownerXp > 0)) {
    return false;
  }
  const reason = `Parade ${showId} placing ${placement}: owner XP for a placed horse that was gone before payout`;
  const given = await tx.xpEvent.findFirst({ where: { userId, reason }, select: { id: true } });
  if (given) {
    return false;
  }
  await addXpToUserCore(tx, userId, ownerXp, reason);
  return true;
}

/** Pay one vanished placing's share to its entrant, inside the caller's transaction. */
export async function payVanishedParadeShareInTx(tx, show, staged, prize) {
  await lockUserRowsTx(tx, [staged.userId]);
  const already = await readPaidPlacings(tx, show.id);
  if (already.some(p => p.userId === staged.userId && p.placement === staged.placement)) {
    // Paid already (the first deploy paid coins without the XP): never the coins again, the XP once.
    await grantVanishedOwnerXpInTx(tx, show.id, staged.userId, staged.placement);
    return 0;
  }
  const paid = await takeEscrowedPrizeInTx(tx, show, prize, staged);
  if (paid !== prize) {
    throw new Error(
      `Show ${show.id}: escrow cannot cover the ${prize}-coin share of vanished placing ${staged.placement}`,
    );
  }
  await debitSystemAccountOrThrow(tx, systemAccountShowEscrow, paid, {
    category: payoutCategory,
    description: `Prize payout for show ${show.id}, placement ${staged.placement}`,
    linkedUserId: staged.userId,
    metadata: { showId: show.id, placement: staged.placement, horseGone: true },
  });
  await tx.user.update({ where: { id: staged.userId }, data: { money: { increment: paid } } });
  await grantVanishedOwnerXpInTx(tx, show.id, staged.userId, staged.placement);
  return paid;
}

/**
 * Repair (Equoria-3s28k, Codex r14): the first deploy paid a vanished placing's coins (ledger row
 * with horseGone: true) without the owner XP, and a show it finished no longer holds the staged
 * ordering the recovery reads, so the nightly recovery never revisits it; the nightly show job calls this. This reads the ledger rows
 * instead and grants each missing XP once, one transaction per placing, under the entrant's lock.
 * Safe to run every night: a placing that has its XpEvent is skipped.
 *
 * @returns {Promise<number>} how many placings it granted XP to
 */
export async function repairVanishedShareOwnerXp({ showIds = null } = {}) {
  const rows = await prisma.userTransaction.findMany({
    where: { category: payoutCategory, metadata: { path: ['horseGone'], equals: true } },
    select: { userId: true, metadata: true },
  });
  let granted = 0;
  for (const { userId, metadata } of rows) {
    const { showId, placement } = metadata ?? {};
    if (!Number.isInteger(showId) || !Number.isInteger(placement)) {
      continue;
    }
    if (showIds && !showIds.includes(showId)) {
      continue;
    }
    granted += await prisma.$transaction(async tx => {
      await lockUserRowsTx(tx, [userId]);
      return (await grantVanishedOwnerXpInTx(tx, showId, userId, placement)) ? 1 : 0;
    });
  }
  return granted;
}

/** The executor's recovery: one vanished placing, one transaction. */
export function settleVanishedParadeShare(show, staged, prize) {
  return prisma.$transaction(tx => payVanishedParadeShareInTx(tx, show, staged, prize));
}

/** The recovery's payout jobs for the vanished placings (see payOutPlacements). */
export function vanishedShareJobs(show, vanished = []) {
  return vanished.map(({ staged, prize }) => ({
    staged,
    run: () => settleVanishedParadeShare(show, staged, prize),
  }));
}

/**
 * What a recovery of a half-settled show still has to pay: the horse-bound placings (everything
 * not in `skipped`), the vanished Parade shares, and how many placings that is in all.
 */
export async function planRecoveredPlacings(show, ordering) {
  const results = await prisma.competitionResult.findMany({
    where: { showId: show.id },
    select: { horseId: true },
  });
  const paidPlacings = await readPaidPlacings(prisma, show.id);
  const { skipped, vanished } = planVanishedPlacings({
    show,
    ordering,
    results,
    entries: show.entries,
    paidPlacings,
  });
  const unpaid = ordering.filter(s => !skipped.has(s.horseId)).length + vanished.length;
  return { skipped, vanished, unpaid };
}
