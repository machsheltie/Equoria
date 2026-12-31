/**
 * markingBreedLimits.mjs (moved out of markingGenerationService.mjs, Equoria-lvdh1)
 *
 * What a breed's marking data allows: the chances used without a breed, the face table and
 * the number of white legs for a sex, and the marks held to them. Only
 * sampleWeightedFromMap draws a random number, one for each call.
 */

import { canonicalizeHorseSexOrNull } from '../../../../packages/database/horseSexCanonical.mjs';

/** Default face marking weights when no breed profile is available. */
export const faceMarkingDefaults = {
  none: 0.6,
  star: 0.15,
  strip: 0.12,
  blaze: 0.08,
  snip: 0.05,
};

/** Default leg marking configuration when no breed profile is available. */
export const legMarkingDefaults = {
  legsGeneralProbability: 0.25,
  legSpecificProbabilities: { coronet: 0.4, pastern: 0.3, sock: 0.2, stocking: 0.1 },
  maxLegsMarked: 4,
};

/**
 * Select a key from a probability weight map using the provided RNG.
 * The weight map is `{ key: probability }` where probabilities should sum to 1.
 * Returns null if the map is null/empty/invalid.
 *
 * @param {Object|null} weightMap
 * @param {Function} rng - random number generator (0 ≤ rng() < 1)
 * @returns {string|null}
 */
export function sampleWeightedFromMap(weightMap, rng) {
  if (!weightMap || typeof weightMap !== 'object') {
    return null;
  }
  const entries = Object.entries(weightMap);
  if (entries.length === 0) {
    return null;
  }

  // Normalize weights so sub-1.0 maps distribute correctly (D-2).
  // Negative weights are clamped to 0 before summing (D-1 defence-in-depth).
  const total = entries.reduce((sum, [, prob]) => sum + Math.max(0, prob), 0);
  if (total <= 0) {
    return entries[0][0];
  }

  const roll = rng() * total;
  let cumulative = 0;

  for (const [key, prob] of entries) {
    cumulative += Math.max(0, prob);
    if (roll < cumulative) {
      // P-3: strict < (not <=) to avoid first-key boundary bias
      return key;
    }
  }
  // Floating-point safety: return last key if nothing matched
  return entries[entries.length - 1][0];
}

const sexLimitKeys = { Mare: 'female', Filly: 'female', Stallion: 'male', Colt: 'male' };

/** 'male', 'female' or undefined, from a sex in any casing (the game has no geldings). */
function sexLimitKey(sex) {
  try {
    return sexLimitKeys[canonicalizeHorseSexOrNull(sex)];
  } catch {
    return undefined; // Not one of the game's four sexes.
  }
}

/** The face weights for a sex: its own table, else the breed's, else the defaults. */
export function faceWeightsFor(markingBias, sex) {
  return markingBias?.faceBySex?.[sexLimitKey(sex)] ?? markingBias?.face ?? faceMarkingDefaults;
}

/**
 * Clear a foal's face mark that its sex cannot have (Q-DESK-964 A). Draws nothing; a breed
 * without faceBySex is returned as it came. W20 steps a mark up after the roll, so a larger mark
 * of weight 0 would be cleared too: check that before giving faceBySex to a W20 breed.
 */
export function limitFaceToSex(markings, profile, sex) {
  const bias = profile?.markingBias;
  if (!bias?.faceBySex) {
    return markings;
  }
  return faceWeightsFor(bias, sex)[markings.faceMarking] > 0
    ? markings
    : { ...markings, faceMarking: 'none' };
}

/**
 * Only horses whose markings are rolled from the breed (founders, and a foal whose
 * parents have no markings) use the breed's limit for their sex (Q-DESK-701 B);
 * inheritance uses the ordinary cap. Any casing is read (horseSexCanonical.mjs); the
 * game has four sexes and no geldings, and anything else keeps the ordinary cap.
 *
 * @param {Object|null} markingBias
 * @param {string} [founderSex] - the horse's sex, in any casing
 * @returns {number}
 */
export function maxMarkedLegs(markingBias, founderSex) {
  const limit = markingBias?.maxLegsMarked ?? legMarkingDefaults.maxLegsMarked;
  return markingBias?.maxLegsMarkedBySex?.[sexLimitKey(founderSex)] ?? limit;
}

/**
 * Clear the white legs above the breed's limit (Equoria-2r7xv). Legs are inherited one by
 * one, so parents marked on different legs could give a one-leg breed a foal with two; the
 * first marked legs in leg order stay (as in generateLegMarkings). Draws nothing.
 *
 * @param {Object} legMarkings - in leg order; not changed
 * @param {Object|null} markingBias
 * @param {string} [founderSex] - as for maxMarkedLegs
 * @returns {Object} the limited leg markings
 */
export function limitMarkedLegs(legMarkings, markingBias, founderSex) {
  const maxLegs = maxMarkedLegs(markingBias, founderSex);
  let markedLegs = 0;
  return Object.fromEntries(
    Object.entries(legMarkings).map(([leg, marking]) => {
      const isMarked = marking !== 'none' && marking !== null && marking !== undefined;
      markedLegs += isMarked ? 1 : 0;
      return [leg, isMarked && markedLegs > maxLegs ? 'none' : marking];
    }),
  );
}
