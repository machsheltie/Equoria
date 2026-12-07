// DO NOT MODIFY: Configuration locked for consistency
/**
 * Groom System Configuration
 * Bond and care-streak constants, plus the per-user groom roster cap.
 *
 * WHAT THIS FILE EXPORTS:
 * - maxGroomsPerUser: roster cap enforced on the marketplace hire path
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

/**
 * Maximum grooms a single user may hold on their roster. SINGLE source of truth
 * (Equoria-hduc5): enforced on the groom-creating hire path — marketplace hire
 * (groomMarketplaceController.hireFromMarketplace) — via a pre-tx fast-path
 * count PLUS an authoritative post-lock in-tx re-count (Equoria-n4m5j / hduc5).
 * The direct hire it once shared with was retired by Equoria-bvddn.7.
 */
export const maxGroomsPerUser = 10;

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
