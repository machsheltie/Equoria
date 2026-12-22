// DO NOT MODIFY: Configuration locked for consistency
/**
 * Groom System Configuration
 * Bond and care-streak constants. The groom hire limit grows with the player's level
 * and lives in backend/constants/staffRosterCap.mjs (Equoria-14r6q).
 *
 * WHAT THIS FILE EXPORTS:
 * - bondScoreMax, dailyBondGain: bond score ceiling (100) and the +5 a
 *   daily "groom horse" adds (owner ruling 2026-10-26, q87); bond starts at 0
 * - careStreakGraceDays: days a care streak survives without grooming (2)
 * - groomConfig (also the default export): the bond and streak values above
 *   as one object
 *
 * WHAT IT DOES NOT HOLD: task categories, the one-task-per-day rule and the
 * age-eligibility lists were deleted (Equoria-u5q75, Equoria-czpa5). A foal's
 * activities come from the weekly foal care schedule in
 * backend/modules/grooms/services/foalCareSchedule.mjs.
 */

// groomConfig below carries the same values.
export const bondScoreMax = 100;
// Owner ruling 2026-10-26 (q87): each daily groom adds +5, about 100 by day 21.
export const dailyBondGain = 5;
// Days a care streak (Horse.daysGroomedInARow) survives without grooming.
export const careStreakGraceDays = 2;

export const groomConfig = {
  // Bonding mechanics
  bondScoreStart: 0,
  bondScoreMax,
  dailyBondGain,

  // Streak tracking
  // Days a care streak (Horse.daysGroomedInARow) survives without grooming
  // before it resets (Equoria-0gl9o: formerly also BURNOUT_RESET_GRACE_DAYS).
  foalStreakGraceDays: careStreakGraceDays,
};

export default groomConfig;
