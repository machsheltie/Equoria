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
  startOfGameMonth,
} from '../../utils/gameTime.mjs';
import { materialOfThemeShow } from '../../modules/crafting/index.mjs';
import { getWeeklyRewardView } from '../../modules/economy/index.mjs';
import { currentWeeklyTaskWeek } from '../../modules/events/index.mjs';

/** The Eastern date of the last day of the instant's game month. */
function lastDayOfGameMonth(now) {
  const { year, month } = gameDateParts(now);
  // Day 0 of the next month.
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** An event Parade not yet run: the game's own, so no host and no club. */
const openEventParade = Object.freeze({
  showType: 'parade',
  status: 'open',
  hostUserId: null,
  createdByUserId: null,
  createdByClubId: null,
});

/** The first event Parade that runs at or after `from`. */
function nextEventParade(from) {
  return prisma.show.findFirst({
    where: { ...openEventParade, runDate: { gte: from } },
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
 * The name of this month's material (Equoria-hmm14.4, Q-DESK-981 A) while a Parade that gives
 * it still takes entries. A Parade opened last month gives last month's, so it does not count.
 */
async function materialToWin(now) {
  const parade = await prisma.show.findFirst({
    where: {
      ...openEventParade,
      openDate: { gte: startOfGameMonth(now), lte: now },
      closeDate: { gt: now },
    },
    select: { id: true, openDate: true },
  });
  return parade ? (await materialOfThemeShow(prisma, parade)).name : null;
}

/** Crafts are announced a week before their first day (Q-DESK-587). */
const craftNoticeDays = 7;

/**
 * The 15th of this month, while it is still ahead and the published theme has a ridden show
 * planned for it that has not opened. Never the 1st: those open within the hour.
 */
async function nextThemeShowDay(now) {
  if (gameDateParts(now).day >= 15) {
    return null;
  }
  const monthKey = gameMonthKey(now);
  const waiting = await prisma.seasonalThemeShow.findFirst({
    where: {
      theme: { monthKey, status: 'published' },
      openingDay: 15,
      showType: 'ridden',
      showId: null,
    },
    select: { id: true },
  });
  return waiting ? `${monthKey}-15` : null;
}

/**
 * The published themes' crafts, chosen by date and not by month: from a week before the first
 * day through the last day. Names and dates only.
 */
function currentCrafts(now) {
  const noticeThrough = gameDateKey(startOfGameDayIndex(gameDayIndex(now) + craftNoticeDays));
  return prisma.seasonalCraft.findMany({
    where: {
      theme: { status: 'published' },
      startsOn: { lte: noticeThrough },
      endsOn: { gte: gameDateKey(now) },
    },
    select: { name: true, details: true, startsOn: true, endsOn: true },
    orderBy: [{ startsOn: 'asc' }, { id: 'asc' }],
  });
}

/**
 * @param {string} userId the signed-in player
 * @param {{ now?: Date }} [options]
 * @returns {Promise<{ today: string, themeName: string|null, themeEndsOn: string|null,
 *   materialName: string|null, showDays: string[], weekEndsOn: string|null,
 *   nextShowDay: string|null,
 *   crafts: Array<{ name: string, details: string, startsOn: string, endsOn: string }> }>} `themeName`
 *   and `themeEndsOn` are null until the month's theme is published; `materialName` is null
 *   when no Parade open to entries gives the month's material; `weekEndsOn` (the Sunday) is
 *   null when the player has no tasks to see this week; `nextShowDay` (the 15th) is null when
 *   no theme show is waiting to open then
 */
export async function getSeasonalComingUp(userId, { now = new Date() } = {}) {
  const { weekKey, endsAt } = currentWeeklyTaskWeek(now);
  const [theme, materialName, showDays, week, nextShowDay, crafts] = await Promise.all([
    prisma.seasonalTheme.findUnique({
      where: { monthKey: gameMonthKey(now) },
      select: { name: true, status: true },
    }),
    materialToWin(now),
    nextParadeDays(now),
    getWeeklyRewardView({ userId, weekKey, now }),
    nextThemeShowDay(now),
    currentCrafts(now),
  ]);
  const published = theme?.status === 'published';
  return {
    today: gameDateKey(now),
    themeName: published ? theme.name : null,
    themeEndsOn: published ? lastDayOfGameMonth(now) : null,
    materialName,
    showDays,
    weekEndsOn: week ? gameDateKey(endsAt.getTime() - 1) : null,
    nextShowDay,
    crafts,
  };
}
