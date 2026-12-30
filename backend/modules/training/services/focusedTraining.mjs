/**
 * The Focused trait's training effect (Equoria-issgt, owner-approved trait 15/20).
 *
 * Ordinary completed training stays a flat +5 to the trained discipline's score
 * and never touches a horse stat (owner rulings 2026-10-19, 2026-10-21,
 * 2026-10-23). Focused is the one narrow exception: when the horse carries an
 * ACTIVE Focused, a completed session also adds +2 to exactly one stat chosen
 * uniformly at random from the trained discipline's three scoring stats.
 *
 * Active means revealed in the `positive` list and never also hidden or dormant, as
 * the one active-trait gate (traits isTraitActive, Equoria-suky9) decides. A hidden
 * or dormant trait is inert (owner ruling 2026-10-19, Equoria-nrto5). The three stats come from the competition
 * module's discipline table, the one source; there is no second map here, and
 * the stat is never capped (owner ruling 2026-10-07).
 *
 * Pure: the caller passes the random source (returns [0, 1)).
 */
import { isTraitActive } from '../../traits/index.mjs';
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
  return isTraitActive(epigeneticModifiers, focusedTraitKey);
}

/**
 * Every stat raise a session in this discipline may give: the session picks one of these,
 * and the training sheet shows the lowest and highest they can reach (Equoria-dcpyc.10).
 *
 * @param {unknown} epigeneticModifiers
 * @param {string} discipline - the canonical discipline name
 * @returns {Array<{stat:string, amount:number}>} Empty when Focused is not active or the
 *   discipline is not one of the 24.
 */
export function focusedStatGainOutcomes(epigeneticModifiers, discipline) {
  if (!hasActiveFocused(epigeneticModifiers) || !isKnownDiscipline(discipline)) {
    return [];
  }
  return getDisciplineStats(discipline).map(stat => ({ stat, amount: focusedStatGainAmount }));
}

/**
 * @param {unknown} epigeneticModifiers
 * @param {string} discipline - the canonical discipline name trained
 * @param {() => number} [rng] - random source in [0, 1)
 * @returns {{stat:string, amount:number}|null} The stat to raise, or null when
 *   Focused is not active or the discipline is not one of the 24.
 */
export function focusedStatGain(epigeneticModifiers, discipline, rng = Math.random) {
  const outcomes = focusedStatGainOutcomes(epigeneticModifiers, discipline);
  if (outcomes.length === 0) {
    return null;
  }
  return outcomes[Math.min(outcomes.length - 1, Math.floor(rng() * outcomes.length))];
}
