/**
 * The age classes of a Conformation Show (Equoria-ywt9y.1).
 *
 * Owner rulings (Stacey):
 *   Q-DESK-880 (2026-12-18)  "classes by age group only (foals and yearlings, youngstock,
 *                            adults, veterans); no breed or sex split"
 *   Q-DESK-991 (2026-12-22)  "Veterans are 15 to 20 years old; Adults are 3 to 14"
 *
 * The server decides the class from the horse's age on the show's scheduled night (the
 * first 3:00 am Eastern run at or after its closing). That night never moves, so the class
 * is known when the horse enters and a late settlement cannot change it. A horse is 20 at
 * most when it enters; one that turns 21 before the show night stays a Veteran.
 */

import { startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { getHorseAgeYears, liveHorseAgeYears } from '../../../utils/horseAge.mjs';
import { scheduledRunDayIndex } from './conformationShowRules.mjs';

/** Youngest first. `key` is what a result stores; players only ever see `name`. */
export const conformationClasses = Object.freeze([
  Object.freeze({ key: 'foalsAndYearlings', name: 'Foals and Yearlings', fromAgeYears: 0 }),
  Object.freeze({ key: 'youngstock', name: 'Youngstock', fromAgeYears: 2 }),
  Object.freeze({ key: 'adults', name: 'Adults', fromAgeYears: 3 }),
  Object.freeze({ key: 'veterans', name: 'Veterans', fromAgeYears: 15 }),
]);

/**
 * @param {number} ageYears - whole game-years
 * @returns {{ key: string, name: string, fromAgeYears: number }}
 */
export function conformationClassOfAge(ageYears) {
  return conformationClasses.findLast(c => ageYears >= c.fromAgeYears) ?? conformationClasses[0];
}

/**
 * A horse's age on the show night. The birth date gives it, when it agrees with the stored
 * age today (the same, or one more: a birthday the nightly job has not stored yet). A horse
 * whose two disagree keeps its stored age, as everywhere in the game (liveHorseAgeYears).
 */
function ageOnShowNight(horse, closeDate, now) {
  const liveAge = liveHorseAgeYears(horse, now);
  if (!closeDate || !horse.dateOfBirth || getHorseAgeYears(horse.dateOfBirth, now) !== liveAge) {
    return liveAge;
  }
  return getHorseAgeYears(horse.dateOfBirth, startOfGameDayIndex(scheduledRunDayIndex(closeDate)));
}

/**
 * The class a horse shows in.
 *
 * @param {{ age?: number|null, dateOfBirth?: Date|string|null }} horse
 * @param {Date|string|null} closeDate - the show's closing; null when no show is named,
 *   which gives the class of the horse's age today
 * @param {Date} [now]
 * @returns {{ key: string, name: string, fromAgeYears: number }}
 */
export function conformationClassOnShowNight(horse, closeDate, now = new Date()) {
  return conformationClassOfAge(ageOnShowNight(horse, closeDate, now));
}

/**
 * The age a horse turns by the show night, when that birthday puts it in another class than
 * its age today does; null when it stays in its class (Equoria-ywt9y.2).
 *
 * @param {{ age?: number|null, dateOfBirth?: Date|string|null }} horse
 * @param {Date|string|null} closeDate - the show's closing
 * @param {Date} [now]
 * @returns {number|null}
 */
export function conformationClassMoveAge(horse, closeDate, now = new Date()) {
  const showNightAge = ageOnShowNight(horse, closeDate, now);
  const today = conformationClassOfAge(liveHorseAgeYears(horse, now));
  return conformationClassOfAge(showNightAge) === today ? null : showNightAge;
}
