/**
 * The groom pay week (owner ruling 2026-10-29, q268, Equoria-hc96y): Sunday 00:00 Eastern to
 * the next, on the game clock. One definition, shared by Pay Groom, the owner's payday, the
 * week-end settlement, letting go and hiring back.
 *
 * A week is Eastern calendar days, never 168 hours: the weeks that hold a clock change are 167
 * and 169 hours long.
 */

import {
  gameDateKey,
  gameDayIndex,
  startOfGameDayIndex,
  startOfGameWeek,
} from '../../../utils/gameTime.mjs';

/** The day a pay week starts (0 = Sunday). */
export const groomPayDay = 0;

/** Eastern midnight of the Sunday that starts the pay week containing `now`. */
export function getPayWeekStart(now = new Date()) {
  return startOfGameWeek(now, groomPayDay);
}

/** Start of the NEXT pay week (the exclusive end of this one). */
export function getPayWeekEnd(payWeekStart) {
  return startOfGameDayIndex(gameDayIndex(payWeekStart) + 7);
}

/** Start of the pay week BEFORE the one starting `payWeekStart`. */
export function getPreviousPayWeekStart(payWeekStart) {
  return startOfGameDayIndex(gameDayIndex(payWeekStart) - 7);
}

/** The pay week's 'YYYY-MM-DD' key. */
export function payWeekKey(payWeekStart) {
  return gameDateKey(payWeekStart);
}

/** Is `instant` inside the pay week starting `payWeekStart`? */
export function isInPayWeek(instant, payWeekStart) {
  return instant >= payWeekStart && instant < getPayWeekEnd(payWeekStart);
}

/**
 * What each groom is owed, from its owed pay rows. A week is owed once however often its payday
 * failed: the first row of a pay week sets its amount, and every row is kept in `rowIds` so that
 * paying the week settles them all.
 *
 * @param {Array<{id: number, groomId: number, amount: number, paymentDate: Date}>} rows -
 *   ordered by id
 * @returns {Map<number, {total: number, oldest: Date, rowIds: number[]}>} by groom id; `oldest`
 *   is the start of the oldest owed week. A groom owed nothing has no entry.
 */
export function owedWeeksByGroom(rows) {
  const byGroom = new Map();
  for (const row of rows) {
    const week = getPayWeekStart(row.paymentDate);
    let owed = byGroom.get(row.groomId);
    if (!owed) {
      owed = { total: 0, oldest: week, rowIds: [], weeks: new Set() };
      byGroom.set(row.groomId, owed);
    }
    owed.rowIds.push(row.id);
    if (owed.weeks.has(week.getTime())) {
      continue;
    }
    owed.weeks.add(week.getTime());
    owed.total += row.amount;
    if (week < owed.oldest) {
      owed.oldest = week;
    }
  }
  return new Map(
    [...byGroom].map(([groomId, { total, oldest, rowIds }]) => [
      groomId,
      { total, oldest, rowIds },
    ]),
  );
}
