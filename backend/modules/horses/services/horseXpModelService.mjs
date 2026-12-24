/**
 * Horse Points and stat allocations
 *
 * Horses earn Points from completed competitions. Training awards player XP
 * and improves the trained discipline without awarding Horse Points.
 *
 * Every 1,000 Points banks one stat point for the player to allocate to an
 * eligible horse stat. Existing allocations are retained. Server awards are
 * recorded in HorseXpEvent, and the existing horseXp fields and API routes
 * carry the Points balance and stat allocations.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { DatabaseError } from '../../../errors/index.mjs';
import { horseStatValues } from '../../../constants/schema.mjs';
import { invalidateCache, invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { addHorseMonthlyTotals } from '../../../utils/monthlyTotals.mjs';
import {
  InvalidCursorError,
  clampLimit,
  findKeysetPage,
} from '../../../utils/paginationHelper.mjs';

/**
 * Horse Points per stat allocation (owner ruling C15; bible 13). The one
 * source: the status response carries it as `pointsPerStatPoint`, which the
 * frontend progress bar reads.
 */
export const horsePointsPerStatPoint = 1000;

// Valid horse stats that can receive stat point allocations
const validHorseStats = horseStatValues;

/**
 * Cache keys of the Horse Points routes (horseXpController): the status read and
 * one key per history page. One source for the reads and the invalidation.
 */
export function horseXpStatusCacheKey(horseId) {
  return `horse:xp:status:${horseId}`;
}

export function horseXpHistoryCacheKey(horseId, limit, offset, cursor = '') {
  return `horse:xp:history:${horseId}:${limit}:${offset}:${cursor}`;
}

/**
 * Drop a horse's cached Points status and every cached Points history page
 * (Equoria-7vhgr). Call it after the transaction that awarded the Points has
 * committed, so the next read cannot re-cache the pre-award value.
 *
 * @param {number} horseId
 */
export async function invalidateHorseXpCaches(horseId) {
  await invalidateCache(horseXpStatusCacheKey(horseId));
  // Every page: the pattern matches any limit, offset and cursor.
  await invalidateCachePattern(horseXpHistoryCacheKey(horseId, '*', '*', '*'));
}

/**
 * Calculate earned stat points from the horse's Points balance.
 * @param {number} horseXp - Current Horse Points balance
 * @returns {number} Total earned stat points
 */
function calculateAvailableStatPoints(horseXp) {
  const earnedStatPoints = Math.floor(horseXp / horsePointsPerStatPoint);
  return earnedStatPoints;
}

/**
 * Progress toward the next stat allocation for a horse with `currentXP` points.
 * @param {number} currentXP
 * @returns {{ nextStatPointAt: number, xpToNextStatPoint: number, pointsPerStatPoint: number }}
 */
export function statPointProgress(currentXP) {
  const nextStatPointAt =
    (Math.floor(currentXP / horsePointsPerStatPoint) + 1) * horsePointsPerStatPoint;
  return {
    nextStatPointAt,
    xpToNextStatPoint: nextStatPointAt - currentXP,
    pointsPerStatPoint: horsePointsPerStatPoint,
  };
}

/**
 * Transaction-aware core for awarding Horse Points. Every mutation runs on the passed `db`
 * client — either the base prisma client or an interactive-transaction client —
 * so a caller that already holds a transaction can COMPOSE this without opening a
 * nested `$transaction`. This is a hard requirement of the overnight show
 * executor (Equoria-oey96.4): `executeClosedShows` awards prize money, user XP,
 * and Horse Points in ONE per-entry interactive tx, and an internally-self-transacted
 * award called there would open a second transaction on a second connection that
 * blocks on the outer tx's row locks while the outer awaits it — a guaranteed
 * self-deadlock (P2028) whenever a prize is being paid.
 *
 * Equoria-geo1a (semantics preserved verbatim): the former read -> absolute JS
 * write -> SEPARATE un-transacted horseXpEvent.create was BOTH a lost-update race
 * (concurrent awards read the same base, last writer wins, Points and derived stat
 * points silently lost) AND an audit-drift hazard (a crash between the two
 * statements left Horse.horseXp != SUM(HorseXpEvent.amount)). Every mutation runs
 * as a RELATIVE increment on `db`:
 *   - the row lock from the horseXp increment serializes competing awards, so
 *     none are lost;
 *   - the horseXpEvent audit row commits or rolls back together with the Points
 *     write, so Horse.horseXp == SUM(HorseXpEvent.amount) always holds.
 *
 * @param {object} db - prisma client or a `$transaction` tx client.
 * @param {number} horseId - Horse ID (validated by the public wrapper).
 * @param {number} amount - Positive award amount (validated by the public wrapper).
 * @param {string} reason - Non-empty audit reason (validated by the wrapper).
 * @returns {Promise<{name:string, newXp:number, statPointsGained:number, newAvailableStatPoints:number}>}
 */
