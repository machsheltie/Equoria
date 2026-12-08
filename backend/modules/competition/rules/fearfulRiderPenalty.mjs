/**
 * fearfulRiderPenalty.mjs (Equoria-04snf)
 *
 * Fearful (Common, negative; owner ruling 2026-12-07, Q-DESK-513 A, approved as written in
 * the bead): an active Fearful horse scores -3% in a ridden show when the rider actually
 * assigned to it for that show is Daring or Competitive. An Intuitive rider, the canonical
 * stand-in for the "Confident rider" Equoria never had, overcomes it (0); a Methodical rider
 * is neutral (0); no rider is 0. A trainer's or groom's personality never counts: only the
 * rider passed in from the entry's active RiderAssignment is read.
 *
 * The term is its own percent, separate from the rider's discipline-affinity bonus, and it is
 * one of the negative-trait penalties an active Resilient can cancel
 * (rules/resilientCancellation.mjs). Conformation and parade never use a horse's normal traits
 * (Q-DESK-450), so they get 0, and so does a legacy discipline outside the 24.
 *
 * Fearful's other effects are elsewhere: the clashing-groom familiarity cap in
 * horses/services/staffFamiliarityRules.mjs, and switching it off before age 3 with Gentle or
 * Patient grooming in traits/services/traitRevealEngine.mjs. It has no other effect.
 */

import { dormantTraitKeys, hiddenTraitSet, publicTraitModifiers } from '../../traits/index.mjs';
import { isKnownDiscipline, parseTraitRuleOptions } from './disciplineRules.mjs';

/** The stored trait id of Fearful. */
export const fearfulTraitKey = 'fearful';

/** The canonical stored rider personalities that unsettle an active Fearful horse. */
export const fearfulUnsettlingRiderPersonalities = Object.freeze(['daring', 'competitive']);

/** What an active Fearful adds, in percent, with a Daring or Competitive rider. */
export const fearfulPenaltyPercent = -3;

/**
 * Is Fearful active? Only a revealed, switched-on Fearful counts: it must be in the negative
 * list (hidden and dormant are not) and never also hidden or dormant.
 * @param {unknown} epigeneticModifiers - the horse's stored column
 * @returns {boolean}
 */
export function hasActiveFearful(epigeneticModifiers) {
  return (
    publicTraitModifiers(epigeneticModifiers).negative.includes(fearfulTraitKey) &&
    !hiddenTraitSet(epigeneticModifiers).has(fearfulTraitKey) &&
    !dormantTraitKeys(epigeneticModifiers).includes(fearfulTraitKey)
  );
}

/**
 * Does this rider unsettle a Fearful horse? Only a working (not retired) rider whose stored
 * personality is exactly the canonical Daring or Competitive value.
 * @param {unknown} rider - the Rider row of the entry's active assignment, or null
 * @returns {boolean}
 */
export function isUnsettlingRider(rider) {
  return (
    rider !== null &&
    typeof rider === 'object' &&
    rider.retired !== true &&
    fearfulUnsettlingRiderPersonalities.includes(rider.personality)
  );
}

const fearfulOptionKeys = Object.freeze(['discipline', 'active', 'rider', 'showType']);

/**
 * The Fearful percent term for one entry: -3 for an active Fearful horse ridden by a Daring
 * or Competitive rider in a ridden show in one of the 24 competition disciplines, otherwise 0.
 * @param {Object} options
 * @param {string} options.discipline - the show's discipline name
 * @param {boolean} options.active - whether Fearful is active on the horse
 * @param {unknown} [options.rider] - the Rider row of the entry's active assignment, or null
 * @param {string|null} [options.showType] - the show's type; only 'ridden' can carry the term
 * @returns {number}
 */
export function fearfulPercent(options, ...extra) {
  const { discipline, active, ridden } = parseTraitRuleOptions(
    'fearfulPercent',
    options,
    extra.length,
    fearfulOptionKeys,
  );
  if (!active || !ridden || !isKnownDiscipline(discipline) || !isUnsettlingRider(options.rider)) {
    return 0;
  }
  return fearfulPenaltyPercent;
}
