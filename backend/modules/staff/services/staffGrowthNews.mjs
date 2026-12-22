/**
 * Staff growth news (Equoria-dkqdz, bible gaps vol 12 row 3).
 *
 * When a rider or groom earns a star the owner gets one game notification (it shows in
 * Messages and in "while you were gone") naming the staff member, the new level and the
 * new weekly price, which starts at the next payday. When a hidden like or dislike
 * comes to light, one more per item names exactly what was revealed. Nothing is ever
 * written for an item that is still hidden, and no odds or counts appear.
 *
 * The price comes from the one level table (hiredStaffFee), never a second rule, and
 * nothing is charged here: a level-up charges nothing (q235). Rows are written inside the
 * caller's transaction (createNotificationTx), the same transaction that changes the
 * staff member; the caller sends the real-time nudge after the commit (finalizeStaffNews).
 */

import {
  hiredStaffFee,
  staffLevelLabel,
  staffLevelStars,
} from '../../../constants/staffLevels.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';

export const staffStarGainedType = 'staffStarGained';
export const staffItemRevealedType = 'staffItemRevealed';

/**
 * The one line a player reads for either notification type (the "while you were
 * gone" item and the messages row say the same words).
 * @param {string} type
 * @param {Object} payload
 * @returns {string}
 */
export function staffNewsLine(type, payload) {
  const p = payload ?? {};
  const name =
    typeof p.staffName === 'string' && p.staffName.trim() !== ''
      ? p.staffName.trim()
      : 'Your staff member';
  if (type === staffStarGainedType) {
    const level = typeof p.levelLabel === 'string' ? p.levelLabel : 'a new level';
    const stars = Number.isInteger(p.stars)
      ? ` (${p.stars} ${p.stars === 1 ? 'star' : 'stars'})`
      : '';
    const price = Number.isInteger(p.weeklyPrice)
      ? `The weekly price rises to ${p.weeklyPrice.toLocaleString('en-US')} EQ from the next payday.`
      : 'The weekly price rises from the next payday.';
    return `${name} earned a star and is now ${level}${stars}. ${price}`;
  }
  const label = typeof p.itemLabel === 'string' ? p.itemLabel : 'something new';
  const what =
    p.itemNote === 'Favorite'
      ? 'favorite breed'
      : typeof p.itemNote === 'string'
        ? p.itemNote.toLowerCase()
        : 'item';
  return `${name}'s ${what} has come to light: ${label}`;
}

/**
 * Write the news rows for one staff member's growth, in the caller's transaction.
 *
 * @param {object} tx - Prisma transaction client
 * @param {{ staffType: 'rider'|'groom', staffId: number, userId: string|null, staffName: string,
 *   starLevel: string, levelsGained: string[],
 *   revealed: Array<{ label: string, note: string }> }} growth - `revealed` holds only items
 *   this pass turned from hidden to revealed
 * @returns {Promise<Array<{userId: string, type: string, payload: object}>>} rows to finalize after commit
 */
export async function recordStaffGrowthNewsTx(tx, growth) {
  // A staff member in the hire pool has no owner to tell.
  if (!growth.userId) {
    return [];
  }
  const base = {
    staffType: growth.staffType,
    staffId: growth.staffId,
    staffName: growth.staffName,
  };
  const news = [];
  if (growth.levelsGained.length > 0) {
    // One message per pass: the level reached and the price that will be charged for it.
    news.push({
      userId: growth.userId,
      type: staffStarGainedType,
      payload: {
        ...base,
        levelLabel: staffLevelLabel(growth.starLevel),
        stars: staffLevelStars(growth.starLevel),
        weeklyPrice: hiredStaffFee({ starLevel: growth.starLevel }),
      },
    });
  }
  for (const item of growth.revealed) {
    news.push({
      userId: growth.userId,
      type: staffItemRevealedType,
      payload: { ...base, itemLabel: item.label, itemNote: item.note },
    });
  }
  for (const row of news) {
    await createNotificationTx(tx, row.userId, row.type, row.payload);
  }
  return news;
}

/** After the commit: real-time nudge and retention prune for each news row. */
export function finalizeStaffNews(news) {
  for (const row of Array.isArray(news) ? news : []) {
    finalizeNotificationAfterCommit(row.userId, row.type, row.payload);
  }
}