export async function addXpToHorseCore(db, horseId, amount, reason) {
  const updated = await db.horse.update({
    where: { id: horseId },
    data: { horseXp: { increment: amount } },
    select: { name: true, horseXp: true, availableStatPoints: true },
  });

  const xpAfter = updated.horseXp;
  // statPointsGained derived from the ATOMIC post-increment value and its exact
  // pre-value (xpAfter - amount). Correct under concurrency because the row lock
  // from the update above serializes competing awards, so each 1,000-Horse-Point
  // threshold is credited exactly once no matter how the awards interleave.
  const gained =
    calculateAvailableStatPoints(xpAfter) - calculateAvailableStatPoints(xpAfter - amount);

  let pointsAfter = updated.availableStatPoints;
  if (gained > 0) {
    const bumped = await db.horse.update({
      where: { id: horseId },
      data: { availableStatPoints: { increment: gained } },
      select: { availableStatPoints: true },
    });
    pointsAfter = bumped.availableStatPoints;
  }

  // The audit row commits or rolls back with the Points write on the same client.
  await db.horseXpEvent.create({
    data: {
      horseId,
      amount,
      reason,
    },
  });

  // Equoria-y3nia: the Monthly horse points board, counted on the same client.
  await addHorseMonthlyTotals(db, horseId, { points: amount });

  return {
    name: updated.name,
    newXp: xpAfter,
    statPointsGained: gained,
    newAvailableStatPoints: pointsAfter,
  };
}

/**
 * The rest of a Horse Points award for a settlement that has already added the
 * Points to its horses in its own grouped, relative UPDATEs (the Conformation
 * settlement writes them with the title points, one statement per placing tier;
 * Equoria-k1p62.9, Equoria-cmw85.11). Same rules as addXpToHorseCore: every
 * 1,000 Points credits one stat point exactly once (from the post-increment
 * value the caller's UPDATE returned), and the HorseXpEvent audit rows commit or
 * roll back with the Points on the same transaction. One UPDATE per stat-point
 * gain and one INSERT, whatever the number of horses. The Monthly horse points
 * are the caller's to add with its result totals (recordSettledResultTotals).
 *
 * @param {object} db - the settlement `$transaction` client (holding the horse rows).
 * @param {Array<{ horseId: number, amount: number, reason: string, newXp: number }>} awards
 *   one per horse; `newXp` is the horse's Points after the caller's increment.
 * @returns {Promise<Map<number, number>>} stat points gained, by horse id.
 */
export async function creditIncrementedHorsePointsCore(db, awards) {
  const positive = awards.filter(a => Number.isInteger(a.amount) && a.amount > 0);
  const gainedByHorse = new Map();
  const idsByGain = new Map();
  for (const { horseId, amount, newXp } of positive) {
    const gained =
      calculateAvailableStatPoints(newXp) - calculateAvailableStatPoints(newXp - amount);
    gainedByHorse.set(horseId, gained);
    if (gained > 0) {
      idsByGain.set(gained, [...(idsByGain.get(gained) ?? []), horseId]);
    }
  }
  for (const [gained, ids] of idsByGain) {
    await db.horse.updateMany({
      where: { id: { in: ids } },
      data: { availableStatPoints: { increment: gained } },
    });
  }
  if (positive.length > 0) {
    await db.horseXpEvent.createMany({
      data: positive.map(({ horseId, amount, reason }) => ({ horseId, amount, reason })),
    });
  }
  return gainedByHorse;
}

/**
 * Award Horse Points and update available stat points.
 *
 * Public wrapper over {@link addXpToHorseCore}: opens its own `$transaction`
 * around the core and keeps the exact prior return shape
 * (success/currentXP/availableStatPoints/xpGained/statPointsGained) so existing
 * callers are unaffected.
 *
 * @param {number} horseId - Horse ID
 * @param {number} amount - Points to add
 * @param {string} reason - Reason for the award
 * @returns {Promise<Object>} Result object with success status and updated values
 */
