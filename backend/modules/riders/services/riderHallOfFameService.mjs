/**
 * The rider Hall of Fame's rider of the month (Equoria-75ypl.1).
 *
 * Of the five-star riders who retired in an Eastern month, the one with the most show wins joins
 * the Hall; a month without one adds nobody (Q-DESK-1275 A). On a tie the rider who needed fewer
 * shows joins, and if that is equal too, one is drawn by chance (Q-DESK-1287 A). The player the
 * rider worked for on retiring is recorded as the one who gets the keepsake (Q-DESK-1276 A).
 *
 * A month is decided once, after it has ended, and its row closes it for good, also when it is
 * empty. Every ended month without a row is decided, so a missed night is made up by the next run.
 * The unique month decides between two runs at once.
 *
 * A rider's age and career weeks are never read here: they would give away the hidden retirement
 * age.
 */

import { randomInt } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameMonthKey, gameMonthsLater } from '../../../utils/gameTime.mjs';

/**
 * January 2027, the first month whose retirements are all recorded: `Rider.retiredAt` is written
 * since the pass of January 4, and nothing is known about earlier ones.
 */
const firstRecordedMonth = new Date('2027-01-01T00:00:00-05:00');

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
    return count === 1;
  });
}

/**
 * Decide every ended month that has no row yet.
 *
 * @param {{ now?: Date, firstMonth?: Date }} [options] - `firstMonth` is 00:00 Eastern on the 1st
 *   of the earliest month to decide (tests own their months that way)
 * @returns {Promise<{ chosen: number, empty: number }>} the months this run closed, with a rider
 *   and with nobody
 */
export async function chooseRidersOfTheMonth({
  now = new Date(),
  firstMonth = firstRecordedMonth,
} = {}) {
  const closed = { chosen: 0, empty: 0 };
  for (const month of await undecidedMonths(firstMonth, now)) {
    const rider = await pickRider(month);
    if (await closeMonth(month.monthKey, rider)) {
      closed[rider ? 'chosen' : 'empty'] += 1;
    }
  }
  return closed;
}
