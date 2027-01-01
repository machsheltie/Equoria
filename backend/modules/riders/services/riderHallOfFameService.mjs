/**
 * The rider Hall of Fame's rider of the month (Equoria-75ypl.1).
 *
 * Of the five-star riders who retired in an Eastern month, the one with the most show wins joins
 * the Hall; a month without one adds nobody (Q-DESK-1275 A). On a tie the rider who needed fewer
 * shows joins, and if that is equal too, one is drawn by chance (Q-DESK-1287 A). The player the
 * rider worked for on retiring is recorded as the one who gets the keepsake (Q-DESK-1276 A).
 *
 * A month is decided once, after it has ended, and its row closes it for good, also when it is
 * empty. It is decided only when no show that a rider retired in it rode is still to be settled,
 * because a place paid later adds a show, maybe a win, maybe the fifth star. A month that waits,
 * and one that fails, keeps no row, so a later run takes it up again; so is a missed night made
 * up. Each month is decided on its own. The unique month decides between two runs at once.
 *
 * A rider's age and career weeks are never read here: they would give away the hidden retirement
 * age.
 */

import { randomInt } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameMonthKey, gameMonthsLater } from '../../../utils/gameTime.mjs';
import logger from '../../../utils/logger.mjs';

/**
 * January 2027, the first month whose retirements are all recorded: `Rider.retiredAt` is written
 * since the pass of January 4, and nothing is known about earlier ones.
 */
const firstRecordedMonth = new Date('2027-01-01T00:00:00-05:00');

/**
 * The Hall as a player reads it (Equoria-75ypl.3): every month's row, newest first, with the
 * name and figures copied when the rider was chosen. A month with nobody has them all null.
 * Only the rider and their record (Q-DESK-1288 A): the rider's row and the player are not read,
 * so nothing here can give away the hidden retirement age. One row a month, so no pages.
 */
export async function listRiderHallOfFame() {
  const rows = await prisma.riderHallOfFameEntry.findMany({
    select: {
      monthKey: true,
      firstName: true,
      lastName: true,
      totalWins: true,
      totalCompetitions: true,
    },
    orderBy: { monthKey: 'desc' },
  });
  return rows.map(row => ({
    month: row.monthKey,
    name: row.firstName === null ? null : `${row.firstName} ${row.lastName}`,
    wins: row.totalWins,
    shows: row.totalCompetitions,
  }));
}

/** The ended months from the one beginning at `firstMonth` that have no row yet, oldest first. */
async function undecidedMonths(firstMonth, now) {
  const months = [];
  let start = firstMonth;
  let end = gameMonthsLater(start, 1);
  while (end <= now) {
    months.push({ monthKey: gameMonthKey(start), start, end });
    start = end;
    end = gameMonthsLater(start, 1);
  }
  const decided = await prisma.riderHallOfFameEntry.findMany({
    where: { monthKey: { in: months.map(({ monthKey }) => monthKey) } },
    select: { monthKey: true },
  });
  const decidedKeys = new Set(decided.map(({ monthKey }) => monthKey));
  return months.filter(({ monthKey }) => !decidedKeys.has(monthKey));
}

/**
 * Whether a show ridden by a rider who retired from `start` up to `end`, of any stars, is still
 * to be settled. A show's saved ranking names the rider of each place (a held Parade's, of each
 * entry) and is cleared once every place is paid.
 *
 * A quarantined show is not waited for: after three failed tries the game no longer settles it by
 * itself (owner ruling 2026-10-23), and it may never be run. A cancelled show is never settled.
 */
