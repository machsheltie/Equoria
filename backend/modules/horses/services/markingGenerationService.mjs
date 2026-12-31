/**
 * markingGenerationService.mjs
 *
 * Pure-function service for generating and inheriting horse coat markings.
 * Handles face markings, leg markings, advanced markings, and boolean modifiers.
 *
 * All probabilities are driven by the breed's breedGeneticProfile JSONB:
 *   - markingBias.face                      — face marking weights
 *   - markingBias.faceBySex               — optional male/female face weights
 *   - markingBias.legsGeneralProbability  — per-leg chance of any marking
 *   - markingBias.legSpecificProbabilities — type weights when a leg is marked
 *   - markingBias.maxLegsMarked           — cap on number of marked legs
 *   - markingBias.maxLegsMarkedBySex      — optional male/female founder limits
 *   - advancedMarkingsBias                 — multipliers for rare advanced markings
 *   - booleanModifiersPrevalence           — per-modifier probability overrides
 *
 * Used by: horseRoutes.mjs (POST /horses)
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
 * recorded as advancedMarkings.bodyWhitePresent (markingWhiteEnhancer.mjs says
 * more). Every new horse has the key, so it never tells a player the genotype.
 * A horse without it rolls exactly as before, draw for draw.
 *
 * W34 and W35 (Equoria-lvdh1) only add white to the finished markings of the same
 * horse without them, so nothing here rolls with them (mildWhite.mjs).
 */

import { leopardGenes } from './leopardPattern.mjs';
import { addMildWhite, withoutMildWhite } from './mildWhite.mjs';
import { withSparseManeTail } from './sparseManeTail.mjs';
import {
  generateBooleanModifiers,
  isBaseChestnut,
  modifierDefaults,
} from './markingBooleanModifiers.mjs';
import {
  faceMarkingDefaults,
  faceWeightsFor,
  legMarkingDefaults,
  limitFaceToSex,
  limitMarkedLegs,
  maxMarkedLegs,
  sampleWeightedFromMap,
} from './markingBreedLimits.mjs';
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
  generateBooleanModifiers,
  isBaseChestnut,
  modifierDefaults,
  faceMarkingDefaults,
  legMarkingDefaults,
  limitFaceToSex,
  limitMarkedLegs,
  sampleWeightedFromMap,
  faceMarkingLadder,
  legMarkingLadder,
  parentWhiteEnhancementLevel,
  stepMarking,
  whiteEnhancementLevel,
};

// ---------------------------------------------------------------------------
// Exported constants
// ---------------------------------------------------------------------------

/** Base probabilities for advanced markings (before breed multiplier). */
export const advancedMarkingBaseRates = {
  bloodyShoulder: 0.02,
  snowflake: 0.03,
  frost: 0.03,
};

/**
 * Whether a colour genotype carries the appaloosa gene (LP, one or two copies).
 *
 * @param {Object|null} colorGenotype - e.g. { LP_LeopardComplex: 'LP/lp', ... }
 * @returns {boolean}
 */
export function carriesAppaloosaGene(colorGenotype) {
  return leopardGenes(colorGenotype).lpCopies > 0;
}

// Ordered leg names used for both generation and inheritance.
const legNames = ['frontLeft', 'frontRight', 'hindLeft', 'hindRight'];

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
 * @param {string} [founderSex] - the horse's sex; omitted when markings are inherited
 * @returns {string} face marking: 'none'|'star'|'strip'|'blaze'|'snip'
 */
export function generateFaceMarking(markingBias, rng, whiteLevel = 0, founderSex) {
  const faceWeights = enhancedFaceWeights(faceWeightsFor(markingBias, founderSex), whiteLevel);
  const face = sampleWeightedFromMap(faceWeights, rng) ?? 'none';
  return stepMarking(face, faceMarkingLadder, whiteLevel);
}

// ---------------------------------------------------------------------------
// Leg markings
// ---------------------------------------------------------------------------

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
 * @param {string} [breedName] - the horse's breed (sparse mane and tail, sparseManeTail.mjs)
 * @param {Array<Object|null>|null} [parents] - a foal's `[sirePhenotype, damPhenotype]`, for that look only
 * @returns {{ faceMarking, legMarkings, advancedMarkings, modifiers }}
 */
export function generateMarkings(
  breedGeneticProfile = null,
  colorName = null,
  rng = Math.random,
  colorGenotype = null,
  founderSex,
  breedName,
  parents,
) {
  const markingBias = breedGeneticProfile?.markingBias ?? null;
  const advancedBias = breedGeneticProfile?.advancedMarkingsBias ?? null;
  const modifierPrevalence = breedGeneticProfile?.booleanModifiersPrevalence ?? null;
  // Equoria-lvdh1: every roll is that of the horse without W34 and W35; their white is added last.
  const whiteLevel = whiteEnhancementLevel(withoutMildWhite(colorGenotype));

  const markings = {
    faceMarking: generateFaceMarking(markingBias, rng, whiteLevel, founderSex),
    legMarkings: generateLegMarkings(markingBias, rng, whiteLevel, founderSex),
    advancedMarkings: {
      ...generateAdvancedMarkings(advancedBias, rng, carriesAppaloosaGene(colorGenotype)),
      // Equoria-a5x2w: W20/W20 body white, from the genes; no roll is drawn.
      bodyWhitePresent: hasW20BodyWhite(colorGenotype),
    },
    modifiers: generateBooleanModifiers(modifierPrevalence, colorName, rng),
  };
  const finished = withSparseManeTail(markings, breedName, rng, parents); // Equoria-41k97: drawn last
  return addMildWhite(finished, {
    breedGeneticProfile,
    colorGenotype,
    colorName,
    sex: founderSex,
    legLimitSex: founderSex,
    rng,
  });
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
 * The white of the foal's own W34 or W35 is not in it: finishFoalMarkings (foalMarkings.mjs) adds that.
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
  const ownGenes = withoutMildWhite(colorGenotype);
  // If both parents have no markings, fall back to fresh random generation
  if (!sireMarkings && !damMarkings) {
    const fresh = generateMarkings(breedGeneticProfile, colorName, rng, ownGenes);
    return withSparseManeTail(fresh, breedName, rng, [sireMarkings, damMarkings]);
  }
  const hasAppaloosaGene = carriesAppaloosaGene(colorGenotype);
  // Equoria-a5x2w: a parent's marking carries that parent's W20 white. The foal
  // takes the parent's marking moved by the difference in W20 white, so W20
  // white is neither lost nor stacked generation after generation.
  const whiteLevel = whiteEnhancementLevel(ownGenes);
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

  // Applied after the loop, so every roll is still drawn and later seeded values do not shift.
  const limitedLegMarkings = limitMarkedLegs(legMarkings, markingBias);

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

  // Equoria-enm04 (Q-DESK-1315 A): one roll, drawn last; the parents' looks set its chance
  return withSparseManeTail(
    { faceMarking, legMarkings: limitedLegMarkings, advancedMarkings, modifiers },
    breedName,
    rng,
    [sireMarkings, damMarkings],
  );
}
