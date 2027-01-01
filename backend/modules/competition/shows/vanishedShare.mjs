/**
 * A placed horse that is gone before a recovery or an owner's Run Show (its entry and result
 * rows go with it) still earned its share: it is paid to the player who entered it, from the
 * escrow, with no result row (the horse is gone) and never twice. Every show type: Parades
 * (Equoria-3s28k, Codex qrkmj-r5), player-hosted and club shows (Equoria-0mnse, Q-DESK-950).
 * The owner XP for the place goes with it, once, in every show type (Q-DESK-972, Equoria-74dda),
 * and the player gets the ordinary placing notice of what the place won (Equoria-ct49n).
 *
 * "Already paid" is read from the payout's ledger row, not from the result row: the result
 * row is deleted with the horse, the ledger row is the entrant's and stays.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { systemAccountShowEscrow, debitSystemAccountOrThrow } from '../../economy/index.mjs';
import { addXpToUserCore } from '../../users/index.mjs';
import { grantThemeShowMaterialTx, themeShowMaterialKey } from '../../crafting/index.mjs';
import { computePlacementAwards, isThemeShow } from '../rules/competitionRewards.mjs';
import { withEventClassTx } from './gamePaidPrize.mjs';
import { ownerPlacementXpReason } from '../services/competitionAwards.mjs';
import { lockUserRowsTx, takeEscrowedPrizeInTx } from './showEscrowTx.mjs';
import { lockClubRowTx, refundUnpaidPrizeShareToPayerInTx } from './clubShowService.mjs';
import {
  payoutUserIds,
  planPlacementPayouts,
  readRecoverableOrdering,
  recordFailedSettlementAttempt,
} from './showSettlementRecovery.mjs';
import { announcePlacement } from './placementNotice.mjs';

const payoutCategory = 'showPayoutPrize';

/** Most ledger rows the nightly XP repair checks for their XpEvent in one read. */
const repairReadSize = 1000;

/** The placings a show's payouts already reached a player for: `[{ userId, placement, horseGone }]`. */
export async function readPaidPlacings(client, showId) {
  const rows = await client.userTransaction.findMany({
    where: { category: payoutCategory, metadata: { path: ['showId'], equals: showId } },
    select: { userId: true, metadata: true },
  });
  return rows.map(({ userId, metadata }) => ({
    userId,
    placement: metadata?.placement,
    horseGone: metadata?.horseGone === true,
  }));
}

/**
 * What a recovery of a half-settled show still has to pay. A placing with a result row, or one
 * whose horse is gone and whose entrant already has the payout's ledger row, is settled. The
 * others are planned together by planPlacementPayouts, so a vanished placing's share is never
 * counted into a short field's unpaid share; then those whose horse is gone are split off. One
 * of these is owed something when its place has a prize or experience: a free show pays no coins,
 * but its top three still earn the experience (Q-DESK-987 A, Equoria-82aqy). Such a placing has
 * no ledger row, so it is planned at every recovery; its XpEvent keeps it from being given twice.
 *
 * @returns {{ pending: Array<{ staged: object, prize: number }>,
 *   vanished: Array<{ staged: object, prize: number }>, unpaidPrizeShare: number }}
 */
export function planVanishedPlacings({ show, ordering, results, entries, paidPlacings = [] }) {
  const settled = new Set(results.map(r => r.horseId));
  const stillEntered = new Set(entries.map(e => e.horseId));
  for (const staged of ordering) {
    const paid = paidPlacings.some(
      p => p.userId === staged.userId && p.placement === staged.placement,
    );
    if (paid && !stillEntered.has(staged.horseId)) {
      settled.add(staged.horseId);
    }
  }
  const { pending, unpaidPrizeShare } = planPlacementPayouts(show, ordering, settled);
  return {
    pending: pending.filter(p => stillEntered.has(p.staged.horseId)),
    vanished: pending.filter(
      p =>
        !stillEntered.has(p.staged.horseId) &&
        (p.prize > 0 || computePlacementAwards(p.staged.placement).userXp > 0),
    ),
    unpaidPrizeShare,
  };
}