async function awaitsSettlement({ start, end }) {
  const riders = await prisma.rider.findMany({
    where: { retired: true, retiredAt: { gte: start, lt: end } },
    select: { id: true },
  });
  const ids = JSON.stringify({ ids: riders.map(({ id }) => id) });
  const [{ waiting }] = await prisma.$queryRaw`
    SELECT EXISTS (
      SELECT 1 FROM "shows"
      WHERE "stagedOrdering" IS NOT NULL
        AND "status" NOT IN ('quarantined', 'cancelled')
        AND (
          jsonb_path_exists("stagedOrdering", '$[*].riderId ? (@ == $ids[*])', ${ids}::jsonb)
          OR jsonb_path_exists(
            "stagedOrdering", '$.entries[*].assignment.riderId ? (@ == $ids[*])', ${ids}::jsonb)
        )
    ) AS "waiting"`;
  return waiting;
}

/** The rider who joins the Hall for the month from `start` up to `end`, or undefined for nobody. */
async function pickRider({ start, end }) {
  const riders = await prisma.rider.findMany({
    where: { retired: true, starLevel: 'expert', retiredAt: { gte: start, lt: end } },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      totalWins: true,
      totalCompetitions: true,
      retiredFromUserId: true,
    },
    orderBy: [{ totalWins: 'desc' }, { totalCompetitions: 'asc' }],
  });
  const [best] = riders;
  const equals = riders.filter(
    rider =>
      rider.totalWins === best.totalWins && rider.totalCompetitions === best.totalCompetitions,
  );
  return equals.length > 1 ? equals[randomInt(equals.length)] : best;
}

/**
 * Write the month's row. The player's row is locked before the insert locks the rider's, in the
 * game's lock order, and a player who no longer exists gets no keepsake.
 *
 * @returns {Promise<boolean>} false when another run had already decided the month
 * @throws when the rider is in the Hall already, so the month cannot be written
 */
function closeMonth(monthKey, rider) {
  return prisma.$transaction(async tx => {
    let row = { monthKey };
    if (rider) {
      const { id: riderId, retiredFromUserId, ...copied } = rider;
      const [player] = await tx.$queryRaw`
        SELECT "id" FROM "User" WHERE "id" = ${retiredFromUserId} FOR KEY SHARE`;
      row = { monthKey, riderId, ...copied, keepsakeUserId: player?.id ?? null };
    }
    const { count } = await tx.riderHallOfFameEntry.createMany({
      data: [row],
      skipDuplicates: true,
    });
    // A skipped row means another run's month, unless it was the rider that clashed.
    if (count === 0 && (await tx.riderHallOfFameEntry.count({ where: { monthKey } })) === 0) {
      throw new Error(`rider ${row.riderId} is already in the Hall of Fame`);
    }
    return count === 1;
  });
}

/**
 * Decide every ended month that has no row yet and waits for no show.
 *
 * @param {{ now?: Date, firstMonth?: Date }} [options] - `firstMonth` is 00:00 Eastern on the 1st
 *   of the earliest month to decide (tests own their months that way)
 * @returns {Promise<{ chosen: number, empty: number }>} the months this run closed, with a rider
 *   and with nobody
 * @throws {AggregateError} after every month has had its turn, when any of them failed
 */
export async function chooseRidersOfTheMonth({
  now = new Date(),
  firstMonth = firstRecordedMonth,
} = {}) {
  const closed = { chosen: 0, empty: 0 };
  const failures = [];
  for (const month of await undecidedMonths(firstMonth, now)) {
    try {
      // Asked before the riders are read, so a show settled in between is counted.
      if (await awaitsSettlement(month)) {
        logger.info(`[riderHallOfFame] ${month.monthKey} waits for a show still to be settled`);
        continue;
      }
      const rider = await pickRider(month);
      if (await closeMonth(month.monthKey, rider)) {
        closed[rider ? 'chosen' : 'empty'] += 1;
      }
    } catch (error) {
      failures.push(new Error(`${month.monthKey}: ${error.message}`, { cause: error }));
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(
      failures,
      `${failures.length} months of the rider Hall of Fame could not be decided: ${failures
        .map(failure => failure.message)
        .join('; ')}`,
    );
  }
  return closed;
}
