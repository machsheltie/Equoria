/**
 * The Focused trait's training effect (Equoria-issgt, owner-approved trait 15/20).
 *
 * Ordinary completed training stays a flat +5 to the trained discipline's score
 * and never touches a horse stat (owner rulings 2026-10-19, 2026-10-21,
 * 2026-10-23). Focused is the one narrow exception: when the horse carries an
 * ACTIVE Focused, a completed session also adds +2 to exactly one stat chosen
 * uniformly at random from the trained discipline's three scoring stats.
 *
 * Active means Focused is in the revealed `positive` list. A trait still
 * hidden, or revealed but dormant, sits in its own list and is inert (owner
 * ruling 2026-10-19, Equoria-nrto5). The three stats come from the competition
 * module's discipline table, the one source; there is no second map here, and
 * the stat is never capped (owner ruling 2026-10-07).
 *
 * Pure: the caller passes the random source (returns [0, 1)).
 */
import { asFlagArray, asFlagObject } from '../../../utils/jsonbArrayGuard.mjs';
import { getDisciplineStats, isKnownDiscipline } from '../../competition/index.mjs';

/** The stored trait id of Focused. */
export const focusedTraitKey = 'focused';
/** What an active Focused adds to the one chosen stat per completed session. */
export const focusedStatGainAmount = 2;

/**
 * @param {unknown} epigeneticModifiers - a horse's stored trait lists
 * @returns {boolean} Whether Focused is revealed and active.
 */
export function hasActiveFocused(epigeneticModifiers) {
  return asFlagArray(asFlagObject(epigeneticModifiers).positive).includes(focusedTraitKey);
}

/**
 * @param {unknown} epigeneticModifiers
 * @param {string} discipline - the canonical discipline name trained
 * @param {() => number} [rng] - random source in [0, 1)
 * @returns {{stat:string, amount:number}|null} The stat to raise, or null when
 *   Focused is not active or the discipline is not one of the 24.
 */
export function focusedStatGain(epigeneticModifiers, discipline, rng = Math.random) {
  if (!hasActiveFocused(epigeneticModifiers) || !isKnownDiscipline(discipline)) {
    return null;
  }
  const stats = getDisciplineStats(discipline);
  const index = Math.min(stats.length - 1, Math.floor(rng() * stats.length));
  return { stat: stats[index], amount: focusedStatGainAmount };
}
