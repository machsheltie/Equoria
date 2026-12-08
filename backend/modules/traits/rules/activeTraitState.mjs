/**
 * activeTraitState.mjs (Equoria-suky9): the one test of whether a horse's trait is active.
 *
 * Owner rulings: a hidden trait has no effect until revealed (2026-10-19, "Hidden = no
 * effect"); a revealed trait that was switched off is dormant, carried and greyed out, and
 * does nothing (q213, Equoria-nrto5); only the twenty roster traits exist, and a stored name
 * off the roster has no effect (q117). So a trait is active exactly when it is a roster
 * trait, revealed in the list of its own polarity (`positive` for a positive trait,
 * `negative` for a negative one, q135), and named in neither `hidden` nor `dormant`.
 *
 * Every gameplay consumer of a trait effect (show scoring, training, staff familiarity, the
 * foal reveal ladder) asks this module, so no consumer can treat a trait as active that
 * another treats as inactive. The effect matrix (traitEffectMatrix.mjs) names those
 * consumers. Display code that lists revealed traits keeps using publicTraitView.
 *
 * Pure: no I/O, inputs never mutated.
 */
import { asFlagArray, asFlagObject } from '../../../utils/jsonbArrayGuard.mjs';
import { getTraitDefinition } from './epigeneticTraits.mjs';

/**
 * The horse's active trait keys: revealed positive ones first, then negative, each once.
 * @param {unknown} modifiers - Horse.epigeneticModifiers (any stored shape)
 * @returns {string[]}
 */
export function activeTraitKeys(modifiers) {
  const source = asFlagObject(modifiers);
  const inactive = new Set([...asFlagArray(source.hidden), ...asFlagArray(source.dormant)]);
  const active = [];
  for (const polarity of ['positive', 'negative']) {
    for (const trait of asFlagArray(source[polarity])) {
      if (
        getTraitDefinition(trait)?.type === polarity &&
        !inactive.has(trait) &&
        !active.includes(trait)
      ) {
        active.push(trait);
      }
    }
  }
  return active;
}

/**
 * Whether `trait` is active on the horse: a roster trait, revealed in its own polarity's
 * list, not hidden, not dormant.
 * @param {unknown} modifiers - Horse.epigeneticModifiers (any stored shape)
 * @param {string} trait - a stored trait id
 * @returns {boolean}
 */
export function isTraitActive(modifiers, trait) {
  return activeTraitKeys(modifiers).includes(trait);
}
