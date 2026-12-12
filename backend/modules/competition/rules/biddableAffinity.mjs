/**
 * biddableAffinity.mjs (Equoria-hvvt5)
 *
 * Biddable (Uncommon, positive; owner ruling 2026-12-07, Q-DESK-444): an active Biddable
 * horse scores +3% in a ridden show whose discipline the owner's temperament matrix marks
 * Willing as Positive (+1), and 0% everywhere else (Willing Neutral or Negative). It does
 * nothing in training (no gain, no cooldown, no percentage) and never changes a stat.
 * Conformation and parade never use a horse's normal traits (ruling 2026-12-07,
 * Q-DESK-450), so a show whose showType is not 'ridden' always gets 0, whatever
 * discipline name it carries.
 *
 * Eligibility is read from disciplineRules.temperamentMatrix on every call; there is no
 * Biddable discipline list, so a change to the matrix moves Biddable with it.
 */

import { isTraitActive } from '../../traits/index.mjs';
import { parseTraitRuleOptions, TEMPERAMENTS, temperamentMatrix } from './disciplineRules.mjs';

/** The stored trait id of Biddable. */
export const biddableTraitKey = 'biddable';

/** The matrix column Biddable follows. */
export const biddableTemperamentColumn = 'Willing';

/** What an active Biddable adds, in percent, where Willing is Positive. */
export const biddableBonusPercent = 3;

if (!TEMPERAMENTS.includes(biddableTemperamentColumn)) {
  throw new Error(
    `[biddableAffinity] "${biddableTemperamentColumn}" is not one of the temperaments`,
  );
}

/**
 * Is Biddable active? Only when revealed in its own polarity's list and never also hidden or
 * dormant, as the one active-trait gate (traits isTraitActive, Equoria-suky9) decides.
 * @param {unknown} epigeneticModifiers - the horse's stored column
 * @returns {boolean}
 */
export function hasActiveBiddable(epigeneticModifiers) {
  return isTraitActive(epigeneticModifiers, biddableTraitKey);
}

/**
 * Does the matrix mark Willing as Positive for this discipline? The one test both the scorer
 * and the public discipline list use (Equoria-suky9, Q-DESK-599).
 * @param {string} discipline
 * @param {Readonly<Record<string, Readonly<Record<string, number>>>>} [matrix]
 * @returns {boolean}
 */
export function biddableFavorsDiscipline(discipline, matrix = temperamentMatrix) {
  return (
    typeof discipline === 'string' &&
    Object.hasOwn(matrix, discipline) &&
    matrix[discipline][biddableTemperamentColumn] === 1
  );
}

const biddableOptionKeys = Object.freeze(['discipline', 'active', 'showType', 'matrix']);

/**
 * The Biddable percent term for one entry: +3 for an active Biddable in a ridden show
 * when the discipline's matrix row marks Willing as +1, otherwise 0.
 * @param {Object} options
 * @param {string} options.discipline - the show's discipline name
 * @param {boolean} options.active - whether Biddable is active on the horse
 * @param {string|null} [options.showType] - the show's type; a stored show is always
 *   'ridden', 'conformation' or 'parade', and only 'ridden' can carry the term
 * @param {Readonly<Record<string, Readonly<Record<string, number>>>>} [options.matrix] -
 *   the temperament matrix; always the live one in play, a parameter so the rule can be
 *   shown to follow a changed matrix
 * @returns {number}
 */
export function biddablePercent(options, ...extra) {
  const { discipline, active, ridden } = parseTraitRuleOptions(
    'biddablePercent',
    options,
    extra.length,
    biddableOptionKeys,
  );
  const matrix = options.matrix === undefined ? temperamentMatrix : options.matrix;
  if (matrix === null || typeof matrix !== 'object' || Array.isArray(matrix)) {
    throw new TypeError('[biddablePercent] options.matrix must be a plain object');
  }
  if (!active || !ridden) {
    return 0;
  }
  return biddableFavorsDiscipline(discipline, matrix) ? biddableBonusPercent : 0;
}
