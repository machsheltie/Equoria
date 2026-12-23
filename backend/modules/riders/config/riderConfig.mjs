/**
 * Rider module configuration (Equoria-oey96.8).
 *
 * SINGLE source of truth for the rider roster cap. Enforced on the hire path
 * (riderMarketplaceController.hireRiderFromMarketplace) via a pre-tx fast-path
 * count PLUS an authoritative post-lock in-tx re-count of NON-retired riders,
 * mirroring the landed groom pattern (Equoria-n4m5j / hduc5).
 *
 * The cap SCALES BY STABLE LEVEL (owner decision 2026-07-07). Stable level
 * derives from User.level via the single exported getStableLevel() in the users module
 * — never inline `ceil(level/4)` at call sites (that is how display and
 * enforcement drift).
 *
 * This map is the CANONICAL source; the frontend display map
 * `riderCareerConstants.slotCapByStableLevel` (frontend/src/types/
 * riderCareer.ts) mirrors these values for UI purposes only.
 */

/**
 * The most horses one rider may ride at a time (owner ruling 2026-10-28, q254,
 * Equoria-r2wix). Old contract: one horse per rider.
 */
export const maxHorsesPerRider = 20;

/** The four rider personalities (stored words). */
export const riderPersonalities = Object.freeze([
  'daring',
  'methodical',
  'intuitive',
  'competitive',
]);

/**
 * New riders waiting in the shared pool, per personality: 5 of each, 20 in all
 * (owner ruling Q-DESK-979 A, 2026-12-21, Equoria-cs5sh.4).
 */
export const newRidersPerPersonality = 5;

/**
 * On this weekday of the game (Eastern) week, 1 = Monday, new riders nobody has hired who
 * have waited this many game days or more move on and others arrive (owner ruling
 * Q-DESK-979 A, Equoria-cs5sh.11).
 */
export const newRiderChangeWeekday = 1;
export const newRiderWaitDays = 7;

/**
 * Maximum NON-retired riders a user may hold, keyed by stable level (1–5).
 * Adopts the (previously orphaned) frontend slotCapByStableLevel map.
 */
export const riderRosterCapByStableLevel = Object.freeze({
  1: 2,
  2: 3,
  3: 4,
  4: 5,
  5: 6,
});

/**
 * Resolve the rider roster cap for a given stable level (1–5).
 * Defensive fallback to the SL1 cap for any out-of-range input — the caller
 * always passes a clamped getStableLevel() result, so the fallback is a
 * belt-and-braces guard, not an expected path.
 *
 * @param {number} stableLevel - Clamped stable level (1–5).
 * @returns {number} Max non-retired riders allowed.
 */
export function getRiderRosterCap(stableLevel) {
  return riderRosterCapByStableLevel[stableLevel] ?? riderRosterCapByStableLevel[1];
}
