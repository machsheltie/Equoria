/**
 * markingGenerationService.mjs
 *
 * Pure-function service for generating and inheriting horse coat markings.
 * Handles face markings, leg markings, advanced markings, and boolean modifiers.
 *
 * All probabilities are driven by the breed's breedGeneticProfile JSONB:
 *   - markingBias.face                      — face marking weights
 *   - markingBias.legsGeneralProbability  — per-leg chance of any marking
 *   - markingBias.legSpecificProbabilities — type weights when a leg is marked
 *   - markingBias.maxLegsMarked           — cap on number of marked legs
 *   - markingBias.maxLegsMarkedBySex      — optional male/female founder limits
 *   - advancedMarkingsBias                 — multipliers for rare advanced markings
 *   - booleanModifiersPrevalence           — per-modifier probability overrides
 *
 * Used by: horseRoutes.mjs (POST /horses)
 * Story: 31E-3 — Marking System
 *
 * Owner ruling 2026-10-28 (q252, Equoria-tcata): snowflake and frost spotting
 * appear only on horses that carry the appaloosa gene (LP at the
 * LP_LeopardComplex locus). Callers pass the horse's colour genotype; with no
 * genotype a horse cannot be shown to carry LP, so neither marking appears.
 * The rolls are still drawn, so a seeded generator yields the same later
 * values (sex, other markings) as before.
 *
 * Owner ruling 2026-12-07 (Equoria-a5x2w): W20 adds white, it does not make a
 * white horse. A W20 horse rolls more and bigger face and leg white; W20 with
 * another white gene adds one more step. Only the existing marking words are
 * recorded (q409: no invented masks; the art is the owner's overlays). Two W20
 * copies also give a sabino-like body white (owner Q-DESK-534 A, 2026-12-08:
 * W20 keeps the horse's own color and only adds white, a sabino-like look),
 * recorded as advancedMarkings.bodyWhitePresent and shown on the horse page
 * with the other markings, so a W20/W20 horse always shows white even when its
 * face and legs are bare. It is read from the horse's own genes
 * (markingWhiteEnhancer.hasW20BodyWhite), never inherited from a parent's
 * markings, and needs no roll. Every new horse has the key (false without two
 * W20 copies), so the stored keys never tell a player the genotype (q72, q164).
 * See whiteEnhancementLevel. A horse without W20 rolls exactly as before, draw
 * for draw.
 *
 * Owner rulings Q-DESK-552 A (2026-12-09) and Q-DESK-830 A (2026-12-17),
 * Equoria-41k97 (q338: a visible feature, not a coat color): a new horse of one
 * of the five spotted breeds gets "Sparse mane and tail" about 1 time in 4,
 * recorded as advancedMarkings.sparseManeTailPresent and shown as a plain line
 * with the other markings. It is rolled for each horse from its own breed and
 * never inherited, and no other breed ever has the key. The roll is drawn last,
 * so every other value for a seeded generator is unchanged. The rate lives only
 * here, never sent to players (see rollSparseManeTail).
 */

import { canonicalizeHorseSexOrNull } from '../../../../packages/database/horseSexCanonical.mjs';
import {
  enhancedChance,
  enhancedFaceWeights,
  faceMarkingLadder,
  hasW20BodyWhite,
  legMarkingLadder,
  stepMarking,
  parentWhiteEnhancementLevel,
  whiteEnhancementLevel,
} from './markingWhiteEnhancer.mjs';

export {
  faceMarkingLadder,
  legMarkingLadder,
  parentWhiteEnhancementLevel,
  stepMarking,
  whiteEnhancementLevel,
};

/** The five spotted breeds that can have a sparse mane and tail (Q-DESK-830 A); names as in the Breed table. */
export const sparseManeTailBreeds = Object.freeze([
  'Appaloosa',
  'AraAppaloosa',
  'Knabstrupper',
  'Colorado Ranger',
  'British Spotted Pony',
]);

/** About 1 horse in 4 of those breeds (Q-DESK-830 A). Private: never sent to players. */
const sparseManeTailRate = 0.25;

/**
 * Roll the sparse mane and tail for a new horse of the named breed. A breed
 * outside the five rolls nothing and gets no key, so its stored markings are
 * exactly as before.
 *
 * @param {string|null|undefined} breedName
 * @param {Function} rng
 * @returns {{ sparseManeTailPresent?: boolean }}
 */
