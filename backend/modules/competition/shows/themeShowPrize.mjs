/**
 * The winner's piece at theme shows and event Parades (Equoria-4m2ca.7, Q-DESK-586 A, 1067 A).
 *
 * The Head Admin plans one piece for a theme show (`SeasonalThemeShow.prizeItemId`). The hourly
 * theme job gives it to first place once every placing of the show is paid, also when that is
 * after the month has ended. Settlement knows nothing of it: the winner is read from the record
 * settlement writes with first place's material (themedMaterialGrant.mjs), which names the player
 * who entered the horse and outlives the horse, a sale and a new name.
 *
 * Once per show: the winner, the piece, its date and the notice are one transaction under the
 * plan row's lock, and the row is read again after that lock. Lock order: the player, then the
 * plan row (the grant needs the player's row, and every inventory writer takes that first).
 *
 * The winner is recorded for a show without a piece too: other prizes go by it.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';
import { themeShowMaterialKey } from '../../crafting/index.mjs';
import { assertThemeItemReleasable, grantInventoryItemTx } from '../../economy/index.mjs';
import { getSettledShowIds, settledShowIdsLimit } from './showSettlementRecovery.mjs';

const prizeNoticeType = 'themeShowPrize';

/** A plan row still waiting for its winner, or for its piece to be given. */
const isWaiting = plan =>
  plan.winnerUserId === null || (plan.prizeItemId !== null && plan.prizeGivenAt === null);

/** The first places on record of the settled shows among the waiting plan rows, by show. */
async function firstPlacesWaiting() {
  const plans = await prisma.seasonalThemeShow.findMany({
    where: {
      showId: { not: null },
      OR: [{ winnerUserId: null }, { prizeItemId: { not: null }, prizeGivenAt: null }],
    },
    select: { id: true, showId: true },
    orderBy: { id: 'asc' },
  });
  const waiting = [];
  // A show nobody entered never gets a winner, so its row waits for good: the list only grows.
  for (let i = 0; i < plans.length; i += settledShowIdsLimit) {
    const group = plans.slice(i, i + settledShowIdsLimit);
    const settled = await getSettledShowIds(group.map(plan => plan.showId));
    const firstPlaces = await prisma.craftingMaterialEntry.findMany({
      where: { sourceKey: { in: settled.map(showId => themeShowMaterialKey(showId, 1)) } },
      select: { userId: true, horseId: true, showId: true },
    });
    const byShow = new Map(firstPlaces.map(first => [first.showId, first]));
    for (const plan of group) {
      if (byShow.has(plan.showId)) {
        waiting.push({ planId: plan.id, ...byShow.get(plan.showId) });
      }
    }
  }
  return waiting;
}

/**
 * Record one show's winner and give the piece still owed.
 * @returns {Promise<{ userId: string, payload: object }|null>} the notice written, or null
 */
async function settlePlanTx(tx, { planId, userId, horseId, showId }, now) {
  const [player] = await tx.$queryRaw`
    SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  await tx.$queryRaw`SELECT "id" FROM "SeasonalThemeShow" WHERE "id" = ${planId} FOR UPDATE`;
  const plan = await tx.seasonalThemeShow.findUnique({
    where: { id: planId },
    include: { show: { select: { name: true } } },
  });
  if (!player || plan?.showId !== showId || !isWaiting(plan)) {
    return null;
  }

  let horseName = plan.winnerHorseName;
  if (plan.winnerUserId === null) {
    const horse = await tx.horse.findUnique({ where: { id: horseId }, select: { name: true } });
    horseName = horse?.name ?? null;
    await tx.seasonalThemeShow.update({
      where: { id: planId },
      data: { winnerUserId: userId, winnerHorseId: horseId, winnerHorseName: horseName },
    });
  }
  if (plan.prizeItemId === null) {
    return null;
  }

  assertThemeItemReleasable(plan.prizeItemId);
  const { record } = await grantInventoryItemTx(tx, {
    userId,
    itemId: plan.prizeItemId,
    origin: 'themeShowPrize',
    originRef: String(planId),
    recordId: `themeShow-${planId}`,
  });
  await tx.seasonalThemeShow.update({ where: { id: planId }, data: { prizeGivenAt: now } });
  const payload = { showName: plan.show.name, horseName, itemName: record.name };
  await createNotificationTx(tx, userId, prizeNoticeType, payload);
  return { userId, payload };
}

/**
 * Give every settled theme show's winner the piece planned for it. One show that fails does not
 * hold back the others; the next run tries it again.
 *
 * @param {{ now?: Date }} [options]
 * @returns {Promise<{ given: number }>} how many pieces were given
 * @throws {AggregateError} after trying every show, when any failed
 */
export async function giveThemeShowPrizes({ now = new Date() } = {}) {
  let given = 0;
  const failures = [];
  for (const first of await firstPlacesWaiting()) {
    try {
      const notice = await prisma.$transaction(tx => settlePlanTx(tx, first, now));
      if (notice) {
        given += 1;
        finalizeNotificationAfterCommit(notice.userId, prizeNoticeType, notice.payload);
      }
    } catch (error) {
      failures.push(error);
      logger.error(
        `[themeShowPrize] show ${first.showId} (plan ${first.planId}): winner's piece not given: ${error.message}`,
      );
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(
      failures,
      `${failures.length} theme show prizes not given: ${failures[0].message}`,
    );
  }
  return { given };
}
