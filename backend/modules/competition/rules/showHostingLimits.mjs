/**
 * Limits on hosting player-run shows (Equoria-whfj4, owner ruling 2026-10-23).
 *
 * A basic player may create up to ten shows a week. A Premium member may create
 * 15, 20 or 25 by level (Equoria-aaycn, owner ruling Q-DESK-980 A). Callers ask
 * `weeklyShowCreationLimit`, so none of them holds a number. The week is a game-time week: it begins Monday 00:00 US Eastern
 * (utils/gameTime.mjs), never UTC.
 */

import { startOfGameWeek } from '../../../utils/gameTime.mjs';
import { premiumLevels } from '../../economy/index.mjs';

/** What a basic player may create in one game-time week. */
export const basicWeeklyShowCreationLimit = 10;

/** Monday, as `startOfGameWeek` numbers days (0 = Sunday). */
const showWeekStartDay = 1;

/**
 * How many shows a player may create in one game-time week.
 *
 * An active status whose level is not known throws: with no number there would
 * be no limit at all.
 *
 * @param {{ active?: boolean, level?: number }|null|undefined} status - the
 *   host's Premium status, from readPremiumStatus
 * @returns {number}
 */
export function weeklyShowCreationLimit(status) {
  if (status?.active !== true) {
    return basicWeeklyShowCreationLimit;
  }
  return premiumLevels[status.level].weeklyShows;
}

/**
 * The instant the game-time week containing `now` began.
 *
 * @param {Date} [now]
 * @returns {Date}
 */
export function startOfShowWeek(now = new Date()) {
  return startOfGameWeek(now, showWeekStartDay);
}