export async function addXpToHorse(horseId, amount, reason) {
  try {
    // Validation
    if (!horseId) {
      throw new Error('Horse ID is required.');
    }
    if (typeof amount !== 'number' || amount <= 0) {
      throw new Error('XP amount must be a positive number.');
    }
    if (!reason || typeof reason !== 'string') {
      throw new Error('Reason is required and must be a string.');
    }

    const { name, newXp, statPointsGained, newAvailableStatPoints } = await prisma.$transaction(
      tx => addXpToHorseCore(tx, horseId, amount, reason),
    );

    logger.info(
      `[horseXpModel.addXpToHorse] Added ${amount} XP to horse ${name} (ID: ${horseId}). ` +
        `New XP: ${newXp}, Stat points gained: ${statPointsGained}, Available: ${newAvailableStatPoints}`,
    );

    return {
      success: true,
      currentXP: newXp,
      availableStatPoints: newAvailableStatPoints,
      xpGained: amount,
      statPointsGained,
    };
  } catch (error) {
    // A missing horse makes tx.horse.update throw Prisma P2025 inside the tx;
    // preserve the prior clean 'Horse not found.' message rather than leaking the
    // verbose Prisma text (the existing not-found test only requires success:false
    // + a string error, so this is a message-continuity nicety, not a contract).
    const message = error?.code === 'P2025' ? 'Horse not found.' : error.message;
    logger.error(`[horseXpModel.addXpToHorse] Error: ${message}`);
    return {
      success: false,
      error: message,
      currentXP: null,
      availableStatPoints: null,
      xpGained: 0,
      statPointsGained: 0,
    };
  }
}

/**
 * Validate if a stat name is valid for allocation
 * @param {string} statName - Name of the stat to validate
 * @returns {boolean} True if valid, false otherwise
 */
export function validateStatName(statName) {
  return validHorseStats.includes(statName);
}

// Numeric Boldness and Endurance are retired (CHAT-1208-TEN-STAT, Equoria-10u77.4). A request
// naming either gets this explicit refusal; it is never remapped to another stat.
const retiredStatNames = ['boldness', 'endurance'];

/**
 * The reason a stat name cannot be allocated, or null when it can.
 * @param {string} statName
 * @returns {string|null}
 */
export function statNameProblem(statName) {
  if (validateStatName(statName)) {
    return null;
  }
  if (retiredStatNames.includes(statName)) {
    return `${statName} is no longer a horse stat. Valid stats: ${validHorseStats.join(', ')}`;
  }
  return `Invalid stat name: ${statName}. Valid stats: ${validHorseStats.join(', ')}`;
}

/**
 * Allocate a stat point to a specific horse stat
 * @param {number} horseId - Horse ID
 * @param {string} statName - Name of the stat to increase
 * @param {{ ownerId?: string }} [options] - ownerId: the player spending; the write
 *   then matches only while they own the horse (`notOwned: true` otherwise)
 * @returns {Promise<Object>} Result object with success status and updated values
 */
export async function allocateStatPoint(horseId, statName, { ownerId } = {}) {
  try {
    // Validation
    if (!horseId) {
      throw new Error('Horse ID is required.');
    }
    if (!validateStatName(statName)) {
      throw new Error(statNameProblem(statName));
    }

    // Equoria-wsj2i: atomic conditional claim replaces the former read-check-write
    // TOCTOU (findUnique -> JS `<= 0` check -> UNCONDITIONAL decrement). The
    // `availableStatPoints: { gte: 1 }` predicate and the decrement are evaluated
    // by Postgres in ONE atomic UPDATE, so N concurrent allocations against a
    // single earned point yield exactly ONE successful claim — availableStatPoints
    // can never be driven negative and stat increments can never be minted for
    // free. statName is allow-list-validated above (validateStatName), so it is
    // safe to interpolate as a column key here.
    // Equoria-8t08u: the owner is part of the same UPDATE. A sale that commits
    // after the caller's ownership read is re-checked here by Postgres.
    const claim = await prisma.horse.updateMany({
      where: {
        id: horseId,
        availableStatPoints: { gte: 1 },
        ...(ownerId !== undefined && { userId: ownerId }),
      },
      data: {
        [statName]: { increment: 1 },
        availableStatPoints: { decrement: 1 },
      },
    });

    if (claim.count === 0) {
      // Nothing was written. With an ownerId, this read only picks the answer:
      // the horse is no longer theirs (or is gone), or it has no point to spend.
      // Without one, a missing id gets the no-points answer too.
      if (ownerId !== undefined) {
        const current = await prisma.horse.findUnique({
          where: { id: horseId },
          select: { userId: true },
        });
        if (current?.userId !== ownerId) {
          return {
            success: false,
            notOwned: true,
            error: 'Horse not found',
            statName: null,
            newStatValue: null,
            remainingStatPoints: null,
          };
        }
      }
      return {
        success: false,
        error: 'No stat points available for allocation.',
        statName: null,
        newStatValue: null,
        remainingStatPoints: null,
      };
    }

    // The claim already committed the atomic increment+decrement. Re-read the two
    // columns for the response payload (updateMany does not return the row).
    const updatedHorse = await prisma.horse.findUnique({
      where: { id: horseId },
      select: {
        name: true,
        [statName]: true,
        availableStatPoints: true,
      },
    });

    logger.info(
      `[horseXpModel.allocateStatPoint] Allocated 1 stat point to ${statName} for horse ${updatedHorse.name} (ID: ${horseId}). ` +
        `New ${statName}: ${updatedHorse[statName]}, Remaining points: ${updatedHorse.availableStatPoints}`,
    );

    return {
      success: true,
      statName,
      newStatValue: updatedHorse[statName],
      remainingStatPoints: updatedHorse.availableStatPoints,
    };
  } catch (error) {
    logger.error(`[horseXpModel.allocateStatPoint] Error: ${error.message}`);
    return {
      success: false,
      error: error.message,
      statName: null,
      newStatValue: null,
      remainingStatPoints: null,
    };
  }
}

