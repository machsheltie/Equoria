/**
 * braveAffinity.mjs (Equoria-s5zpx)
 *
 * Brave (Common, positive; owner ruling 2026-12-07, Q-DESK-513 A): an active Brave horse
 * scores +3% in a ridden show whose discipline the owner's temperament matrix marks Bold as
 * Positive (+1), and 0% everywhere else (Bold Neutral or Negative). Conformation and parade
 * never use a horse's normal traits (ruling 2026-12-07, Q-DESK-450), so a show whose
 * showType is not 'ridden' always gets 0, whatever discipline name it carries. Brave's other
 * effects are a +1 daily familiarity with Energetic grooms and Daring riders
 * (horses/services/staffFamiliarityRules.mjs) and a double count of desensitizing care
 * toward its own reveal before age 3 (traits/config/traitRevealSettings.mjs).
 *
 * Eligibility is read from disciplineRules.temperamentMatrix on every call; there is no
 * Brave discipline list, so a change to the matrix moves Brave with it. The numeric
 * boldness stat is a different thing and is untouched.
 */

import { hiddenTraitSet, publicTraitModifiers } from '../../traits/index.mjs';
import { parseTraitRuleOptions, TEMPERAMENTS, temperamentMatrix } from './disciplineRules.mjs';

/** The stored trait id of Brave. */
export const braveTraitKey = 'brave';

/** The matrix column Brave follows. */
export const braveTemperamentColumn = 'Bold';

/** What an active Brave adds, in percent, where Bold is Positive. */
export const braveBonusPercent = 3;

if (!TEMPERAMENTS.includes(braveTemperamentColumn)) {
  throw new Error(`[braveAffinity] "${braveTemperamentColumn}" is not one of the temperaments`);
}

/**
 * Does the matrix mark Bold as Positive for this discipline? The one test both the scorer
 * and the public discipline list use.
 * @param {string} discipline
 * @param {Readonly<Record<string, Readonly<Record<string, number>>>>} [matrix]
 * @returns {boolean}
 */
export function braveFavorsDiscipline(discipline, matrix = temperamentMatrix) {
  return (
    typeof discipline === 'string' &&
    Object.hasOwn(matrix, discipline) &&
    matrix[discipline][braveTemperamentColumn] === 1
  );
}

/**
 * Is Brave active? Only a revealed, switched-on Brave counts: it must be in the positive
 * list (hidden and dormant are not) and never also hidden.
 * @param {unknown} epigeneticModifiers - the horse's stored column
 * @returns {boolean}
 */
export function hasActiveBrave(epigeneticModifiers) {
  return (
    publicTraitModifiers(epigeneticModifiers).positive.includes(braveTraitKey) &&
    !hiddenTraitSet(epigeneticModifiers).has(braveTraitKey)
  );
}

const braveOptionKeys = Object.freeze(['discipline', 'active', 'showType', 'matrix']);

/**
 * The Brave percent term for one entry: +3 for an active Brave in a ridden show when the
 * discipline's matrix row marks Bold as +1, otherwise 0.
 * @param {Object} options
 * @param {string} options.discipline - the show's discipline name
 * @param {boolean} options.active - whether Brave is active on the horse
 * @param {string|null} [options.showType] - the show's type; a stored show is always
 *   'ridden', 'conformation' or 'parade', and only 'ridden' can carry the term
 * @param {Readonly<Record<string, Readonly<Record<string, number>>>>} [options.matrix] -
 *   the temperament matrix; always the live one in play, a parameter so the rule can be
 *   shown to follow a changed matrix
 * @returns {number}
 */
export function bravePercent(options, ...extra) {
  const { discipline, active, ridden } = parseTraitRuleOptions(
    'bravePercent',
    options,
    extra.length,
    braveOptionKeys,
  );
  const matrix = options.matrix === undefined ? temperamentMatrix : options.matrix;
  if (matrix === null || typeof matrix !== 'object' || Array.isArray(matrix)) {
    throw new TypeError('[bravePercent] options.matrix must be a plain object');
  }
  if (!active || !ridden) {
    return 0;
  }
  return braveFavorsDiscipline(discipline, matrix) ? braveBonusPercent : 0;
}