/**
 * The XpEvent reason of a vanished placing's owner XP. It is the once-only key, so its wording
 * must never change: a changed text would give every past placing its XP again.
 */
const vanishedXpReason = ({ showId, placement, isParade }) =>
  `${isParade ? 'Parade' : 'Show'} ${showId} placing ${placement}: owner XP for a placed horse that was gone before payout`;

/** Whether a vanished placing's own XpEvent is there. */
async function vanishedXpGivenInTx(tx, placing) {
  const where = { userId: placing.userId, reason: vanishedXpReason(placing) };
  return (await tx.xpEvent.findFirst({ where, select: { id: true } })) !== null;
}

/**
 * The owner XP a normal placing earns (20/15/10, never doubled), once per show + placing: the
 * XpEvent row is the record, written in the caller's transaction under the entrant's row lock.
 * Returns whether it granted the XP.
 */
async function grantVanishedOwnerXpInTx(tx, placing) {
  const ownerXp = computePlacementAwards(placing.placement).userXp;
  if (!(ownerXp > 0)) {
    return false;
  }
  if (await vanishedXpGivenInTx(tx, placing)) {
    return false;
  }
  await addXpToUserCore(tx, placing.userId, ownerXp, vanishedXpReason(placing));
  return true;
}

/**
 * Whether the ordinary payout already gave this placing its owner XP before the horse went. Asked
 * only of a placing that got no coins (an escrow that cannot cover it): one that got coins has
 * its ledger row to say so, but the result row went with the horse. The ordinary payout writes
 * its XpEvent in its own transaction and names the show in it, so that event answers for this
 * show and place alone; another show's never does (Codex r80).
 *
 * Decision for events from before the payout named its show: one for the same place, horse name
 * and discipline, written since this show ran, may be this show's own. The result row that would
 * tell is gone, and another show's result can only hint at whose event it is (a horse is renamed
 * or deleted), so the XP is withheld rather than risk giving it twice. That can only concern a
 * show that ran before the fix was deployed: no such event is written since.
 */
async function ordinaryOwnerXpGivenInTx(tx, show, staged) {
  if (!show.executedAt) {
    return false; // never run, so no placing was ever settled
  }
  const placing = [staged.placement, staged.horseName, show.discipline];
  const given = await tx.xpEvent.findFirst({
    where: {
      userId: staged.userId,
      OR: [
        { reason: ownerPlacementXpReason(...placing, show.id) },
        { reason: ownerPlacementXpReason(...placing), timestamp: { gte: show.executedAt } },
      ],
    },
    select: { id: true },
  });
  return given !== null;
}

/** One vanished placing as its XpEvent names it. */
const placingOf = (show, { userId, placement }) => ({
  showId: show.id,
  userId,
  placement,
  isParade: show.showType === 'parade',
});

/**
 * Which awards of a vanished placing were given already: the same records payVanishedShareInTx
 * gives each of them by, read only. Coins have a ledger row, which takes the placing out of the
 * plan itself; these do not. Call it under the show and player locks the payout takes.
 *
 * @returns {Promise<{ vanishedXp: boolean, ordinaryXp: boolean, material: boolean }>}
 */
export async function vanishedAwardsGivenInTx(tx, show, staged) {
  const sourceKey = themeShowMaterialKey(show.id, staged.placement);
  return {
    vanishedXp: await vanishedXpGivenInTx(tx, placingOf(show, staged)),
    ordinaryXp: await ordinaryOwnerXpGivenInTx(tx, show, staged),
    material: (await tx.craftingMaterialEntry.count({ where: { sourceKey } })) > 0,
  };
}

