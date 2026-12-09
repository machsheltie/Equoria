/**
 * User Prize History service
 *
 * Data-access layer for GET /api/users/:userId/prize-history. Extracted
 * from userRoutes.mjs so the routes layer never touches prisma directly
 * (Equoria-becrm).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { resultsOfPlayer } from '../rules/playerResults.mjs';

/**
 * Fetch a user's competition prize-history with pagination metadata.
 * Returns `{ total, results }` where `results` is the page of raw
 * `CompetitionResult` rows (with horse `id` + `name` joined). Caller
 * is responsible for serializer-shaping the API response.
 *
 * @param {string} userId - owning user id
 * @param {{ limit: number, offset: number }} pagination
 * @returns {Promise<{ total: number, results: Array<object> }>}
 */
export async function getUserPrizeHistory(userId, { limit, offset }) {
  const [total, results] = await Promise.all([
    prisma.competitionResult.count({
      where: resultsOfPlayer(userId), // Equoria-r9q06 + Q-DESK-537 A: entered, or no entrant and the horse is theirs
    }),
    prisma.competitionResult.findMany({
      where: resultsOfPlayer(userId), // Equoria-r9q06 + Q-DESK-537 A: entered, or no entrant and the horse is theirs
      omit: { scoreInputs: true }, // Equoria-4q02c: staff only, never a player surface
      orderBy: { runDate: 'desc' },
      take: limit,
      skip: offset,
      include: {
        horse: { select: { id: true, name: true } },
      },
    }),
  ]);

  return { total, results };
}
