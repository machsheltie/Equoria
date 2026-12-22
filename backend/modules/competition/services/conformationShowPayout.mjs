/**
 * What a Conformation Show's placings pay the players who entered them
 * (Equoria-cjz1j.1), on the settlement's own transaction.
 *
 * Coins (Q-DESK-986: "all the fees go back out as prizes split 50/30/20, like the
 * game's Parades"): only a show the game itself holds, and only the entry fees it holds.
 * A show with a creator or a club still sends its fees there, and a show that holds no
 * fees moves no coins. Each age class pays out the fees of its own horses (Q-DESK-1058,
 * Equoria-ywt9y.1), so a horse alone in its class gets its fee back. Experience
 * (Q-DESK-881): 20/15/10 for the top three of every class, from the ridden award table. The
 * player who entered the horse gets both, even if the horse is sold or gone since (q256,
 * Q-DESK-950, Q-DESK-972).
 *
 * A settlement writes each result's prize before it moves the coins, so the shares are
 * planned first and paid exactly, or the whole settlement rolls back.
 */

import { addXpToUserCore } from '../../users/index.mjs';
import {
  calculateParadePrize,
  computePlacementAwards,
  isGameHeldConformationShow,
} from '../rules/competitionRewards.mjs';
import { moveGameHeldFeesToPotInTx, takeEscrowedPrizeInTx } from '../shows/showEscrowTx.mjs';
import { payPlacementPrizeInTx } from '../shows/placementPrizeTx.mjs';
import { ownerPlacementXpReason } from './competitionAwards.mjs';

/**
 * Lock the User row of everyone the settlement can pay, before it claims the show. One
 * statement for the whole field, in the order lockUserRowsTx takes them one by one (ascending
 * id, compared by code point), so two settlements with the same players never cross.
 *
 * @param {object} tx
 * @param {Array<string|null|undefined>} userIds
 * @returns {Promise<Set<string>>} the ids asked for
 */
export async function lockConformationPlayersTx(tx, userIds) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (ids.length > 0) {
    await tx.$queryRaw`
      SELECT "id" FROM "User" WHERE "id" = ANY(${ids})
      ORDER BY "id" COLLATE "C" FOR NO KEY UPDATE`;
  }
  return new Set(ids);
}

const feesOf = entries => entries.reduce((sum, f) => sum + (f.feePaid ?? 0), 0);

/**
 * The coins each class of a claimed show has to share out: what its own horses paid
 * (Q-DESK-1058). Withdrawn entries have theirs back. All 0 for a show that is not the game's
 * own, or that holds none. Read under the claim, so nothing can add to it.
 *
 * A horse deleted before the show was judged took its entry with it, and with that the class
 * its fee belonged to. Those coins go to the class with the most horses (the youngest of
 * equals), so that everything the show holds is paid out.
 *
 * @param {object} tx
 * @param {number} showId
 * @param {Array<Array<{ feePaid: number }>>} classes - the entries of each class
 * @param {Array<{ feePaid: number }>} withdrawn
 * @returns {Promise<number[]>} the pot of each class, in the order given
 */
export async function conformationPotsTx(tx, showId, classes, withdrawn) {
  const show = await tx.show.findUnique({
    where: { id: showId },
    select: {
      showType: true,
      hostUserId: true,
      createdByUserId: true,
      createdByClubId: true,
      feeEscrow: true,
    },
  });
  if (!isGameHeldConformationShow(show) || show.feeEscrow <= 0) {
    return classes.map(() => 0);
  }
  const pots = classes.map(feesOf);
  const left = show.feeEscrow - feesOf(withdrawn) - feesOf(classes.flat());
  if (left < 0) {
    throw new Error(
      `Conformation show ${showId} holds ${show.feeEscrow} coins of entry fees, ${-left} less than its entries paid`,
    );
  }
  if (left > 0 && classes.length > 0) {
    const most = Math.max(...classes.map(entries => entries.length));
    pots[classes.findIndex(entries => entries.length === most)] += left;
  }
  return pots;
}

/**
 * The prize of every placed horse. Each class is ranked on its own and shares its own pot,
 * 50/30/20, a short field in the same proportion, the rounding to first (the Parade rule).
 *
 * @param {Array<{ pot: number, placed: Array<{ horse: { id: number }, placement: number }> }>} classes
 * @returns {Map<number, number|null>} by horse id; null where the class has no pot
 */
export function planConformationPrizes(classes) {
  const prizes = new Map();
  for (const { pot, placed } of classes) {
    for (const { horse, placement } of placed) {
      prizes.set(horse.id, pot > 0 ? calculateParadePrize(pot, placement, placed.length) : null);
    }
  }
  return prizes;
}

/**
 * Pay the planned prizes out of the show's held fees, after the withdrawn entries have theirs
 * back. All of them, or it throws and the settlement rolls back.
 *
 * @param {object} tx
 * @param {{ id: number }} show
 * @param {Array<{ horse: { id: number }, entrantUserId: string, placement: number,
 *   prize: number|null, horseGone: boolean }>} placed
 */
export async function payConformationPrizesInTx(tx, show, placed) {
  const planned = placed.reduce((sum, p) => sum + (p.prize ?? 0), 0);
  if (planned === 0) {
    return;
  }
  const pot = await moveGameHeldFeesToPotInTx(tx, show.id);
  if (pot !== planned) {
    throw new Error(
      `Conformation show ${show.id} holds ${pot} coins of entry fees, but its placings are owed ${planned}`,
    );
  }
  for (const { horse, entrantUserId, placement, prize, horseGone } of placed) {
    if (!(prize > 0)) {
      continue;
    }
    const paid = await takeEscrowedPrizeInTx(tx, show, prize, { placement, horseId: horse.id });
    if (paid !== prize) {
      throw new Error(
        `Conformation show ${show.id}: escrow cannot cover the ${prize}-coin prize for placement ${placement}`,
      );
    }
    await payPlacementPrizeInTx(tx, {
      showId: show.id,
      userId: entrantUserId,
      horseId: horseGone ? null : horse.id,
      placement,
      paid,
    });
  }
}

/**
 * Give the top three of every class their player experience, players in ascending order.
 *
 * @param {object} tx
 * @param {{ id: number }} show
 * @param {Array<{ entrantUserId: string, placement: number, f: { horseName: string|null } }>} placed
 */
export async function awardConformationExperienceInTx(tx, show, placed) {
  const earning = placed
    .map(p => ({ ...p, xp: computePlacementAwards(p.placement).userXp }))
    .filter(p => p.xp > 0)
    .sort((a, b) =>
      a.entrantUserId === b.entrantUserId
        ? a.placement - b.placement
        : a.entrantUserId < b.entrantUserId
          ? -1
          : 1,
    );
  for (const { entrantUserId, placement, f, xp } of earning) {
    await addXpToUserCore(
      tx,
      entrantUserId,
      xp,
      ownerPlacementXpReason(placement, f.horseName, 'conformation', show.id),
    );
  }
}
