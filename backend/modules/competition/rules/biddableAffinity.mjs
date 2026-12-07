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

import { hiddenTraitSet, publicTraitModifiers } from '../../traits/index.mjs';
import { isRiddenShowType, TEMPERAMENTS, temperamentMatrix } from './disciplineRules.mjs';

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
 * Is Biddable active? Only a revealed, switched-on Biddable counts: it must be in the
 * positive list (hidden and dormant are not) and never also hidden.
 * @param {unknown} epigeneticModifiers - the horse's stored column
 * @returns {boolean}
 */
export function hasActiveBiddable(epigeneticModifiers) {
  return (
    publicTraitModifiers(epigeneticModifiers).positive.includes(biddableTraitKey) &&
    !hiddenTraitSet(epigeneticModifiers).has(biddableTraitKey)
  );
}

/**
 * The Biddable percent term for one entry: +3 for an active Biddable in a ridden show
 * when the discipline's matrix row marks Willing as +1, otherwise 0.
 * @param {string} discipline - the show's discipline name
 * @param {boolean} biddableActive
 * @param {Readonly<Record<string, Readonly<Record<string, number>>>>} [matrix] - the
 *   temperament matrix; always the live one in play, a parameter so the rule can be
 *   shown to follow a changed matrix
 * @param {string|null} [showType] - the show's type; a stored show is always 'ridden',
 *   'conformation' or 'parade', and only 'ridden' can carry the term
 * @returns {number}
 */
export function biddablePercent(
  discipline,
  biddableActive,
  matrix = temperamentMatrix,
  showType = 'ridden',
) {
  if (
    !biddableActive ||
    !isRiddenShowType(showType) ||
    typeof discipline !== 'string' ||
    !Object.hasOwn(matrix, discipline)
  ) {
    return 0;
  }
  return matrix[discipline][biddableTemperamentColumn] === 1 ? biddableBonusPercent : 0;
}