function rollSparseManeTail(breedName, rng) {
  if (typeof breedName !== 'string' || !sparseManeTailBreeds.includes(breedName)) {
    return {};
  }
  return { sparseManeTailPresent: rng() < sparseManeTailRate };
}

// ---------------------------------------------------------------------------
// Exported constants (defaults used when breed profile is absent)
// ---------------------------------------------------------------------------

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

/** Base probabilities for advanced markings (before breed multiplier). */
export const advancedMarkingBaseRates = {
  bloodyShoulder: 0.02,
  snowflake: 0.03,
  frost: 0.03,
};

/** Default boolean modifier probabilities when no breed profile is available. */
export const modifierDefaults = {
  sooty: 0.3,
  flaxen: 0.1,
  pangare: 0.1,
  rabicano: 0.05,
};

/**
 * Whether a colour genotype carries the appaloosa gene (LP, one or two copies).
 *
 * @param {Object|null} colorGenotype - e.g. { LP_LeopardComplex: 'LP/lp', ... }
 * @returns {boolean}
 */
export function carriesAppaloosaGene(colorGenotype) {
  if (!colorGenotype || typeof colorGenotype !== 'object' || Array.isArray(colorGenotype)) {
    return false;
  }
  const lp = colorGenotype.LP_LeopardComplex;
  return typeof lp === 'string' && lp.split('/').includes('LP');
}

