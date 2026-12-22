/**
 * What a Conformation Show's placings pay the players who entered them
 * (Equoria-cjz1j.1), on the settlement's own transaction.
 *
 * Coins (Q-DESK-986: "all the fees go back out as prizes split 50/30/20, like the
 * game's Parades"): only a show the game itself holds, and only the entry fees it holds.
 * A show with a creator or a club still sends its fees there, and a show that holds no
 * fees moves no coins. Experience (Q-DESK-881): 20/15/10 for the top three of every
 * Conformation Show, from the ridden award table. The player who entered the horse gets
 * both, even if the horse is sold or gone since (q256, Q-DESK-950, Q-DESK-972).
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

/**
 * The coins a claimed show has to share out: the fees it holds, less those that go back to
 * withdrawn entries. 0 for a show that is not the game's own, or that holds none. Read under
 * the claim, so nothing can add to it.
 *
 * @param {object} tx
 * @param {number} showId
 * @param {Array<{ feePaid: number }>} withdrawn
 * @returns {Promise<number>}
 */
export async function conformationPotTx(tx, showId, withdrawn) {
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
    return 0;
  }
  const pot = show.feeEscrow - withdrawn.reduce((sum, f) => sum + (f.feePaid ?? 0), 0);
  if (pot < 0) {
    throw new Error(
      `Conformation show ${showId} holds ${show.feeEscrow} coins of entry fees, less than its withdrawn entries paid`,
    );
  }
  return pot;
}

/**
 * The prize of every placed horse. Each group is ranked on its own and shares its own pot,
 * 50/30/20, a short field in the same proportion, the rounding to first (the Parade rule).
 *
 * @param {Array<{ pot: number, placed: Array<{ horse: { id: number }, placement: number }> }>} groups
 * @returns {Map<number, number|null>} by horse id; null where the group has no pot
 */
export function planConformationPrizes(groups) {
  const prizes = new Map();
  for (const { pot, placed } of groups) {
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
 * Give the top three their player experience, players in ascending order.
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
