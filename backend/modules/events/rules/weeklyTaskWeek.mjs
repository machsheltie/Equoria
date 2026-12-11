/**
 * The weekly task week (Equoria-m1wpx).
 *
 * Owner rulings 2026-12-11: the week starts Monday 00:00 Eastern, the same week as
 * show hosting and staff pay (Q-DESK-570); a week that spans two months keeps the
 * theme month it started under (Q-DESK-574). Everything rides on the game clock
 * (gameTime.mjs), so daylight-saving weeks are 167 or 169 hours long and the week
 * still begins at midnight Eastern.
 *
 * A week is named by its `weekKey`: the Eastern 'YYYY-MM-DD' date of its Monday.
 * Pure functions, no database.
 */
import {
  gameDateKey,
  gameMonthKey,
  startOfGameDayIndex,
  startOfGameWeek,
} from '../../../utils/gameTime.mjs';

/** Monday. The same value show hosting uses; the Bank's Sunday reset is a different week. */
export const weeklyTaskWeekStartDay = 1;

const weekDays = 7;
const msPerDay = 86_400_000;
const weekKeyPattern = /^(\d{4})-(\d{2})-(\d{2})$/;
const monthKeyPattern = /^(\d{4})-(0[1-9]|1[0-2])$/;

/**
 * The week key of the week an instant falls in.
 * @param {Date|string|number} at
 * @returns {string}
 */
export function weeklyTaskWeekKey(at) {
  return gameDateKey(startOfGameWeek(at, weeklyTaskWeekStartDay));
}

function mondayIndexOf(weekKey) {
  const match = typeof weekKey === 'string' ? weekKeyPattern.exec(weekKey) : null;
  if (!match) {
    throw new RangeError(
      `Not a week key (expected an Eastern YYYY-MM-DD date): ${String(weekKey)}`,
    );
  }
  const [, year, month, day] = match;
  const asUtc = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const roundTrips =
    asUtc.getUTCFullYear() === Number(year) &&
    asUtc.getUTCMonth() === Number(month) - 1 &&
    asUtc.getUTCDate() === Number(day);
  if (!roundTrips) {
    throw new RangeError(`Not a real calendar date: ${weekKey}`);
  }
  if (asUtc.getUTCDay() !== weeklyTaskWeekStartDay) {
    throw new RangeError(`A week key is the date of a Monday: ${weekKey}`);
  }
  return asUtc.getTime() / msPerDay;
}

/**
 * Whether a string is a week key (a real Monday date).
 * @param {unknown} weekKey
 * @returns {boolean}
 */
export function isWeeklyTaskWeekKey(weekKey) {
  try {
    mondayIndexOf(weekKey);
    return true;
  } catch {
    return false;
  }
}

/**
 * The span of a week and the theme month it belongs to.
 * `startsAt` is 00:00 Eastern on the Monday; `endsAt` is 00:00 Eastern on the
 * next Monday (exclusive). `themeMonthKey` is the Eastern month of the Monday, so
 * a week that runs into the next month keeps the theme it started under.
 * @param {string} weekKey
 * @returns {{weekKey: string, startsAt: Date, endsAt: Date, themeMonthKey: string}}
 */
export function weeklyTaskWeekBounds(weekKey) {
  const mondayIndex = mondayIndexOf(weekKey);
  const startsAt = startOfGameDayIndex(mondayIndex);
  return {
    weekKey,
    startsAt,
    endsAt: startOfGameDayIndex(mondayIndex + weekDays),
    themeMonthKey: gameMonthKey(startsAt),
  };
}

/**
 * The week an instant falls in, with its bounds and theme month.
 * @param {Date|string|number} [at=new Date()]
 */
export function currentWeeklyTaskWeek(at = new Date()) {
  return weeklyTaskWeekBounds(weeklyTaskWeekKey(at));
}

/**
 * The theme month a week belongs to ('YYYY-MM').
 * @param {string} weekKey
 * @returns {string}
 */
export function weeklyTaskThemeMonthKey(weekKey) {
  return weeklyTaskWeekBounds(weekKey).themeMonthKey;
}

/**
 * Every week that starts inside a theme month, in order: the weeks that month's
 * theme owns. The last of them may run on into the next month.
 * @param {string} monthKey - 'YYYY-MM'
 * @returns {string[]} week keys
 */
export function weeklyTaskWeekKeysForMonth(monthKey) {
  const match = typeof monthKey === 'string' ? monthKeyPattern.exec(monthKey) : null;
  if (!match) {
    throw new RangeError(`Not a month key (expected YYYY-MM): ${String(monthKey)}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const firstIndex = Date.UTC(year, month - 1, 1) / msPerDay;
  const nextFirstIndex = Date.UTC(year, month, 1) / msPerDay;
  const keys = [];
  for (let index = firstIndex; index < nextFirstIndex; index += 1) {
    if (new Date(index * msPerDay).getUTCDay() === weeklyTaskWeekStartDay) {
      keys.push(gameDateKey(startOfGameDayIndex(index)));
    }
  }
  return keys;
}

/**
 * Whole weeks since a fixed Monday: a stable counter the suggestion rotates on.
 * @param {string} weekKey
 * @returns {number}
 */
export function weeklyTaskWeekOrdinal(weekKey) {
  // 1970-01-05 (day index 4) is the first Monday of the epoch.
  return (mondayIndexOf(weekKey) - 4) / weekDays;
}
