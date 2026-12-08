/**
 * confidentComposure.mjs (Equoria-dmuf0)
 *
 * Confident (Common, positive; owner ruling 2026-12-07, Q-DESK-513 A) "cancels the Nervous
 * show penalty": in a ridden show, a horse whose temperament is Nervous and whose Confident is
 * active gets a neutral 0 temperament term where the owner's matrix gives Nervous a penalty.
 * It replaces that one term before the percents are summed; it is not a second bonus, it never
 * raises a neutral or positive term, it touches no other temperament, and the horse's stored
 * temperament stays Nervous. Conformation and parade never use a horse's normal traits
 * (Q-DESK-450), so a show whose showType is not 'ridden' keeps the matrix figure. Confident's
 * other effect, one point off any staff-personality clash in daily familiarity, is in
 * horses/services/staffFamiliarityRules.mjs.
 */

import { dormantTraitKeys, hiddenTraitSet, publicTraitModifiers } from '../../traits/index.mjs';
import { parseTraitRuleOptions, TEMPERAMENTS } from './disciplineRules.mjs';

/** The stored trait id of Confident. */
export const confidentTraitKey = 'confident';

/** The one temperament whose show penalty an active Confident cancels. */
export const confidentSteadiedTemperament = 'Nervous';

if (!TEMPERAMENTS.includes(confidentSteadiedTemperament)) {
  throw new Error(
    `[confidentComposure] "${confidentSteadiedTemperament}" is not one of the temperaments`,
  );
}

/**
 * Is Confident active? Only a revealed, switched-on Confident counts: it must be in the
 * positive list (hidden and dormant are not) and never also hidden or dormant, the same test
 * the familiarity rules' activeTraitSet applies.
 * @param {unknown} epigeneticModifiers - the horse's stored column
 * @returns {boolean}
 */
export function hasActiveConfident(epigeneticModifiers) {
  return (
    publicTraitModifiers(epigeneticModifiers).positive.includes(confidentTraitKey) &&
    !hiddenTraitSet(epigeneticModifiers).has(confidentTraitKey) &&
    !dormantTraitKeys(epigeneticModifiers).includes(confidentTraitKey)
  );
}

const confidentOptionKeys = Object.freeze(['temperament', 'percent', 'active', 'showType']);

/**
 * The temperament percent term the score uses: the matrix figure, except that an active
 * Confident on a Nervous horse in a ridden show turns a negative figure into 0.
 * @param {Object} options
 * @param {string|null} options.temperament - the horse's stored temperament
 * @param {number} options.percent - the matrix's temperament term for this entry
 * @param {boolean} options.active - whether Confident is active on the horse
 * @param {string|null} [options.showType] - the show's type; only 'ridden' can change the term
 * @returns {number}
 */
export function confidentTemperamentPercent(options, ...extra) {
  const { active, ridden } = parseTraitRuleOptions(
    'confidentTemperamentPercent',
    options,
    extra.length,
    confidentOptionKeys,
  );
  const { percent, temperament } = options;
  if (typeof percent !== 'number' || !Number.isFinite(percent)) {
    throw new TypeError('[confidentTemperamentPercent] options.percent must be a finite number');
  }
  if (active && ridden && temperament === confidentSteadiedTemperament && percent < 0) {
    return 0;
  }
  return percent;
}
