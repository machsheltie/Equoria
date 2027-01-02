/**
 * Tells owners of their horses' new Prestige ranks (Equoria-bh5ex, Q-DESK-1158 A): one bell notice
 * per horse per morning, naming the highest new rank. The nightly job sends it once the night's
 * shows are settled, so two shows of one horse make one notice and no payout waits for it.
 *
 * A rank remembers that its owner was told (`ownerToldAt`), in the transaction that writes the
 * notice: both are stored or neither is. It is told to whoever owns the horse that morning.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { overallPrestigeScope, prestigeRankAtLeast } from '../../../constants/prestigeRanks.mjs';
import logger from '../../../utils/logger.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';

const noticeType = 'prestigeRankReached';

/** The highest rank; of equal ones the overall rank, then the first kind by name. */
function highestOf(ranks) {
  const order = ({ scopeKey }) => (scopeKey === overallPrestigeScope.scopeKey ? '' : scopeKey);
  return ranks
    .toSorted((a, b) => (order(a) < order(b) ? -1 : 1))
    .reduce((best, next) => (prestigeRankAtLeast(best.rank, next.rank) ? best : next));
}

/**
 * Mark one horse's untold ranks as told and write the notice, if anybody owns the horse.
 *
 * Lock order: the player, then the horse, as a trainer hire takes them. So the owner is read
 * first without a lock, and again once the horse is held: a horse sold in between is left
 * unmarked for the next run.
 *
 * A lock that is not free within ten seconds fails the horse, which the next run tells: one busy
 * row must not hold up the nightly job.
 *
 * @returns {Promise<{ userId: string, payload: object }|null>} the notice written, or null
 */
async function tellOfHorseTx(tx, horseId) {
  await tx.$executeRaw`SET LOCAL lock_timeout = '10s'`;
  const before = await tx.horse.findUnique({ where: { id: horseId }, select: { userId: true } });
  if (before?.userId) {
    // As strong as the notice's own link to the player needs, and no stronger.
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${before.userId} FOR KEY SHARE`;
  }
  const [horse] = await tx.$queryRaw`
    SELECT "name", "userId" FROM "horses" WHERE "id" = ${horseId} FOR NO KEY UPDATE`;
  if (!horse || horse.userId !== before?.userId) {
    return null;
  }
  const untold = await tx.horsePrestigeRank.updateManyAndReturn({
    where: { horseId, ownerToldAt: null },
    data: { ownerToldAt: new Date() },
    select: { scopeKey: true, showType: true, discipline: true, rank: true },
  });
  if (untold.length === 0 || horse.userId === null) {
    return null;
  }
  const { showType, discipline, rank } = highestOf(untold);
  const payload = { horseId, horseName: horse.name, showType, discipline, rank };
  await createNotificationTx(tx, horse.userId, noticeType, payload);
  return { userId: horse.userId, payload };
}

/**
 * Tell every owner of the ranks their horses reached and they were not told of. Repeat-safe: a
 * run that stopped halfway loses nothing, and the next one finds the rest.
 *
 * One horse at a time, like the rank catch-up before it. A horse that fails is logged and
 * reported in `failed`, and the others go on.
 *
 * @param {{ horseIds?: number[] }} [options] only these horses. An empty list is nobody; only
 *   leaving `horseIds` out means every horse in the game.
 * @returns {Promise<{ ownersTold: number, failed: Array<{ horseId: number, message: string }> }>}
 *   `ownersTold` counts notices: a player with two such horses has two
 */
export async function tellOwnersOfPrestigeRanks(options = {}) {
  const { horseIds } = options;
  if (Object.hasOwn(options, 'horseIds') && !Array.isArray(horseIds)) {
    throw new TypeError('horseIds must be a list of horse ids; leave it out for every horse');
  }
  const waiting = await prisma.horsePrestigeRank.findMany({
    where: { ownerToldAt: null, ...(horseIds && { horseId: { in: horseIds } }) },
    distinct: ['horseId'],
    select: { horseId: true },
    orderBy: { horseId: 'asc' },
  });
  const report = { ownersTold: 0, failed: [] };
  for (const { horseId } of waiting) {
    try {
      const notice = await prisma.$transaction(tx => tellOfHorseTx(tx, horseId), {
        timeout: 30_000,
        maxWait: 10_000,
      });
      if (notice) {
        report.ownersTold += 1;
        finalizeNotificationAfterCommit(notice.userId, noticeType, notice.payload);
      }
    } catch (error) {
      logger.error(`[prestigeRankNotices] Horse ${horseId}: owner not told: ${error.message}`);
      report.failed.push({ horseId, message: error.message });
    }
  }
  return report;
}
