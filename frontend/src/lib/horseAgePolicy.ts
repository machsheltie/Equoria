/**
 * Horse age policy, frontend mirror (Equoria-iehtc).
 *
 * The backend owns the rule (backend/constants/horseAgePolicy.mjs: active window
 * 3-20 game-years, retirement label at 21). The frontend needs the retirement
 * label in several surfaces (Hall of Fame, the stable's legacy tab, the stable
 * category filter). Keeping one constant here means a retirement-age change
 * cannot half-apply. Keep it equal to the backend's
 * constants/horseAgePolicy.mjs value.
 */

/** The age, in game-years, at which a horse retires. Not a gate by itself: the backend enforces eligibility. */
export const retirementAgeYears = 21;

/** The first game-year a horse may train, compete or breed (the backend's minActiveAgeYears). */
export const minActiveAgeYears = 3;

/** Horses breed only at ages 3-20, both sexes (owner ruling 2026-10-23). */
export const minBreedingAge = minActiveAgeYears;
export const maxBreedingAge = retirementAgeYears - 1;

/**
 * A foal under the active age cannot train, or take a trainer or a rider, yet
 * (Q-DESK-864 A, Equoria-bopjj). An unknown age says nothing, so keeps the offer.
 */
export const isTooYoungToTrain = (age: number | null | undefined): boolean =>
  typeof age === 'number' && age < minActiveAgeYears;

/**
 * A horse that will never train again (Equoria-iuh05): offer it neither a
 * trainer nor a training day. An unknown age says nothing, so keeps the offer.
 */
export const isTooOldToTrain = (age: number | null | undefined): boolean =>
  typeof age === 'number' && age >= retirementAgeYears;
