/**
 * The monthly President vote (Equoria-eg6wa.2).
 *
 * The game opens it by itself in every club on the 1st (Q-DESK-913, 1002); nobody starts one by
 * hand. It stays open 7 days (Q-DESK-1001). A club founded during a month holds its first vote on
 * the next 1st (Q-DESK-1009). All dates are Eastern.
 *
 * The job runs every night: a missed 1st is made up on the next run, through the 7th, with 7 full
 * days. After that the month is left out, so a vote never opens late in a month.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  gameDateParts,
  gameDayIndex,
  gameMonthKey,
  startOfGameDayIndex,
  startOfGameMonth,
} from '../../../utils/gameTime.mjs';
import { lockClubRowTx } from './clubLock.mjs';

const voteDays = 7;
const lastOpeningDay = 7;

/**
 * Open one club's vote for the month of `now`, unless it had one or another vote is still running.
 * The Club lock puts two runs in a line, so the second finds the first one's vote.
 *
 * @returns {Promise<boolean>} whether a vote was opened
 */
function openClubVote(clubId, now) {
  const automaticMonth = gameMonthKey(now);
  return prisma.$transaction(async tx => {
    if (!(await lockClubRowTx(tx, clubId))) {
      return false;
    }
    const inTheWay = await tx.clubElection.findFirst({
      where: { clubId, OR: [{ status: { not: 'closed' } }, { automaticMonth }] },
      select: { id: true },
    });
    if (inTheWay) {
      return false;
    }
    await tx.clubElection.create({
      data: {
        clubId,
        position: 'President',
        status: 'open',
        startsAt: now,
        endsAt: startOfGameDayIndex(gameDayIndex(now) + voteDays),
        automaticMonth,
      },
      select: { id: true },
    });
    return true;
  });
}

/**
 * Open this month's President vote in every club that is due one. Each club is its own
 * transaction: one that fails does not hold up the others, and the run then fails with every
 * error, so the next night tries again.
 *
 * @param {{ now?: Date, clubIds?: number[] }} [options] - `clubIds` scopes the run (tests own
 *   their fixtures that way); omitted, every club is considered.
 * @returns {Promise<{ opened: number, skipped: number }>} `skipped` counts due clubs that already
 *   had a vote running
 */
export async function openMonthlyPresidentVotes({ now = new Date(), clubIds } = {}) {
  if (gameDateParts(now).day > lastOpeningDay) {
    return { opened: 0, skipped: 0 };
  }
  const due = await prisma.club.findMany({
    where: {
      createdAt: { lt: startOfGameMonth(now) },
      elections: { none: { automaticMonth: gameMonthKey(now) } },
      ...(Array.isArray(clubIds) ? { id: { in: clubIds } } : {}),
    },
    select: { id: true },
    orderBy: { id: 'asc' },
  });

  let opened = 0;
  let skipped = 0;
  const failures = [];
  for (const { id } of due) {
    try {
      if (await openClubVote(id, now)) {
        opened += 1;
      } else {
        skipped += 1;
      }
    } catch (error) {
      failures.push(new Error(`club ${id}: ${error.message}`, { cause: error }));
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(
      failures,
      `${failures.length} of ${due.length} monthly club votes could not be opened: ${failures
        .map(failure => failure.message)
        .join('; ')}`,
    );
  }
  return { opened, skipped };
}
