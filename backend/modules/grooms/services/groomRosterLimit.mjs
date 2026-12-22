/**
 * The groom hire limit, shared by both hire paths (owner ruling Q-DESK-973, Equoria-14r6q).
 */

import { getStaffRosterCapForPlayerLevel } from '../../../constants/staffRosterCap.mjs';

/**
 * The player's working grooms and how many their level allows. Retired grooms keep
 * their userId and do not count (Equoria-bvddn.12).
 *
 * Inside a hire transaction, call this only after the money debit: that locks the User
 * row, so two hires by one player run one after the other and the level and the count
 * read here include whatever the first one committed.
 *
 * @param {object} client - prisma, or the hire's transaction client
 * @param {string} userId
 * @returns {Promise<{currentCount: number, maxAllowed: number}>}
 */
export async function readGroomRosterStanding(client, userId) {
  const user = await client.user.findUnique({ where: { id: userId }, select: { level: true } });
  const currentCount = await client.groom.count({ where: { userId, retired: false } });
  return { currentCount, maxAllowed: getStaffRosterCapForPlayerLevel(user?.level) };
}

/** The player-facing refusal; true at the limit and above it. */
export function groomRosterFullMessage(maxAllowed) {
  return `You have reached the maximum limit of ${maxAllowed} grooms for your level. You can hire again once you have fewer than ${maxAllowed}.`;
}
