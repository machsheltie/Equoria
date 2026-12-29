/**
 * User Prize History service
 *
 * Data-access layer for GET /api/users/:userId/prize-history. Extracted
 * from userRoutes.mjs so the routes layer never touches prisma directly
 * (Equoria-becrm).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { myResultsOrder, resultsOfPlayer } from '../rules/playerResults.mjs';
import { computeUserCompetitionStats } from './userStatsService.mjs';

/** How many Eastern game days each date filter covers, today included ('all' is no filter). */
const dateRangeDays = Object.freeze({ '7days': 7, '30days': 30, '90days': 90 });

/**
 * The order for each sortable column. Each ends in the run date and id, so rows
 * that tie never repeat or go missing between two pages. A result with no
 * placing, or none recorded for its prize, comes last in either direction.
 */
const orderBy = Object.freeze({
  date: direction => [{ runDate: direction }, { id: direction }],
  prize: direction => [{ prizeWon: { sort: direction, nulls: 'last' } }, ...myResultsOrder],
  placement: direction => [{ placement: { sort: direction, nulls: 'last' } }, ...myResultsOrder],
});

/** The accepted query values, for the route's validation. */
export const prizeHistoryDateRanges = Object.freeze(['all', ...Object.keys(dateRangeDays)]);
export const prizeHistorySortFields = Object.freeze(Object.keys(orderBy));

/**
 * Fetch one page of a user's competition prize history (Equoria-qwq3t).
 *
 * `total` and `results` follow the filters. `summary` and `filterOptions` never
 * do: they cover the whole career, and `summary` is the calculation Profile
 * shows, so the two pages agree. Caller is responsible for serializer-shaping
 * the API response.
 *
 * @param {string} userId - owning user id
 * @param {object} query
 * @param {number} query.limit
 * @param {number} query.offset
 * @param {string} [query.dateRange] one of `prizeHistoryDateRanges`
 * @param {number} [query.horseId]
 * @param {string} [query.discipline]
 * @param {string} [query.sortBy] one of `prizeHistorySortFields`
 * @param {'asc'|'desc'} [query.sortDirection]
 * @param {Date} [query.now] the moment the date filter counts back from
 * @returns {Promise<{ total: number, results: Array<object>, summary: object, filterOptions: object }>}
 */
export async function getUserPrizeHistory(
  userId,
  {
    limit,
    offset,
    dateRange,
    horseId,
    discipline,
    sortBy = 'date',
    sortDirection = 'desc',
    now = new Date(),
  },
) {
  const career = resultsOfPlayer(userId); // Equoria-r9q06 + Q-DESK-537 A: entered, or no entrant and the horse is theirs
  const days = dateRangeDays[dateRange];
  const where = {
    ...career,
    ...(days && { runDate: { gte: startOfGameDayIndex(gameDayIndex(now) - (days - 1)) } }),
    ...(horseId && { horseId }),
    ...(discipline && { discipline }),
  };

  const [total, results, stats, horses, disciplines] = await Promise.all([
    prisma.competitionResult.count({ where }),
    prisma.competitionResult.findMany({
      where,
      omit: { scoreInputs: true }, // Equoria-4q02c: staff only, never a player surface
      orderBy: orderBy[sortBy](sortDirection),
      take: limit,
      skip: offset,
      include: {
        horse: { select: { id: true, name: true } },
      },
    }),
    computeUserCompetitionStats(userId),
    prisma.horse.findMany({
      where: { competitionResults: { some: career } },
      select: { id: true, name: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }),
    prisma.competitionResult.groupBy({
      by: ['discipline'],
      where: career,
      orderBy: { discipline: 'asc' },
    }),
  ]);

  const { totalCompetitions, totalWins, winRate, totalPrizeMoney } = stats;
  return {
    total,
    results,
    summary: { totalCompetitions, totalWins, winRate, totalPrizeMoney },
    filterOptions: { horses, disciplines: disciplines.map(row => row.discipline) },
  };
}
