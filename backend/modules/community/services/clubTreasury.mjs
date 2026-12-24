/**
 * Club treasury (Equoria-yu25a).
 *
 * Owner rulings 2026-12-15:
 *   - Q-DESK-800: every club starts with 100,000 coins and receives a weekly
 *     pay of 10,000 coins. The start is the Club.treasuryBalance column default;
 *     the migration that added it gave every club existing at launch the same
 *     100,000 once.
 *   - Q-DESK-802: the balance pays each club show prize; a club with too little
 *     left cannot start a prize show until its next weekly pay.
 *   - Q-DESK-811 / 812: the prize leaves the balance when the show is created
 *     and comes back if the owner cancels it or nobody enters it.
 *
 * The weekly pay comes at the start of each game week, Monday 00:00 Eastern:
 * the same week the club's 10-shows-a-week limit counts in, so ten regular
 * shows a week spend exactly one week's pay (design 3.5a). Game time is
 * Eastern, never UTC.
 *
 * Every change to a balance here runs inside the caller's Prisma transaction or
 * its own one.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameDayIndex, startOfGameWeek } from '../../../utils/gameTime.mjs';

/** Coins every club starts with (the Club.treasuryBalance default). */
export const clubStartingTreasury = 100_000;

/** Coins every club receives each game week. */
export const clubWeeklyPay = 10_000;

/** Monday, as startOfGameWeek numbers days (0 = Sunday). */
const payWeekStartDay = 1;

/** The plain refusal the president sees when the club cannot cover a prize (P-25o). */
export const clubTreasuryShortMessage = "Your club's treasury cannot cover this prize yet.";

/** A club's balance cannot cover an amount; nothing was taken. */
export class ClubTreasuryShortError extends Error {
  constructor() {
    super(clubTreasuryShortMessage);
    this.name = 'ClubTreasuryShortError';
    this.code = 'clubTreasuryShort';
  }
}

/**
 * The start of the club pay week containing `now`: Monday 00:00 Eastern.
 * @param {Date} [now]
 * @returns {Date}
 */
export function startOfClubPayWeek(now = new Date()) {
  return startOfGameWeek(now, payWeekStartDay);
}

/** Whole game weeks from one pay-week start to a later one (exact across DST). */
function weeksBetween(earlierWeekStart, laterWeekStart) {
  return Math.round((gameDayIndex(laterWeekStart) - gameDayIndex(earlierWeekStart)) / 7);
}

/**
 * Pay every club its weekly 10,000 for each game week that has begun since its
 * last pay, up to and including the week containing `now`. A club that has
 * never been paid counts from the first week that began after it was founded,
 * so a new club's first pay comes at the next Monday 00:00 Eastern.
 *
 * Exactly once per week: each club's pay is one conditional update that
 * succeeds only while its treasuryPaidWeekStart still holds the value this run
 * read, so a rerun, or two runs at once, cannot pay a week twice.
 *
 * @param {{ now?: Date, clubIds?: number[] }} [options] - `clubIds` scopes the
 *   run (tests own their fixtures that way); omitted, every club is considered.
 * @param {import('@prisma/client').PrismaClient} [client]
 * @returns {Promise<{ weekStart: Date, clubsPaid: number, coinsPaid: number }>}
 */
export async function payClubTreasuryWeeks({ now = new Date(), clubIds } = {}, client = prisma) {
  const weekStart = startOfClubPayWeek(now);
  const due = await client.club.findMany({
    where: {
      createdAt: { lt: weekStart },
      OR: [{ treasuryPaidWeekStart: null }, { treasuryPaidWeekStart: { lt: weekStart } }],
      ...(Array.isArray(clubIds) ? { id: { in: clubIds } } : {}),
    },
    select: { id: true, createdAt: true, treasuryPaidWeekStart: true },
    orderBy: { id: 'asc' },
  });

  let clubsPaid = 0;
  let coinsPaid = 0;
  for (const club of due) {
    const lastPaid = club.treasuryPaidWeekStart ?? startOfClubPayWeek(club.createdAt);
    const weeks = weeksBetween(lastPaid, weekStart);
    if (weeks <= 0) {
      continue;
    }
    const amount = weeks * clubWeeklyPay;
    const paid = await client.$transaction(tx =>
      tx.club.updateMany({
        where: { id: club.id, treasuryPaidWeekStart: club.treasuryPaidWeekStart },
        data: { treasuryBalance: { increment: amount }, treasuryPaidWeekStart: weekStart },
      }),
    );
    if (paid.count === 1) {
      clubsPaid += 1;
      coinsPaid += amount;
    }
  }
  return { weekStart, clubsPaid, coinsPaid };
}

/**
 * Take `amount` coins from a club's balance inside the caller's transaction, or
 * throw ClubTreasuryShortError and take nothing. One guarded statement: two
 * transactions that both want the last coins queue on the club row, and the
 * second re-reads the balance and is refused (the database check keeps the
 * balance from going below zero as well).
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number} clubId
 * @param {number} amount - a positive whole number of coins
 */
export async function takeFromClubTreasuryTx(tx, clubId, amount) {
  const taken = await tx.club.updateMany({
    where: { id: clubId, treasuryBalance: { gte: amount } },
    data: { treasuryBalance: { decrement: amount } },
  });
  if (taken.count !== 1) {
    throw new ClubTreasuryShortError();
  }
}

/**
 * Put `amount` coins back into a club's balance inside the caller's
 * transaction. Returns false when the club no longer exists.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number} clubId
 * @param {number} amount - a positive whole number of coins
 * @returns {Promise<boolean>}
 */
export async function returnToClubTreasuryTx(tx, clubId, amount) {
  const returned = await tx.club.updateMany({
    where: { id: clubId },
    data: { treasuryBalance: { increment: amount } },
  });
  return returned.count === 1;
}