// Ordered leg names used for both generation and inheritance.
const legNames = ['frontLeft', 'frontRight', 'hindLeft', 'hindRight'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Face marking
// ---------------------------------------------------------------------------

/**
 * Generate a face marking for a horse. A W20 horse (whiteLevel > 0) is less
 * often unmarked and its marking is `whiteLevel` steps bigger.
 *
 * @param {Object|null} markingBias - breedGeneticProfile.markingBias
 * @param {Function} rng
 * @param {number} [whiteLevel=0] - whiteEnhancementLevel of the horse
 * @returns {string} face marking: 'none'|'star'|'strip'|'blaze'|'snip'
 */
export function generateFaceMarking(markingBias, rng, whiteLevel = 0) {
  const faceWeights = enhancedFaceWeights(markingBias?.face ?? faceMarkingDefaults, whiteLevel);
  const face = sampleWeightedFromMap(faceWeights, rng) ?? 'none';
  return stepMarking(face, faceMarkingLadder, whiteLevel);
}

// ---------------------------------------------------------------------------
// Leg markings
// ---------------------------------------------------------------------------

const sexLimitKeys = { Mare: 'female', Filly: 'female', Stallion: 'male', Colt: 'male' };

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
function maxMarkedLegs(markingBias, founderSex) {
  const limit = markingBias?.maxLegsMarked ?? legMarkingDefaults.maxLegsMarked;
  let sex = null;
  try {
    sex = canonicalizeHorseSexOrNull(founderSex);
  } catch {
    // Not one of the game's four sexes.
  }
  return markingBias?.maxLegsMarkedBySex?.[sexLimitKeys[sex]] ?? limit;
}

/**
 * Generate independent leg markings for all 4 legs.
 * Each leg first rolls against `legsGeneralProbability`.
 * If a leg is marked, the type is drawn from `legSpecificProbabilities`.
 * The total number of marked legs is capped at `maxLegsMarked`.
 *
 * A W20 horse (whiteLevel > 0) marks each leg more often (enhancedChance) and
 * each marking is `whiteLevel` steps bigger.
 *
 * @param {Object|null} markingBias - breedGeneticProfile.markingBias
 * @param {Function} rng
 * @param {number} [whiteLevel=0] - whiteEnhancementLevel of the horse
 * @param {string} [founderSex] - the horse's sex; omitted when markings are inherited
 * @returns {{ frontLeft: string, frontRight: string, hindLeft: string, hindRight: string }}
 */
export function generateLegMarkings(markingBias, rng, whiteLevel = 0, founderSex) {
  const generalProb = enhancedChance(
    markingBias?.legsGeneralProbability ?? legMarkingDefaults.legsGeneralProbability,
    whiteLevel,
  );
  const typeWeights =
    markingBias?.legSpecificProbabilities ?? legMarkingDefaults.legSpecificProbabilities;
  const maxLegs = maxMarkedLegs(markingBias, founderSex);

  const result = {};
  let markedCount = 0;

  for (const leg of legNames) {
    if (markedCount >= maxLegs) {
      result[leg] = 'none';
      continue;
    }

    if (rng() < generalProb) {
      const type = sampleWeightedFromMap(typeWeights, rng) ?? 'coronet';
      result[leg] = stepMarking(type, legMarkingLadder, whiteLevel);
      markedCount++;
    } else {
      result[leg] = 'none';
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Advanced markings
// ---------------------------------------------------------------------------

/**
 * Generate rare advanced markings (bloody shoulder, snowflake, frost).
 * Effective probability = base rate × breed multiplier. Snowflake and frost
 * need the appaloosa gene (q252).
 *
 * @param {Object|null} advancedMarkingsBias - breedGeneticProfile.advancedMarkingsBias
 * @param {Function} rng
 * @param {boolean} [hasAppaloosaGene=false] - the horse carries LP
 * @returns {{ bloodyShoulderPresent: boolean, snowflakePresent: boolean, frostPresent: boolean }}
 */
export function generateAdvancedMarkings(advancedMarkingsBias, rng, hasAppaloosaGene = false) {
  const bsMultiplier = advancedMarkingsBias?.bloodyShoulderProbabilityMultiplier ?? 1.0;
  const swMultiplier = advancedMarkingsBias?.snowflakeProbabilityMultiplier ?? 1.0;
  const frMultiplier = advancedMarkingsBias?.frostProbabilityMultiplier ?? 1.0;

  // D-1: Math.max(0, ...) clamps negative multipliers to 0 probability
  const bsProb = Math.min(1, Math.max(0, advancedMarkingBaseRates.bloodyShoulder * bsMultiplier));
  const swProb = Math.min(1, Math.max(0, advancedMarkingBaseRates.snowflake * swMultiplier));
  const frProb = Math.min(1, Math.max(0, advancedMarkingBaseRates.frost * frMultiplier));

  // Every roll is drawn whatever the gene, so later seeded rolls do not shift.
  const bloodyShoulderPresent = rng() < bsProb;
  const snowflakeRolled = rng() < swProb;
  const frostRolled = rng() < frProb;
  return {
    bloodyShoulderPresent,
    snowflakePresent: hasAppaloosaGene && snowflakeRolled,
    frostPresent: hasAppaloosaGene && frostRolled,
  };
}

// ---------------------------------------------------------------------------
// Boolean modifiers
// ---------------------------------------------------------------------------

/**
 * Determine whether a color name represents a true chestnut (eligible for flaxen).
 * Gold/Amber/Classic Champagne variants, Palomino, and other diluted chestnuts
 * are excluded — flaxen only applies to base chestnut.
 * Equoria-7woyj: the owner's chestnut names (Red Chestnut, Liver Chestnut...) are
 * base chestnut; Chestnut Pearl (formerly Apricot) and the new snowdrop/sunshine
 * chestnuts stay excluded, so flaxen keeps its old reach (q314 defers modifiers).
 *
 * @param {string} colorName
 * @returns {boolean}
 */
export function isBaseChestnut(colorName) {
  if (!colorName || typeof colorName !== 'string') {
    return false;
  }
  const lower = colorName.toLowerCase();
  return (
    lower.includes('chestnut') &&
    !['champagne', 'pearl', 'snowdrop', 'sunshine'].some(word => lower.includes(word))
  );
}

/**
 * Generate boolean modifier flags: sooty, flaxen (chestnuts only), pangare, rabicano.
 *
 * @param {Object|null} modifierPrevalence - breedGeneticProfile.booleanModifiersPrevalence
 * @param {string|null} colorName - calculated phenotype color name
 * @param {Function} rng
 * @returns {{ isSooty: boolean, isFlaxen: boolean, hasPangare: boolean, isRabicano: boolean }}
 */
export function generateBooleanModifiers(modifierPrevalence, colorName, rng) {
  const sooty = modifierPrevalence?.sooty ?? modifierDefaults.sooty;
  const flaxen = modifierPrevalence?.flaxen ?? modifierDefaults.flaxen;
  const pangare = modifierPrevalence?.pangare ?? modifierDefaults.pangare;
  const rabicano = modifierPrevalence?.rabicano ?? modifierDefaults.rabicano;

  return {
    isSooty: rng() < sooty,
    isFlaxen: isBaseChestnut(colorName) && rng() < flaxen,
    hasPangare: rng() < pangare,
    isRabicano: rng() < rabicano,
  };
}

// ---------------------------------------------------------------------------
// Full marking generation
// ---------------------------------------------------------------------------

/**
 * Generate a complete set of markings for a horse.
 *
 * @param {Object|null} breedGeneticProfile - full breed profile JSONB
 * @param {string|null} colorName - calculated phenotype color name (for flaxen guard)
 * @param {Function} [rng=Math.random]
 * @param {Object|null} [colorGenotype=null] - the horse's colour genotype (LP gate, q252)
 * @param {string} [founderSex] - the horse's sex; omitted when markings are inherited
 * @param {string} [breedName] - the horse's breed name; only the five spotted breeds roll a sparse mane and tail
 * @returns {{ faceMarking, legMarkings, advancedMarkings, modifiers }}
 */
export function generateMarkings(
  breedGeneticProfile = null,
  colorName = null,
  rng = Math.random,
  colorGenotype = null,
  founderSex,
  breedName,
) {
  const markingBias = breedGeneticProfile?.markingBias ?? null;
  const advancedBias = breedGeneticProfile?.advancedMarkingsBias ?? null;
  const modifierPrevalence = breedGeneticProfile?.booleanModifiersPrevalence ?? null;
  const whiteLevel = whiteEnhancementLevel(colorGenotype);

  const faceMarking = generateFaceMarking(markingBias, rng, whiteLevel);
  const legMarkings = generateLegMarkings(markingBias, rng, whiteLevel, founderSex);
  const advancedRolled = generateAdvancedMarkings(
    advancedBias,
    rng,
    carriesAppaloosaGene(colorGenotype),
  );
  const modifiers = generateBooleanModifiers(modifierPrevalence, colorName, rng);

  return {
    faceMarking,
    legMarkings,
    advancedMarkings: {
      ...advancedRolled,
      // Equoria-a5x2w: W20/W20 body white, from the genes; no roll is drawn.
      bodyWhitePresent: hasW20BodyWhite(colorGenotype),
      // Equoria-41k97: drawn last, for the five spotted breeds only.
      ...rollSparseManeTail(breedName, rng),
    },
    modifiers,
  };
}

// ---------------------------------------------------------------------------
// Breeding inheritance of markings
// ---------------------------------------------------------------------------

/**
 * Inherit markings for a foal based on sire and dam markings.
 * For each marking slot independently:
 *   - 40% chance: inherit from sire
 *   - 40% chance: inherit from dam
 *   - 20% chance: random reroll from breed bias
 *
 * If a parent's markings are null/missing, that parent's slot is replaced
 * by a random reroll (effectively increasing the reroll share to 60% or 100%).
 *
 * @param {Object|null} sireMarkings - sire's phenotype marking fields
 * @param {Object|null} damMarkings - dam's phenotype marking fields
 * @param {Object|null} breedGeneticProfile
 * @param {string|null} colorName
 * @param {Function} [rng=Math.random]
 * @param {Object|null} [colorGenotype=null] - the foal's colour genotype (LP gate, q252)
 * @param {{ sire?: Object|null, dam?: Object|null }} [parentColorGenotypes={}] - the
 *   parents' colour genotypes, so the parents' W20 white is read from their genes
 *   (Equoria-a5x2w); a parent without one reads no W20 white
 * @param {string} [breedName] - the foal's breed name; a sparse mane and tail is rolled
 *   afresh for the five spotted breeds and never inherited (Equoria-41k97)
 * @returns {{ faceMarking, legMarkings, advancedMarkings, modifiers }}
 */
export function inheritMarkings(
  sireMarkings = null,
  damMarkings = null,
  breedGeneticProfile = null,
  colorName = null,
  rng = Math.random,
  colorGenotype = null,
  parentColorGenotypes = {},
  breedName,
) {
  // If both parents have no markings, fall back to fresh random generation
  if (!sireMarkings && !damMarkings) {
    return generateMarkings(
      breedGeneticProfile,
      colorName,
      rng,
      colorGenotype,
      undefined,
      breedName,
    );
  }
  const hasAppaloosaGene = carriesAppaloosaGene(colorGenotype);
  // Equoria-a5x2w: a parent's marking carries that parent's W20 white. The foal
  // takes the parent's marking moved by the difference in W20 white, so W20
  // white is neither lost nor stacked generation after generation.
  const whiteLevel = whiteEnhancementLevel(colorGenotype);
  // The parents' W20 white is read from their own genes, never from a flag in
  // the player-visible phenotype (q72, q164).
  const sireWhiteShift =
    whiteLevel - parentWhiteEnhancementLevel(sireMarkings, parentColorGenotypes?.sire ?? null);
  const damWhiteShift =
    whiteLevel - parentWhiteEnhancementLevel(damMarkings, parentColorGenotypes?.dam ?? null);

  const markingBias = breedGeneticProfile?.markingBias ?? null;
  const advancedBias = breedGeneticProfile?.advancedMarkingsBias ?? null;
  const modifierPrevalence = breedGeneticProfile?.booleanModifiersPrevalence ?? null;

  /**
   * Pick between sire value, dam value, or a fresh random value.
   * Normalises the 40/40/20 split based on which parents are available.
   *
   * @param {*} sireVal
   * @param {*} damVal
   * @param {Function} randomFn - zero-arg function that returns a fresh random value
   * @returns {*}
   */
  function pickInheritedFrom(sireVal, damVal, randomFn) {
    const hasSire = sireVal !== undefined && sireVal !== null;
    const hasDam = damVal !== undefined && damVal !== null;

    if (!hasSire && !hasDam) {
      return { value: randomFn(), from: 'random' };
    }

    const roll = rng();
    if (!hasSire) {
      // Only dam available: 80% dam, 20% random
      return roll < 0.8 ? { value: damVal, from: 'dam' } : { value: randomFn(), from: 'random' };
    }
    if (!hasDam) {
      // Only sire available: 80% sire, 20% random
      return roll < 0.8 ? { value: sireVal, from: 'sire' } : { value: randomFn(), from: 'random' };
    }
    // Both available: 40% sire, 40% dam, 20% random
    if (roll < 0.4) {
      return { value: sireVal, from: 'sire' };
    }
    if (roll < 0.8) {
      return { value: damVal, from: 'dam' };
    }
    return { value: randomFn(), from: 'random' };
  }

  function pickInherited(sireVal, damVal, randomFn) {
    return pickInheritedFrom(sireVal, damVal, randomFn).value;
  }

  /**
   * An inherited face or leg marking with the W20 white difference applied; a
   * fresh roll already has the foal's own W20 white.
   */
  function pickInheritedMarking(sireVal, damVal, randomFn, ladder) {
    const { value, from } = pickInheritedFrom(sireVal, damVal, randomFn);
    if (from === 'sire') {
      return stepMarking(value, ladder, sireWhiteShift);
    }
    if (from === 'dam') {
      return stepMarking(value, ladder, damWhiteShift);
    }
    return value;
  }

  // Face marking
  const faceMarking = pickInheritedMarking(
    sireMarkings?.faceMarking,
    damMarkings?.faceMarking,
    () => generateFaceMarking(markingBias, rng, whiteLevel),
    faceMarkingLadder,
  );

  // Leg markings — inherit or reroll each leg independently
  const legMarkings = {};
  for (const leg of legNames) {
    legMarkings[leg] = pickInheritedMarking(
      sireMarkings?.legMarkings?.[leg],
      damMarkings?.legMarkings?.[leg],
      () => {
        // Single-leg random: roll general probability once
        const generalProb = enhancedChance(
          markingBias?.legsGeneralProbability ?? legMarkingDefaults.legsGeneralProbability,
          whiteLevel,
        );
        const typeWeights =
          markingBias?.legSpecificProbabilities ?? legMarkingDefaults.legSpecificProbabilities;
        if (rng() < generalProb) {
          return stepMarking(
            sampleWeightedFromMap(typeWeights, rng) ?? 'coronet',
            legMarkingLadder,
            whiteLevel,
          );
        }
        return 'none';
      },
      legMarkingLadder,
    );
  }

  // Equoria-2r7xv: the breed's cap on marked legs holds for inherited foals too.
  // Legs are inherited one by one, so parents marked on different legs could
  // give a cap-1 breed a foal with two or more; keep the first marked legs in
  // leg order (as generateLegMarkings does) and clear the rest. Applied after
  // the loop so every roll is still drawn and later seeded values do not shift.
  const maxLegs = maxMarkedLegs(markingBias);
  let markedLegs = 0;
  // legMarkings was filled in leg order above.
  for (const leg of Object.keys(legMarkings)) {
    if (
      legMarkings[leg] === 'none' ||
      legMarkings[leg] === null ||
      legMarkings[leg] === undefined
    ) {
      continue;
    }
    if (markedLegs >= maxLegs) {
      legMarkings[leg] = 'none';
    } else {
      markedLegs++;
    }
  }

  // P-2: Pre-compute per-flag probabilities so each reroll uses exactly 1 rng() draw
  // (calling generateAdvancedMarkings() would consume 3 draws but discard 2)
  const bsMult = advancedBias?.bloodyShoulderProbabilityMultiplier ?? 1.0;
  const swMult = advancedBias?.snowflakeProbabilityMultiplier ?? 1.0;
  const frMult = advancedBias?.frostProbabilityMultiplier ?? 1.0;
  const bsProb = Math.min(1, Math.max(0, advancedMarkingBaseRates.bloodyShoulder * bsMult));
  const swProb = Math.min(1, Math.max(0, advancedMarkingBaseRates.snowflake * swMult));
  const frProb = Math.min(1, Math.max(0, advancedMarkingBaseRates.frost * frMult));

  // Advanced markings — inherit or reroll each flag independently
  const advancedMarkings = {
    bloodyShoulderPresent: pickInherited(
      sireMarkings?.advancedMarkings?.bloodyShoulderPresent,
      damMarkings?.advancedMarkings?.bloodyShoulderPresent,
      () => rng() < bsProb,
    ),
    // q252: a foal without the appaloosa gene never shows snowflake or frost,
    // whatever its parents show (the inheritance roll is still drawn).
    snowflakePresent:
      pickInherited(
        sireMarkings?.advancedMarkings?.snowflakePresent,
        damMarkings?.advancedMarkings?.snowflakePresent,
        () => rng() < swProb,
      ) === true && hasAppaloosaGene,
    frostPresent:
      pickInherited(
        sireMarkings?.advancedMarkings?.frostPresent,
        damMarkings?.advancedMarkings?.frostPresent,
        () => rng() < frProb,
      ) === true && hasAppaloosaGene,
    // Equoria-a5x2w: the foal's own W20/W20 body white, read from its genes and
    // never from a parent's markings; no roll is drawn.
    bodyWhitePresent: hasW20BodyWhite(colorGenotype),
  };

  // Boolean modifiers — inherit or reroll each independently
  const modifiers = {
    isSooty: pickInherited(
      sireMarkings?.modifiers?.isSooty,
      damMarkings?.modifiers?.isSooty,
      () => rng() < (modifierPrevalence?.sooty ?? modifierDefaults.sooty),
    ),
    // P-1: Apply chestnut guard to inherited value too — a non-chestnut foal must
    // never carry isFlaxen=true even if a chestnut parent had it.
    isFlaxen: isBaseChestnut(colorName)
      ? pickInherited(
          sireMarkings?.modifiers?.isFlaxen,
          damMarkings?.modifiers?.isFlaxen,
          () => rng() < (modifierPrevalence?.flaxen ?? modifierDefaults.flaxen),
        )
      : false,
    hasPangare: pickInherited(
      sireMarkings?.modifiers?.hasPangare,
      damMarkings?.modifiers?.hasPangare,
      () => rng() < (modifierPrevalence?.pangare ?? modifierDefaults.pangare),
    ),
    isRabicano: pickInherited(
      sireMarkings?.modifiers?.isRabicano,
      damMarkings?.modifiers?.isRabicano,
      () => rng() < (modifierPrevalence?.rabicano ?? modifierDefaults.rabicano),
    ),
  };

  // Equoria-41k97: rolled afresh from the foal's own breed, drawn last; never a parent's.
  return {
    faceMarking,
    legMarkings,
    advancedMarkings: { ...advancedMarkings, ...rollSparseManeTail(breedName, rng) },
    modifiers,
  };
}
