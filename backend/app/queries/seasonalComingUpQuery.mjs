/**
 * What is coming up on the Seasonal Events page (application query layer; Equoria-y82j8;
 * owner ruling Q-DESK-906 A). It joins the month's theme, the game's Parades (Competition)
 * and the player's weekly tasks (Economy), so it lives above those modules.
 *
 * Every date is an Eastern calendar date, 'YYYY-MM-DD'. `today` is the game's own date, so
 * the page never asks the player's device what day it is.
 *
 * The month's theme and the week's theme can differ: a week keeps the theme of its Monday
 * (Q-DESK-574), so on the first days of a month the tasks may still be last month's.
 */
import prisma from '../../../packages/database/prismaClient.mjs';
import {
  gameDateKey,
  gameDateParts,
  gameDayIndex,
  gameMonthKey,
  startOfGameDay,
  startOfGameDayIndex,
} from '../../utils/gameTime.mjs';
import { getWeeklyRewardView } from '../../modules/economy/index.mjs';
import { currentWeeklyTaskWeek } from '../../modules/events/index.mjs';

/** The Eastern date of the last day of the instant's game month. */
function lastDayOfGameMonth(now) {
  const { year, month } = gameDateParts(now);
  // Day 0 of the next month.
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** The first event Parade that runs at or after `from`: the game's own, so no host and no club. */
function nextEventParade(from) {
  return prisma.show.findFirst({
    where: {
      showType: 'parade',
      status: 'open',
      hostUserId: null,
      createdByUserId: null,
      createdByClubId: null,
      runDate: { gte: from },
    },
    orderBy: { runDate: 'asc' },
    select: { runDate: true },
  });
}

/**
 * The next two different Parade nights, today's included. Read from `runDate` alone: time
 * given back after an outage moves only that.
 */
async function nextParadeDays(now) {
  const first = await nextEventParade(startOfGameDay(now));
  if (!first) {
    return [];
  }
  const second = await nextEventParade(startOfGameDayIndex(gameDayIndex(first.runDate) + 1));
  return [first, ...(second ? [second] : [])].map(show => gameDateKey(show.runDate));
}

/**
 * @param {string} userId the signed-in player
 * @param {{ now?: Date }} [options]
 * @returns {Promise<{ today: string, themeName: string|null, themeEndsOn: string|null,
 *   showDays: string[], weekEndsOn: string|null }>} `themeName` and `themeEndsOn` are null
 *   until the month's theme is published; `weekEndsOn` (the Sunday) is null when the player
 *   has no tasks to see this week
 */
export async function getSeasonalComingUp(userId, { now = new Date() } = {}) {
  const { weekKey, endsAt } = currentWeeklyTaskWeek(now);
  const [theme, showDays, week] = await Promise.all([
    prisma.seasonalTheme.findUnique({
      where: { monthKey: gameMonthKey(now) },
      select: { name: true, status: true },
    }),
    nextParadeDays(now),
    getWeeklyRewardView({ userId, weekKey, now }),
  ]);
  const published = theme?.status === 'published';
  return {
    today: gameDateKey(now),
    themeName: published ? theme.name : null,
    themeEndsOn: published ? lastDayOfGameMonth(now) : null,
    showDays,
    weekEndsOn: week ? gameDateKey(endsAt.getTime() - 1) : null,
  };
}
