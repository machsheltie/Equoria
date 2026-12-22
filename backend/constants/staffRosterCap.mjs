/**
 * How many trainers or grooms a player may hold, by their own level (User.level).
 *
 * ONE rule for both kinds of staff:
 *   - trainers: owner rulings 2026-10-28 (q222 and q245, Equoria-asmsy), "2 for level 1,
 *     then +1 per level, up to 10";
 *   - grooms: owner ruling Q-DESK-973 (A, Equoria-14r6q), the same rule.
 * A player already above their limit keeps everyone and cannot hire until below it.
 * Riders are different: their limit follows the stable level (riderConfig.mjs).
 *
 * Pure data and arithmetic: no database, no module imports.
 */

/** The most trainers, or grooms, any player may hold. */
export const staffRosterCapMax = 10;

/**
 * 2 at level 1, one more per level, never more than 10. Any out-of-range or
 * non-numeric input counts as level 1.
 *
 * @param {number} playerLevel
 * @returns {number}
 */
export function getStaffRosterCapForPlayerLevel(playerLevel) {
  const level = Number.isInteger(playerLevel) && playerLevel >= 1 ? playerLevel : 1;
  return Math.min(staffRosterCapMax, level + 1);
}
