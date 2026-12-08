/**
 * insecureRiderPenalty.mjs (Equoria-r9t0h)
 *
 * Insecure (Common, negative; owner ruling 2026-12-07, Q-DESK-513 A, approved as written in
 * the bead): an active Insecure horse scores -3% in a ridden show when the rider actually
 * assigned to it for that show is Daring or Competitive. An Intuitive or Methodical rider adds
 * 0, and so does no rider. A trainer's or groom's personality never counts: only the rider
 * passed in from the entry's active RiderAssignment is read. Unlike Fearful, no rider
 * personality cancels it; Insecure's rider set is the same Daring and Competitive set, so it
 * uses Fearful's one rider test (isUnsettlingRider) rather than a second copy.
 *
 * The term is its own percent, separate from the rider's discipline-affinity bonus and from
 * Fearful's term (a horse with both active and a Daring rider carries both), and it is one of
 * the negative-trait penalties an active Resilient can cancel (rules/resilientCancellation.mjs).
 * Conformation and parade never use a horse's normal traits (Q-DESK-450), so they get 0, and
 * so does a legacy discipline outside the 24.
 *
 * Insecure's other effects are elsewhere: the first-seven-days +1 familiarity base and the
 * Daring/Competitive rider clash in horses/services/staffFamiliarityRules.mjs (Q-DESK-445), and
 * switching it off before age 3 (Gentle or Patient grooming in traits/services/traitRevealEngine.mjs,
 * or an active Confident in traits/rules/activeTraitSwitchOff.mjs). It has no other effect.
 */

import { dormantTraitKeys, hiddenTraitSet, publicTraitModifiers } from '../../traits/index.mjs';
import { isKnownDiscipline, parseTraitRuleOptions } from './disciplineRules.mjs';
import { isUnsettlingRider } from './fearfulRiderPenalty.mjs';

/** The stored trait id of Insecure. */
export const insecureTraitKey = 'insecure';

/** What an active Insecure adds, in percent, with a Daring or Competitive rider. */
export const insecurePenaltyPercent = -3;

/**
 * Is Insecure active? Only a revealed, switched-on Insecure counts: it must be in the negative
 * list (hidden and dormant are not) and never also hidden or dormant.
 * @param {unknown} epigeneticModifiers - the horse's stored column
 * @returns {boolean}
 */
export function hasActiveInsecure(epigeneticModifiers) {
  return (
    publicTraitModifiers(epigeneticModifiers).negative.includes(insecureTraitKey) &&
    !hiddenTraitSet(epigeneticModifiers).has(insecureTraitKey) &&
    !dormantTraitKeys(epigeneticModifiers).includes(insecureTraitKey)
  );
}

const insecureOptionKeys = Object.freeze(['discipline', 'active', 'rider', 'showType']);

/**
 * The Insecure percent term for one entry: -3 for an active Insecure horse ridden by a Daring
 * or Competitive rider in a ridden show in one of the 24 competition disciplines, otherwise 0.
 * @param {Object} options
 * @param {string} options.discipline - the show's discipline name
 * @param {boolean} options.active - whether Insecure is active on the horse
 * @param {unknown} [options.rider] - the Rider row of the entry's active assignment, or null
 * @param {string|null} [options.showType] - the show's type; only 'ridden' can carry the term
 * @returns {number}
 */
export function insecurePercent(options, ...extra) {
  const { discipline, active, ridden } = parseTraitRuleOptions(
    'insecurePercent',
    options,
    extra.length,
    insecureOptionKeys,
  );
  if (!active || !ridden || !isKnownDiscipline(discipline) || !isUnsettlingRider(options.rider)) {
    return 0;
  }
  return insecurePenaltyPercent;
}