/**
 * Pay one vanished placing's share to its entrant, inside the caller's transaction. A vanished
 * winner of a short field also carries the unpaid share back to the host or club, as a winner's
 * payout does. A show whose escrow cannot cover the share fails for a Parade; any other show
 * pays no coins, as its placings with a horse do (a prize never escrowed, Equoria-law5w). The
 * owner XP for the place, and a theme show's material (Equoria-hmm14.2), are given in the same
 * transaction, coins or not. `staged` carries the news to announceVanishedShare: `wonNow`, whether
 * this payout gave the place anything, and the `material` it gave. A place that was settled before
 * is planned again by some recoveries, gets nothing and is no news.
 *
 * @returns {Promise<number>} the coins paid to the entrant
 */
export async function payVanishedShareInTx(tx, show, staged, prize, unpaidPrizeShare = 0) {
  const isParade = show.showType === 'parade';
  const placing = placingOf(show, staged);
  staged.wonNow = false;
  // The order of a placing's payout: Users, then the Club, then the show row.
  await lockUserRowsTx(tx, payoutUserIds(show, staged, unpaidPrizeShare));
  if (staged.placement === 1 && unpaidPrizeShare > 0) {
    await lockClubRowTx(tx, show.createdByClubId);
  }
  await tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${show.id} FOR NO KEY UPDATE`;
  const already = (await readPaidPlacings(tx, show.id)).find(
    p => p.userId === staged.userId && p.placement === staged.placement,
  );
  if (already) {
    // Paid already: never the coins again. The first deploys paid a vanished placing's coins
    // without the XP, so that is given once; a placing paid with its horse there had its XP then.
    if (already.horseGone) {
      await grantVanishedOwnerXpInTx(tx, placing);
    }
    return 0;
  }
  const paid = await takeEscrowedPrizeInTx(tx, show, prize, staged);
  if (paid !== prize && isParade) {
    throw new Error(
      `Show ${show.id}: escrow cannot cover the ${prize}-coin share of vanished placing ${staged.placement}`,
    );
  }
  if (paid > 0) {
    await debitSystemAccountOrThrow(tx, systemAccountShowEscrow, paid, {
      category: payoutCategory,
      description: `Prize payout for show ${show.id}, placement ${staged.placement}`,
      linkedUserId: staged.userId,
      // The XP repair below reads `showType` to word its reason; a Parade's rows carry none.
      metadata: {
        showId: show.id,
        placement: staged.placement,
        horseGone: true,
        ...(isParade ? {} : { showType: show.showType }),
      },
    });
    await tx.user.update({ where: { id: staged.userId }, data: { money: { increment: paid } } });
  }
  if (staged.placement === 1) {
    await refundUnpaidPrizeShareToPayerInTx(tx, show, unpaidPrizeShare);
  }
  const gaveXp =
    (paid > 0 || !(await ordinaryOwnerXpGivenInTx(tx, show, staged))) &&
    (await grantVanishedOwnerXpInTx(tx, placing));
  if (isThemeShow(await withEventClassTx(tx, show))) {
    const { userId, horseId, placement } = staged;
    staged.material = await grantThemeShowMaterialTx(tx, { show, userId, horseId, placement });
  }
  staged.wonNow = paid > 0 || gaveXp || Boolean(staged.material);
  return paid;
}

/**
 * Tell the entrant what the vanished placing won (Equoria-ct49n), after the payout has committed:
 * the notice a horse that is still there gets, and only from the run that paid.
 */
export async function announceVanishedShare(show, staged, paid) {
  if (staged.wonNow) {
    await announcePlacement(show, staged, paid);
  }
}

/** Of these placings, those whose owner XP has no XpEvent yet. One read for the whole group. */
async function withoutTheirXpEvent(placings) {
  const events = await prisma.xpEvent.findMany({
    where: {
      userId: { in: [...new Set(placings.map(p => p.userId))] },
      reason: { in: placings.map(vanishedXpReason) },
    },
    select: { userId: true, reason: true },
  });
  const given = new Set(events.map(e => `${e.userId} ${e.reason}`));
  return placings.filter(p => !given.has(`${p.userId} ${vanishedXpReason(p)}`));
}

/**
 * Repair (Equoria-3s28k, Codex r14; Equoria-74dda): the first deploy for Parades, and the first
 * for player-hosted and club shows (Equoria-0mnse), paid a vanished placing's coins (ledger row
 * with horseGone: true) without the owner XP, and a show it finished no longer holds the staged
 * ordering the recovery reads, so the nightly recovery never revisits it; the nightly show job calls this. This reads the ledger rows
 * instead and grants each missing XP once, one transaction per placing, under the entrant's lock.
 * Safe to run every night: a placing that has its XpEvent, or whose place earns no XP, opens no
 * transaction. A placing that fails does not stop the others: each is tried, then one error names
 * those that failed, and the next night tries them again (Equoria-zj74v). A group that cannot be
 * read ends the night's repair; the error names it with the placings that failed before it
 * (Equoria-gs41g).
 *
 * @param {{ showIds?: number[]|null, readSize?: number, beforeRead?: () => Promise<void> }} [options]
 *   `showIds` names the shows to repair; `readSize` and `beforeRead` (run before each group's
 *   read) are test seams.
 * @returns {Promise<number>} how many placings it granted XP to
 */
export async function repairVanishedShareOwnerXp({
  showIds = null,
  readSize = repairReadSize,
  beforeRead,
} = {}) {
  const rows = await prisma.userTransaction.findMany({
    where: { category: payoutCategory, metadata: { path: ['horseGone'], equals: true } },
    select: { userId: true, metadata: true },
    orderBy: { id: 'asc' },
  });
  const placings = rows
    .map(({ userId, metadata }) => ({
      userId,
      showId: metadata?.showId,
      placement: metadata?.placement,
      isParade: !metadata?.showType, // only a Parade's rows carry no showType
    }))
    .filter(
      ({ showId, placement }) =>
        Number.isInteger(showId) &&
        Number.isInteger(placement) &&
        (!showIds || showIds.includes(showId)) &&
        computePlacementAwards(placement).userXp > 0,
    );
  let granted = 0;
  const failures = [];
  for (let start = 0; start < placings.length; start += readSize) {
    let missing;
    try {
      await beforeRead?.();
      missing = await withoutTheirXpEvent(placings.slice(start, start + readSize));
    } catch (error) {
      failures.push({ what: `reading the last ${placings.length - start} placing(s)`, error });
      break;
    }
    for (const placing of missing) {
      try {
        granted += await prisma.$transaction(async tx => {
          await lockUserRowsTx(tx, [placing.userId]);
          return (await grantVanishedOwnerXpInTx(tx, placing)) ? 1 : 0;
        });
      } catch (error) {
        failures.push({ what: `show ${placing.showId} placing ${placing.placement}`, error });
      }
    }
  }
  if (failures.length > 0) {
    const named = failures.map(({ what, error }) => `${what} (${error.message.trim()})`);
    throw new AggregateError(
      failures.map(f => f.error),
      `Owner XP repair of vanished placings: ${failures.length} failed, ${granted} repaired: ${named.join('; ')}`,
    );
  }
  return granted;
}

/** The executor's recovery: one vanished placing, one transaction, then its notice. */
export async function settleVanishedShare(show, staged, prize, unpaidPrizeShare) {
  const paid = await prisma.$transaction(tx =>
    payVanishedShareInTx(tx, show, staged, prize, unpaidPrizeShare),
  );
  await announceVanishedShare(show, staged, paid);
  return paid;
}

/** The recovery's payout jobs for the vanished placings (see payOutPlacements). */
export function vanishedShareJobs(show, { vanished = [], unpaidPrizeShare }) {
  return vanished.map(({ staged, prize }) => ({
    staged,
    run: () => settleVanishedShare(show, staged, prize, unpaidPrizeShare),
  }));
}

/**
 * What a half-settled show still has to pay, as it stands now. The `show` a
 * run holds was read when its batch began, so its escrow and entries are never planned from: they
 * are read here with what is already paid. Call it under the show row lock every payout takes. The
 * unpaid share (escrow less the prizes still owed) then stays right however many of those
 * prizes another run pays before this one does, as each lowers both. The event class is read
 * too: a whole show row never holds it (isMajorEvent).
 */
async function planAsItStandsTx(tx, show, ordering) {
  const { prizeEscrow, prestigeEventClass } = await tx.show.findUnique({
    where: { id: show.id },
    select: { prizeEscrow: true, prestigeEventClass: true },
  });
  // Results before entries: a horse deleted between the two (deleting takes no show lock)
  // then reads as gone, never as a paid placing still waiting.
  const results = await tx.competitionResult.findMany({
    where: { showId: show.id },
    select: { horseId: true },
  });
  const entries = await tx.showEntry.findMany({
    where: { showId: show.id },
    select: { horseId: true },
  });
  return planVanishedPlacings({
    show: { ...show, prizeEscrow, prestigeEventClass },
    ordering,
    results,
    entries,
    paidPlacings: await readPaidPlacings(tx, show.id),
  });
}

const lockShowRowTx = (tx, showId) =>
  tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${showId} FOR NO KEY UPDATE`;

/** The plan of a half-settled show's recovery, and how many placings it has to pay. */
export function planRecoveredPlacings(show, ordering) {
  return prisma.$transaction(async tx => {
    await lockShowRowTx(tx, show.id);
    const plan = await planAsItStandsTx(tx, show, ordering);
    return { ...plan, unpaid: plan.pending.length + plan.vanished.length };
  });
}

/**
 * Whether any placing is still owed something. A place whose horse is gone stays in the plan when
 * it got no coins; its XP, given in the same transaction as all it gets, says that it was settled.
 * A Parade never settles such a place without its coins (payVanishedShareInTx), so it is owed.
 */
async function owesAPlacingTx(tx, show, { pending, vanished, unpaidPrizeShare }) {
  if (pending.length > 0 || unpaidPrizeShare > 0) {
    return true;
  }
  for (const { staged, prize } of vanished) {
    const coinsDue = show.showType === 'parade' && prize > 0;
    if (
      coinsDue ||
      !(
        (await vanishedXpGivenInTx(tx, placingOf(show, staged))) ||
        (await ordinaryOwnerXpGivenInTx(tx, show, staged))
      )
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Count a payout that left a placing unpaid as one failed try; the third quarantines the show
 * (recordFailedSettlementAttempt). Another run may have paid that placing since and not have
 * cleared the ordering yet, so what is owed is read again here, under the show row lock every
 * shared payout takes: a payment that already holds that row is waited for, and a show that owes
 * nothing is left to that run, or to the next recovery, to finish (Equoria-3c98z). A payment still
 * waiting for a player's row holds nothing on the show row yet and is not waited for: the show
 * can be quarantined here and then paid in full by that run, which leaves it for Run Show to
 * finish.
 * It takes no other lock.
 *
 * @param {{ id: number }} show - the show as the run holds it
 * @returns {Promise<'quarantined'|'counted'|'skipped'>}
 */
export function recordFailedPayout(show) {
  return prisma.$transaction(async tx => {
    await lockShowRowTx(tx, show.id);
    const row = await tx.show.findUnique({
      where: { id: show.id },
      select: { id: true, stagedOrdering: true, executedAt: true },
    });
    const ordering = row && readRecoverableOrdering(row);
    if (ordering) {
      const live = { ...show, executedAt: row.executedAt };
      if (!(await owesAPlacingTx(tx, live, await planAsItStandsTx(tx, live, ordering)))) {
        logger.warn(
          `[showSettlementRecovery] Show ${show.id}: no placing is owed anything any more; this failed try is not counted`,
        );
        return 'skipped';
      }
    }
    return recordFailedSettlementAttempt(show.id, { client: tx });
  });
}
