/**
 * The riders-for-hire pool (owner ruling 2026-10-28, q177; Equoria-xlw03).
 *
 * "A fired or unpaid staff member returns to the hiring list at its current level with
 * its revealed data intact." A dismissed rider, or one who leaves after a full unpaid
 * week, keeps its row: star level, shows, growth profile, career weeks, age and hidden
 * retirement age all stay. It leaves the player's roster (`userId` NULL) and enters the
 * pool (`freeAgentSince` set). Any player may hire it again at its current level's price.
 *
 * New riders nobody has hired yet wait in the same pool (riderPoolNewcomers.mjs).
 *
 * The pool is exactly `riderFreeAgentWhere`. Requiring `freeAgentSince` keeps leftover
 * rows with a NULL owner (fixtures, legacy data) out of the pool. Retirement by age still
 * applies to pool riders (riderRetirementService reads every non-retired rider), so a rider
 * already given its one-week notice is not for hire: nobody pays for a rider about to leave
 * without having been warned (owner q58, Equoria-cs5sh.2).
 */

import {
  ensureGrowthProfileTx,
  revealedGrowthViews,
} from '../../../services/staffGrowthService.mjs';
import { hiredStaffFee, staffLevels } from '../../../constants/staffLevels.mjs';
import { publicStaffRow } from '../../../utils/staffPublicView.mjs';
import { riderNotGivenNoticeWhere } from './riderRetirementScheduleService.mjs';

/** The one predicate of the riders-for-hire pool. */
export const riderFreeAgentWhere = Object.freeze({
  userId: null,
  retired: false,
  freeAgentSince: { not: null },
  ...riderNotGivenNoticeWhere,
});

/**
 * Move a rider from a player's roster into the pool. Guarded: only a non-retired rider
 * still on `userId`'s roster moves. The caller has already ended its assignments (and
 * locked the horses first, lock order). The growth profile is made now if the rider had
 * none, so the pool always shows its reveals. The hire date stays; a rider without one was
 * hired by an older server during a deploy and gets its creation date, the date the roster
 * showed, so it is never taken for a new rider (Equoria-cs5sh.3).
 *
 * @param {Object} tx
 * @param {{ riderId: number, userId: string, now?: Date }} params
 * @returns {Promise<number>} 1 when the rider moved, 0 when it was not on that roster
 */
export async function returnRiderToPoolTx(tx, { riderId, userId, now = new Date() }) {
  const moved = await tx.rider.updateMany({
    where: { id: riderId, userId, retired: false },
    data: { userId: null, feeUnpaidSince: null, freeAgentSince: now },
  });
  if (moved.count === 1) {
    await tx.$executeRaw`
      UPDATE "riders" SET "hiredAt" = "createdAt" WHERE "id" = ${riderId} AND "hiredAt" IS NULL`;
    await ensureGrowthProfileTx(tx, 'rider', riderId);
  }
  return moved.count;
}

/** Player-facing fields of a pool rider: an explicit projection, never a bare row. */
const poolRiderSelect = Object.freeze({
  id: true,
  firstName: true,
  lastName: true,
  personality: true,
  starLevel: true,
  bio: true,
});

/** The levels in list order, Expert first (`staffLevels` runs lowest first). */
const levelsTopDown = Object.freeze([...staffLevels].reverse());

/**
 * List the pool with each rider's price (its current level's) and only its revealed
 * growth items. Everyone gets the same list: Expert down to Rookie, then most recently
 * available, then id, so an experienced rider cannot fall off the first page
 * (Equoria-cs5sh.6). A level is a stored word, so the database cannot sort by its rank:
 * the page is read level by level, using how many wait at each.
 *
 * @param {Object} client
 * @param {{ limit?: number, skip?: number, level?: string, personality?: string }} [options]
 *   `level` (one of staffLevels) and `personality` (one of riderPersonalities) narrow the
 *   list; `total` counts the narrowed list.
 * @returns {Promise<{ riders: Array, total: number }>}
 */
export async function listFreeAgentRiders(
  client,
  { limit = 20, skip = 0, level, personality } = {},
) {
  const where = { ...riderFreeAgentWhere, ...(personality && { personality }) };
  const levels = level ? [level] : levelsTopDown;
  const groups = await client.rider.groupBy({
    by: ['starLevel'],
    where: { ...where, starLevel: { in: levels } },
    _count: { _all: true },
  });
  const waiting = new Map(groups.map(group => [group.starLevel, group._count._all]));

  const reads = [];
  let total = 0;
  let toSkip = skip;
  let room = limit;
  for (const starLevel of levels) {
    const count = waiting.get(starLevel) ?? 0;
    total += count;
    const take = Math.min(room, count - toSkip);
    if (take > 0) {
      reads.push(
        client.rider.findMany({
          where: { ...where, starLevel },
          select: poolRiderSelect,
          orderBy: [{ freeAgentSince: 'desc' }, { id: 'asc' }],
          take,
          skip: toSkip,
        }),
      );
      room -= take;
    }
    toSkip = Math.max(0, toSkip - count);
  }
  const rows = (await Promise.all(reads)).flat();
  const views = await revealedGrowthViews(client, 'rider', rows);
  // Allow-listed fields and authored labels only (Equoria-no441), plus the revealed growth.
  const riders = rows.map(row => ({
    ...publicStaffRow('rider', {
      ...row,
      name: `${row.firstName} ${row.lastName}`,
      weeklyRate: hiredStaffFee(row),
    }),
    growth: views.get(row.id),
  }));
  return { riders, total };
}
