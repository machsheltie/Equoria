/**
 * A horse and the herbs its owner holds (Equoria-t4ekc.3, .4): the facts the rules ask for, what
 * can be given now, and the Rosehip Treat. An herb given with a feeding is `feedHorse`'s
 * (horseFeedService.mjs). The rules themselves are Economy's herbGiving.mjs.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { bondScoreMax } from '../../../config/groomConfig.mjs';
import { getFeedHealth } from '../../../utils/horseHealth.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import {
  feedingHerbById,
  heldHerbIndex,
  heldHerbs,
  herbGivenToday,
  herbRefusal,
  lockInventoryTx,
  rosehipTreat,
  rosehipTreatBond,
  withHerbGiven,
  withoutOneItem,
  writeInventoryTx,
} from '../../economy/index.mjs';
import { detectAndRecordFoalMilestonesCore } from './foalMilestoneService.mjs';
import { isFoalByBirthDate } from './foalAgeUtils.mjs';
import { isPregnancyFeedingDay } from './pregnancyBonus.mjs';
import { pregnancyFeedingNow } from './pregnancyFeedDays.mjs';

const horseGone = 'That horse is no longer yours. Please reload your stable.';

/** An error the routes answer with its status, words and, when it has one, code. */
export function herbError(status, { code, message }) {
  return Object.assign(new Error(message), { status, code });
}

/** What the rules ask about a horse. `firstFeedingToday`: from pregnancyFeedingNow. */
const herbFactsOf = (horse, now, firstFeedingToday) => ({
  name: horse.name,
  tack: horse.tack,
  hunger: getFeedHealth(horse, now),
  inFoal: Boolean(horse.inFoalSinceDate),
  feedingDaysOver: !isPregnancyFeedingDay(horse.inFoalSinceDate, now),
  feedTier: horse.equippedFeedType,
  firstFeedingToday,
  bondFull: horse.bondScore >= bondScoreMax,
});

/**
 * The inventory after one of this herb is taken for this horse. Decided on what the caller read
 * under the player's User row lock.
 *
 * @param {object[]} inventory
 * @param {{ itemId: string }} herb
 * @param {object} horse
 * @param {Date} now
 * @param {boolean} [firstFeedingToday] from pregnancyFeedingNow; only an herb for a mare in foal
 *   asks for it
 * @returns {object[]} a new array
 * @throws {Error & { status: number, code: string }} when it is refused, or none is left
 */
export function takeHerbFor(inventory, herb, horse, now, firstFeedingToday = false) {
  const refusal = herbRefusal(herb, herbFactsOf(horse, now, firstFeedingToday), now);
  if (refusal) {
    throw herbError(409, refusal);
  }
  const index = heldHerbIndex(inventory, herb.itemId);
  if (index === -1) {
    throw herbError(404, { code: 'herbGone', message: 'You have none of these left.' });
  }
  return withoutOneItem(inventory, index);
}

/**
 * The herbs the owner holds, and why each cannot be given to this horse now.
 *
 * @param {{ userId: string, horse: object, now?: Date }} request `horse` is the owner's whole row
 */
export async function herbsForHorse({ userId, horse, now = new Date() }) {
  const owner = await prisma.user.findUnique({ where: { id: userId }, select: { settings: true } });
  const inventory = Array.isArray(owner?.settings?.inventory) ? owner.settings.inventory : [];
  const { firstToday } = await pregnancyFeedingNow(prisma, horse, now);
  const facts = herbFactsOf(horse, now, firstToday);
  return {
    givenToday: herbGivenToday(horse.tack, now),
    herbs: heldHerbs(inventory).map(({ herb, count }) => ({
      itemId: herb.itemId,
      name: herb.name,
      line: herb.line,
      count,
      how: feedingHerbById(herb.itemId) ? 'feeding' : 'treat',
      refusal: herbRefusal(herb, facts, now),
    })),
  };
}

/**
 * Give the Rosehip Treat: +2 bond, up to the most a bond can be. It is no grooming, so it moves no
 * streak, weekly task, familiarity or trait day.
 *
 * One transaction, the player's User row first and then the horse, as feeding, grooming and a
 * sale take them. A second press waits for the first and then sees the day's mark.
 *
 * @param {{ userId: string, horseId: number }} request
 * @returns {Promise<{ horseId: number, name: string, bond: number }>}
 */
export function giveRosehipTreat({ userId, horseId }) {
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      const inventory = await lockInventoryTx(tx, userId);
      const mine = { id: horseId, userId };
      // The lock the write takes anyway. FOR UPDATE would also hold up a show entry, which only
      // names the horse.
      await tx.$queryRaw`
        SELECT "id" FROM "horses"
        WHERE "id" = ${horseId} AND "userId" = ${userId} FOR NO KEY UPDATE`;
      const horse = await tx.horse.findFirst({ where: mine });
      // Read after both locks: a press that waited past midnight belongs to the new day.
      const now = new Date();
      if (!horse) {
        throw herbError(409, { message: horseGone });
      }
      await writeInventoryTx(tx, userId, takeHerbFor(inventory, rosehipTreat, horse, now));
      const bond = Math.min(bondScoreMax, horse.bondScore + rosehipTreatBond);
      const { count } = await tx.horse.updateMany({
        where: mine,
        data: { bondScore: bond, tack: withHerbGiven(horse.tack, now) },
      });
      if (count !== 1) {
        throw herbError(409, { message: horseGone });
      }
      // After the bond is written: the milestones are read from the row.
      if (isFoalByBirthDate(horse.dateOfBirth, now)) {
        await detectAndRecordFoalMilestonesCore(tx, horseId, { now });
      }
      return { horseId, name: horse.name, bond };
    }),
    { message: 'Your inventory is busy right now, please retry in a moment.' },
  );
}
