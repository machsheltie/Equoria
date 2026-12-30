/**
 * "Once a week" for the farrier (owner ruling 2026-10-23, Equoria-zmqzf): a horse can be
 * shod again when seven Eastern calendar days have passed since its last shoeing. The
 * farrier and the training sheet (app/queries/trainingGroundsQuery.mjs) both read it here.
 */
import { gameDayIndex, startOfGameDayIndex } from '../../../../utils/gameTime.mjs';

/** Game days that must pass between two shoeings of the same horse. */
export const shoeingIntervalDays = 7;

/** The first instant of the running week: a shoeing from here on still counts. */
const weekStart = now => startOfGameDayIndex(gameDayIndex(now) - (shoeingIntervalDays - 1));

/**
 * Prisma `where` fragment: the horse has never been shod, or its last shoeing
 * was at least shoeingIntervalDays Eastern calendar days ago.
 * @param {Date} now
 */
export function shoeableWhere(now) {
  return { OR: [{ lastShod: null }, { lastShod: { lt: weekStart(now) } }] };
}

/**
 * Shod within the week: the horse's last shoeing is inside the weekly window.
 * @param {Date|null} lastShod
 * @param {Date} now
 * @returns {boolean}
 */
export function isShodThisWeek(lastShod, now) {
  return Boolean(lastShod) && lastShod >= weekStart(now);
}
