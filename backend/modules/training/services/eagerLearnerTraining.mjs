/**
 * The Eager Learner trait's training effect (Equoria-br8s1, owner-approved trait 11/12).
 *
 * Ordinary completed training is a flat +5 to the trained discipline's score
 * (owner ruling 2026-10-23). Owner ruling 2026-12-02: an ACTIVE Eager Learner
 * adds +1 discipline gain per completed session, so +6 in total. Nothing else:
 * no stat gain, no cooldown change, no percentage modifier, no show effect.
 *
 * Active means revealed in the `positive` list and never also hidden or dormant, as
 * the one active-trait gate (traits isTraitActive, Equoria-suky9) decides. A hidden
 * or dormant trait is inert (owner ruling 2026-10-19, Equoria-nrto5).
 */
import { isTraitActive } from '../../traits/index.mjs';

/** The stored trait id of Eager Learner. */
export const eagerLearnerTraitKey = 'eagerLearner';
/** What an active Eager Learner adds to the discipline score per completed session. */
export const eagerLearnerDisciplineBonus = 1;

/**
 * @param {unknown} epigeneticModifiers - a horse's stored trait lists
 * @returns {boolean} Whether Eager Learner is revealed and active.
 */
export function hasActiveEagerLearner(epigeneticModifiers) {
  return isTraitActive(epigeneticModifiers, eagerLearnerTraitKey);
}

/**
 * @param {unknown} epigeneticModifiers
 * @param {number} baseIncrease - the flat discipline gain before the trait
 * @returns {{base:number, eagerLearner:number, total:number}} The explicit breakdown.
 */
export function disciplineGainBreakdown(epigeneticModifiers, baseIncrease) {
  const eagerLearner = hasActiveEagerLearner(epigeneticModifiers) ? eagerLearnerDisciplineBonus : 0;
  return { base: baseIncrease, eagerLearner, total: baseIncrease + eagerLearner };
}
