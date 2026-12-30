/**
 * The News entries due for the crafts of published themes (Equoria-4m2ca.4). Owner rulings:
 * a craft is announced a week before, on the day, and when it closes (Q-DESK-587); days are
 * Eastern (2026-10-23).
 *
 *   coming up     only on the day a week before the first day: a craft added later gets none
 *   starting      on the first day; up to two days late, worded "Under way", never after the
 *                 last day. The two days count from the later of the first day and the day the
 *                 theme was published
 *   finished      the day after the last day, up to two days late, only when the theme was
 *                 published by the last day
 *
 * No entry links anywhere: no player page shows crafts yet.
 *
 * This only reads. The hourly job hands the entries to the News module, which posts each
 * sourceKey once, so asking again at any time posts nothing twice.
 */
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../../utils/gameTime.mjs';
import { craftDayIndex, craftNewsKeys } from './themeCraftPlan.mjs';

const lookbackGameDays = 2;
const noticeGameDays = 7;
const msPerDay = 86_400_000;

// Craft days are calendar days, named on UTC so the date never shifts.
const dayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'long',
  month: 'long',
  day: 'numeric',
});
/** "Tuesday, January 5". */
const dayWords = dayIndex => dayFormatter.format(new Date(dayIndex * msPerDay));
const dayKey = dayIndex => new Date(dayIndex * msPerDay).toISOString().slice(0, 10);

/** The entries one craft is due on the game day `today`. */
function entriesForCraft(craft, publishedDay, today) {
  const first = craftDayIndex(craft.startsOn);
  const last = craftDayIndex(craft.endsOn);
  const keys = craftNewsKeys(craft);
  const entry = (sourceKey, title, body, endsAt = null) => ({
    sourceKey,
    title,
    body,
    linkPath: null,
    endsAt,
  });
  const due = [];

  if (today === first - noticeGameDays) {
    due.push(entry(keys.soon, `Coming up: ${craft.name}`, `It starts ${dayWords(first)}.`));
  }

  const startDue = Math.max(first, publishedDay);
  if (today >= startDue && today <= startDue + lookbackGameDays && today <= last) {
    const runs = first === last ? 'Today only.' : `Runs until ${dayWords(last)}.`;
    due.push(
      entry(
        keys.start,
        `${today === first ? 'Starting today' : 'Under way'}: ${craft.name}`,
        `${craft.details}\n${runs}`,
        startOfGameDayIndex(last + 1),
      ),
    );
  }

  if (publishedDay <= last && today > last && today <= last + 1 + lookbackGameDays) {
    due.push(entry(keys.end, `${craft.name} has finished`, 'Thank you to everyone who joined in.'));
  }
  return due;
}

/**
 * The craft News entries due at `now`, ready for the News module's postGameNewsEntries with
 * the type `seasonalCraft`.
 *
 * @param {Date} now
 * @returns {Promise<object[]>}
 */
export async function collectSeasonalCraftNews(now) {
  const today = gameDayIndex(now);
  const crafts = await prisma.seasonalCraft.findMany({
    where: {
      theme: { status: 'published' },
      startsOn: { lte: dayKey(today + noticeGameDays) },
      endsOn: { gte: dayKey(today - 1 - lookbackGameDays) },
    },
    select: {
      id: true,
      name: true,
      details: true,
      startsOn: true,
      endsOn: true,
      theme: { select: { publishedAt: true } },
    },
    orderBy: [{ startsOn: 'asc' }, { id: 'asc' }],
  });
  return crafts.flatMap(craft =>
    entriesForCraft(craft, gameDayIndex(craft.theme.publishedAt), today),
  );
}
