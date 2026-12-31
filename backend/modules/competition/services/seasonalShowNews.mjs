/**
 * The News entries due for the month's event Parades (Equoria-4m2ca.1). The month's crafts are
 * handed on with them (Equoria-4m2ca.4), so the hourly job posts all the seasonal News at once.
 *
 * Owner ruling (2026-10-23, on Equoria-4m2ca): News posts when something opens, the day
 * before and when it closes; only seasonal shows, never regular ones.
 *
 * Three entries for each opening SET, not for each show: the set is what the game opened on
 * the month's theme (themeParadeService.mjs). A show belongs to it only if the game runs it
 * (no creating player or club) and it opened when the theme says its Parades opened.
 *
 * The set opens with one closing time, but Time Back later moves the close of the shows that
 * are still open (Equoria-4m2ca.13). The News follows the latest close among those (once
 * none is open, among those not cancelled). The source keys keep the set's original close,
 * so a moved close never posts an entry a second time; a published entry keeps its wording.
 *
 *   open       when the set opens, while it takes entries
 *   last call  from the day before the closing day, while it takes entries
 *   closed     once entries have closed
 *
 * A set closing around midnight closes "tonight": its last call goes out on its last day of
 * entry, which for a close in the small hours is the day before. (A set opened at 00:04
 * closes at 00:04, or at 11:04 pm or 1:04 am in a week the clocks change.) A set closing
 * during the day has its last call the day before, "tomorrow". An entry that was missed
 * (the server was down) is still posted while true, the opening and the closing one for two
 * game days, as Club News looks back.
 *
 * This only reads. The hourly job hands the entries to the News module, which posts each
 * sourceKey once, so asking again at any time posts nothing twice.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  gameDateKey,
  gameDateParts,
  gameDayIndex,
  startOfGameDay,
  startOfGameDayIndex,
} from '../../../utils/gameTime.mjs';
import { msPerWeek } from '../../../constants/time.mjs';
import { collectSeasonalCraftNews } from '../../economy/index.mjs';

const lookbackGameDays = 2;
// The News only speaks of the game's own event Parades.
const gameParades = { showType: 'parade', createdByUserId: null, createdByClubId: null };
// A close before 4 am belongs to the night before; one from 11 pm on, to its own night.
const smallHoursEnd = 4;
const lateNightStart = 23;
const paradesLink = '/competitions?tab=parades';

// Game dates are read on the Eastern clock (gameDateKey), then named on UTC so the
// calendar date never shifts.
const dayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'long',
  month: 'long',
  day: 'numeric',
});

/** "Wednesday, January 7": the game day of an instant. */
const dayWords = instant => dayFormatter.format(new Date(`${gameDateKey(instant)}T00:00:00Z`));

/** "Winter Court Parades": a theme name that begins with "The" is not given a second one. */
function setName(themeName, count) {
  return `${themeName.replace(/^the\s+/i, '')} ${count === 1 ? 'Parade' : 'Parades'}`;
}

/**
 * Where a set's last day of entry ends, as a player counts days: a close in the small hours
 * belongs to the night before, so a show closing at 00:04 on the 8th has January 7 as its last.
 * @param {Date} closesAt
 * @returns {{ hour: number, afterMidnight: boolean, lastEntryEnd: Date }} `lastEntryEnd` is the
 *   instant just after the last day of entry (Eastern)
 */
export function lastEntryOf(closesAt) {
  const { hour } = gameDateParts(closesAt);
  const afterMidnight = hour < smallHoursEnd;
  return { hour, afterMidnight, lastEntryEnd: afterMidnight ? startOfGameDay(closesAt) : closesAt };
}

