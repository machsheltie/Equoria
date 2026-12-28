/**
 * Naming a quarter's Prestige Clubs (Equoria-1zgbx.1).
 *
 * A club earns a quarter when three different members each have a Qualifier-or-higher placing in
 * it, one of them a win above Qualifier (Q-DESK-777; the rule is judgeQuarter in horses). A result
 * counts for one club only: the one its owner had been in longest when the show ran (Q-DESK-1064).
 * Leaving the club or selling the horse later changes nothing.
 *
 * A club is named once per quarter and for good. Its members can make their pennant until the next
 * quarter ends (Q-DESK-778). Nothing here touches a score, coins or Horse Points.
 *
 * Only the last two closed quarters are judged. That makes up missed nights and late payouts, and
 * keeps a later change of the rule from naming clubs for old quarters: whoever changes the rule
 * must also set the first quarter it applies to.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameQuarterBounds, gameQuarterKey, gameQuarterMonths } from '../../../utils/gameTime.mjs';
import logger from '../../../utils/logger.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';
import {
  judgeQuarter,
  latePrestigeResults,
  quarterlyPrestigeRulesVersion,
  quarterPrestigeResults,
} from '../../horses/index.mjs';
import { lockClubRowTx } from './clubLock.mjs';

const noticeType = 'clubPrestigeNamed';

/** A little over a day, so a nightly run sees every result written since the last one. */
const lateResultMs = 30 * 60 * 60 * 1000;

const quarterBefore = quarter => gameQuarterKey(gameQuarterBounds(quarter).start.getTime() - 1);

/** The club a result counts for; undefined when its owner was in none, or none was recorded. */
const creditedClubOf = result => result.runOwnerClubIds?.[0];

/**
 * Name one club and tell its members of today, all or nothing. The Club lock and the unique key on
 * club and quarter let one run write the row; only that run tells anyone.
 *
 * @returns {Promise<boolean>} false when the club is gone or was already named
 */
async function nameClub({ clubId, quarter, evidence, now }) {
  const closesAt = gameQuarterBounds(gameQuarterKey(gameQuarterBounds(quarter).end)).end;
  const told = await prisma.$transaction(
    async tx => {
      if (!(await lockClubRowTx(tx, clubId))) {
        return null;
      }
      const { name: clubName, members } = await tx.club.findUniqueOrThrow({
        where: { id: clubId },
        select: { name: true, members: { select: { userId: true }, orderBy: { userId: 'asc' } } },
      });
      const written = await tx.clubPrestigeQuarter.createManyAndReturn({
        data: [
          {
            clubId,
            clubName,
            quarter,
            evidence,
            rulesVersion: quarterlyPrestigeRulesVersion,
            closesAt,
            namedAt: now,
          },
        ],
        skipDuplicates: true,
        select: { id: true },
      });
      if (written.length === 0) {
        return null;
      }
      const payload = { clubId, clubName, months: gameQuarterMonths(quarter) };
      for (const { userId } of members) {
        await createNotificationTx(tx, userId, noticeType, payload);
      }
      return { members, payload };
    },
    { timeout: 30000 },
  );
  if (!told) {
    return false;
  }
  for (const { userId } of told.members) {
    finalizeNotificationAfterCommit(userId, noticeType, told.payload);
  }
  if (closesAt <= now) {
    logger.error(
      `[clubPrestigeNaming] club ${clubId} was named for ${quarter} after its time to make a pennant ended`,
    );
  }
  return true;
}

/** Report results that can no longer earn a club anything, so that a person can look at them. */
async function reportLateResults({ oldestQuarter, now, inScope }) {
  const late = await latePrestigeResults({
    ranBefore: gameQuarterBounds(oldestQuarter).start,
    writtenSince: new Date(now.getTime() - lateResultMs),
  });
  const shows = new Set(late.filter(r => inScope(creditedClubOf(r))).map(r => r.showId));
  if (shows.size > 0) {
    logger.error(
      `[clubPrestigeNaming] results paid too late to count for a club, of shows that ran before ${oldestQuarter}: ${[...shows].join(', ')}`,
    );
  }
}

/**
 * Name every club that has earned one of the last two closed quarters and has no row for it yet.
 * Each club is its own transaction: one that fails does not hold up the others, and the run then
 * fails with every error, so the next night tries again.
 *
 * @param {{ now?: Date, clubIds?: number[] }} [options] - `clubIds` scopes the run (tests own
 *   their fixtures that way); omitted, every club is considered.
 * @returns {Promise<{ named: number }>} how many this run named
 */
export async function nameClubPrestigeQuarters({ now = new Date(), clubIds } = {}) {
  const inScope = clubId => clubId !== undefined && (!clubIds || clubIds.includes(clubId));
  const lastQuarter = quarterBefore(gameQuarterKey(now));
  const oldestQuarter = quarterBefore(lastQuarter);

  await reportLateResults({ oldestQuarter, now, inScope });

  let named = 0;
  const failures = [];
  for (const quarter of [oldestQuarter, lastQuarter]) {
    const resultsByClub = Map.groupBy(await quarterPrestigeResults(quarter), creditedClubOf);
    const alreadyNamed = await prisma.clubPrestigeQuarter.findMany({
      where: { quarter },
      select: { clubId: true },
    });
    const done = new Set(alreadyNamed.map(row => row.clubId));

    for (const [clubId, results] of resultsByClub) {
      if (!inScope(clubId) || done.has(clubId)) {
        continue;
      }
      try {
        const evidence = judgeQuarter(results, 'runOwnerId');
        if (evidence && (await nameClub({ clubId, quarter, evidence, now }))) {
          named += 1;
        }
      } catch (error) {
        failures.push(new Error(`club ${clubId}, ${quarter}: ${error.message}`, { cause: error }));
      }
    }
  }

  if (failures.length > 0) {
    throw new AggregateError(
      failures,
      `${failures.length} Prestige Clubs could not be named: ${failures
        .map(failure => failure.message)
        .join('; ')}`,
    );
  }
  return { named };
}