/**
 * Get the horse's Points award history.
 * @param {number} horseId - Horse ID
 * @param {number|Object} limitOrOptions - Limit (for backward compatibility) or options object
 * @param {number} offset - Offset (for backward compatibility)
 * @returns {Promise<Object>} Result object with Points award events
 */
export async function getHorseXpHistory(horseId, limitOrOptions = {}, offset = 0) {
  try {
    // Handle both old signature (horseId, limit, offset) and new signature (horseId, options)
    let limit, startDate, endDate, cursor;
    if (typeof limitOrOptions === 'number') {
      // Old signature: getHorseXpHistory(horseId, limit, offset)
      limit = limitOrOptions;
    } else {
      // New signature: getHorseXpHistory(horseId, options)
      ({ limit = 50, offset = 0, startDate, endDate, cursor = null } = limitOrOptions);
    }

    if (limit === undefined) {
      limit = 50;
    }

    if (!horseId) {
      throw new Error('Horse ID is required.');
    }

    // Build where clause
    const where = { horseId };
    if (startDate || endDate) {
      where.timestamp = {};
      if (startDate) {
        where.timestamp.gte = startDate;
      }
      if (endDate) {
        where.timestamp.lte = endDate;
      }
    }

    const take = clampLimit(limit, { def: 50, max: 100 });

    // Keyset page (Equoria-cmw85.20): newest first, ties on the instant broken by id,
    // so an event written while the player pages is neither skipped nor repeated.
    // `cursor` continues a list; `offset` still works without one.
    const { items: events, pageInfo } = await findKeysetPage(
      args => prisma.horseXpEvent.findMany(args),
      {
        where,
        sort: [
          { key: 'timestamp', dir: 'desc', type: 'date' },
          { key: 'id', dir: 'desc', type: 'int' },
        ],
        limit: take,
        cursor,
        skip: Math.max(offset, 0),
      },
    );

    logger.info(
      `[horseXpModel.getHorseXpHistory] Retrieved ${events.length} XP events for horse ${horseId}`,
    );

    return {
      success: true,
      events,
      count: events.length,
      pagination: {
        limit: take,
        offset,
        hasMore: pageInfo.hasMore,
      },
      pageInfo,
    };
  } catch (error) {
    if (error instanceof InvalidCursorError) {
      throw error;
    }
    logger.error(`[horseXpModel.getHorseXpHistory] Error: ${error.message}`);
    throw new DatabaseError(`Failed to get horse XP history: ${error.message}`);
  }
}

/**
 * Get the horse's Points balance and stat allocation progress.
 * @param {number} horseId - Horse ID
 * @returns {Promise<Object>} Result object with Points and allocation status
 */
export async function getHorseXpStatus(horseId) {
  try {
    if (!horseId) {
      throw new Error('Horse ID is required.');
    }

    const horse = await prisma.horse.findUnique({
      where: { id: horseId },
      select: {
        id: true,
        name: true,
        horseXp: true,
        availableStatPoints: true,
      },
    });

    if (!horse) {
      throw new Error('Horse not found.');
    }

    // Calculate progress toward the next stat allocation.
    const currentXP = horse.horseXp || 0;
    const availableStatPoints = horse.availableStatPoints || 0;

    return {
      success: true,
      data: {
        horseId: horse.id,
        horseName: horse.name,
        currentXP,
        availableStatPoints,
        ...statPointProgress(currentXP),
      },
    };
  } catch (error) {
    logger.error(`[horseXpModel.getHorseXpStatus] Error: ${error.message}`);
    return {
      success: false,
      error: error.message,
    };
  }
}