/** The entries one set is due at `now`. */
function entriesForSet({ themeName, openedAt, shows }, now) {
  const today = gameDayIndex(now);
  const lookbackStart = startOfGameDayIndex(today - lookbackGameDays);
  // A cancelled show never takes its entries to a close, so a cancelled set says nothing.
  const held = shows.filter(show => show.status !== 'cancelled');
  if (held.length === 0) {
    return { open: [], close: [] };
  }
  const stillOpen = held.filter(show => show.status === 'open');
  const closesAt = new Date(
    Math.max(...(stillOpen.length > 0 ? stillOpen : held).map(show => show.closeDate.getTime())),
  );
  // The close the set opened with (eventParadeService.mjs), whatever has moved since.
  const key = new Date(openedAt.getTime() + msPerWeek).toISOString();
  const { hour, afterMidnight, lastEntryEnd } = lastEntryOf(closesAt);
  const atNight = afterMidnight || hour >= lateNightStart;
  const lastEntryDay = gameDayIndex(lastEntryEnd.getTime() - 1);
  const open = [];
  const close = [];

  const takingEntries = shows.filter(show => show.status === 'open' && show.closeDate > now);
  if (takingEntries.length > 0) {
    const name = setName(themeName, takingEntries.length);
    const verb = takingEntries.length === 1 ? 'is' : 'are';
    if (openedAt >= lookbackStart) {
      open.push({
        sourceKey: `seasonalCompetitionOpen:parades:${key}`,
        title: `The ${name} ${verb} open`,
        body: `Enter by ${dayWords(lastEntryEnd.getTime() - 1)}.`,
        linkPath: paradesLink,
        endsAt: lastEntryEnd,
      });
    }
    const callDay = atNight ? lastEntryDay : lastEntryDay - 1;
    if (today >= callDay) {
      let when = 'today';
      if (today === callDay) {
        when = atNight ? 'tonight' : 'tomorrow';
      }
      close.push({
        sourceKey: `seasonalCompetitionClose:parades:lastCall:${key}`,
        title: `Last call for the ${name}`,
        body: `Entries close ${when}.`,
        linkPath: paradesLink,
      });
    }
  }

  if (closesAt <= now && closesAt >= lookbackStart) {
    close.push({
      sourceKey: `seasonalCompetitionClose:parades:closed:${key}`,
      title: `Entries are closed for the ${setName(themeName, held.length)}`,
      body: 'Results follow once every placing is settled.',
      linkPath: paradesLink,
    });
  }
  return { open, close };
}

/**
 * The News entries the event Parades are due at `now`, by post type, ready for the News
 * module's postGameNewsEntries (one call per type).
 *
 * @param {Date} now
 * @returns {Promise<{ seasonalCompetitionOpen: object[], seasonalCompetitionClose: object[],
 *   seasonalCraft: object[] }>}
 */
export async function collectSeasonalShowNews(now) {
  // Every set with something left to say has a Parade that closes no earlier than this,
  // however far its close has moved.
  const lookbackStart = startOfGameDayIndex(gameDayIndex(now) - lookbackGameDays);
  const recentSets = await prisma.show.findMany({
    where: { ...gameParades, closeDate: { gte: lookbackStart } },
    select: { openDate: true },
    distinct: ['openDate'],
  });
  const themes = await prisma.seasonalTheme.findMany({
    where: { paradesOpenedAt: { in: recentSets.map(show => show.openDate), lte: now } },
    select: { name: true, paradesOpenedAt: true },
    orderBy: { paradesOpenedAt: 'asc' },
  });

  const news = { seasonalCompetitionOpen: [], seasonalCompetitionClose: [] };
  for (const theme of themes) {
    const shows = await prisma.show.findMany({
      where: { ...gameParades, openDate: theme.paradesOpenedAt },
      select: { status: true, closeDate: true },
    });
    if (shows.length === 0) {
      continue;
    }
    const { open, close } = entriesForSet(
      { themeName: theme.name, openedAt: theme.paradesOpenedAt, shows },
      now,
    );
    news.seasonalCompetitionOpen.push(...open);
    news.seasonalCompetitionClose.push(...close);
  }
  return { ...news, seasonalCraft: await collectSeasonalCraftNews(now) };
}
