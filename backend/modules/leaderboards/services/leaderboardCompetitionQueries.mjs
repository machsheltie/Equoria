/**
 * Leaderboards — competition-result queries the routes and boards share
 *
 * The routes layer does not import prisma directly (Equoria-becrm). The
 * groupBy helpers behind the old GET /leaderboards/competition list went with
 * that route (owner ruling 2026-10-28, q151, Equoria-a7f1p).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  resultsOfSettledShows,
  unsettledGainsOfHorse,
  withoutUnsettledStatGains,
} from '../../users/index.mjs';

/**
 * Equoria-xxdqh (owner ruling 2026-10-22): the minimum shows entered before a
 * horse appears on the win-percentage board.
 */
export const winPercentageMinShows = 100;

/**
 * Fetch the horse-leaderboard-profile row + competitionResults summary
 * used by `GET /api/leaderboards/horse/:horseId`. Returns `null` if the
 * row no longer exists. Any player may read it, so a show still paying its
 * placements is in neither the results, `totalEarnings` nor the stats (Equoria-54vp8), as on
 * the boards. The reads share one snapshot, so a placement paid between them is in both or in
 * neither (Equoria-g31m4).
 *
 * @param {number} horseId
 * @param {{ client?: object }} [options] a Prisma client
 * @returns {Promise<object|null>}
 */
export async function getHorseProfileForLeaderboard(horseId, { client = prisma } = {}) {
  const { horse, unsettled } = await client.$transaction(
    async tx => {
      const horse = await tx.horse.findUnique({
        where: { id: horseId },
        select: {
          id: true,
          name: true,
          age: true,
          dateOfBirth: true,
          sex: true,
          speed: true,
          stamina: true,
          agility: true,
          balance: true,
          strength: true,
          precision: true,
          intelligence: true,
          flexibility: true,
          obedience: true,
          focus: true,
          totalEarnings: true,
          breed: { select: { name: true } },
          competitionResults: {
            select: { placement: true },
            where: { placement: { not: null }, ...resultsOfSettledShows },
          },
        },
      });
      const [settled] = horse ? await withoutUnsettledStatGains(tx, [horse]) : [null];
      return { horse: settled, unsettled: await unsettledGainsOfHorse(tx, horseId) };
    },
    // Wait for a free connection as a plain read does; Prisma's own limit is 2 seconds.
    { isolationLevel: 'RepeatableRead', maxWait: 10_000 },
  );
  return (
    horse && {
      ...horse,
      totalEarnings: Math.max(0, (Number(horse.totalEarnings) || 0) - unsettled.winnings),
    }
  );
}
