/**
 * markingWhiteEnhancer.mjs (Equoria-a5x2w)
 *
 * W20 white for the marking generator. Owner ruling 2026-12-07 (Q-DESK-534):
 * W20 adds white, it does not make a white horse. Real horses: W20 (KIT
 * p.Arg682His) has "a very subtle white-increasing effect" (Hauswirth et al.
 * 2013, Anim Genet 44:763), adds face, leg and body white (Negro et al. 2017,
 * Anim Genet 48:349; Brooks et al. 2020, Anim Genet 51:707), and white-spotting
 * loci act additively (Haase et al. 2013, PLoS ONE 8:e75071; Brooks 2020).
 * markingGenerationService.mjs applies these steps; only the existing marking
 * words and a body-white presence flag are recorded (q409: no invented masks).
 * The step sizes are a game approximation of that research, not measured
 * per-copy effects.
 */

import {
  dominantWhiteAlleles,
  whiteEnhancerAllele,
  whiteEnhancerCopies,
} from './coatColorNaming.mjs';

/** Face markings from least to most white ('none' is never stepped). */
export const faceMarkingLadder = Object.freeze(['snip', 'star', 'strip', 'blaze']);

/** Leg markings from least to most white ('none' is never stepped). */
export const legMarkingLadder = Object.freeze(['coronet', 'pastern', 'sock', 'stocking']);

/**
 * Whether a colour genotype carries a white gene besides W20: tobiano, frame
 * overo, sabino1, any splash, or another dominant-white (W) allele.
 *
 * @param {Object} colorGenotype
 * @returns {boolean}
 */
function carriesOtherWhiteGene(colorGenotype) {
  const has = (locus, allele) =>
    typeof colorGenotype[locus] === 'string' && colorGenotype[locus].split('/').includes(allele);
  const splash = colorGenotype.SW_SplashWhite;
  return (
    has('TO_Tobiano', 'TO') ||
    has('O_FrameOvero', 'O') ||
    has('SB1_Sabino1', 'SB1') ||
    (typeof splash === 'string' && splash !== 'n/n') ||
    dominantWhiteAlleles(colorGenotype.W_DominantWhite).some(
      allele => allele !== whiteEnhancerAllele,
    )
  );
}

/**
 * How many steps of extra white W20 gives a horse: 0 without W20, else one per
 * W20 copy plus one when another white gene is present (W20 adds to the other
 * white genes; Brooks et al. 2020, Anim Genet 51:707; Haase et al. 2013, PLoS
 * ONE 8:e75071: white-spotting loci act additively). 0..3.
 *
 * @param {Object|null} colorGenotype
 * @returns {number}
 */
export function whiteEnhancementLevel(colorGenotype) {
  if (!colorGenotype || typeof colorGenotype !== 'object' || Array.isArray(colorGenotype)) {
    return 0;
  }
  const w20 = whiteEnhancerCopies(colorGenotype.W_DominantWhite);
  if (w20 === 0) {
    return 0;
  }
  return w20 + (carriesOtherWhiteGene(colorGenotype) ? 1 : 0);
}

/**
 * The same level read from a stored phenotype (a parent's), so an inherited
 * marking is the parent's own marking without the parent's W20 white. Pre-W20
 * phenotypes carry no hasWhiteEnhancer and read 0.
 *
 * @param {Object|null} phenotype
 * @returns {number}
 */
export function whiteEnhancementLevelOfPhenotype(phenotype) {
  if (!phenotype || phenotype.hasWhiteEnhancer !== true) {
    return 0;
  }
  const w20 = phenotype.advancedMarkings?.bodyWhitePresent === true ? 2 : 1;
  const otherWhite =
    phenotype.hasTobiano === true ||
    phenotype.hasFrameOvero === true ||
    phenotype.hasSabino === true ||
    phenotype.hasSplash === true ||
    phenotype.isWhite === true;
  return w20 + (otherWhite ? 1 : 0);
}

/**
 * Move a marking `steps` along its ladder (negative = less white), staying on
 * the ladder. 'none' and unknown words are left alone.
 *
 * @param {string} marking
 * @param {readonly string[]} ladder
 * @param {number} steps
 * @returns {string}
 */
export function stepMarking(marking, ladder, steps) {
  const index = ladder.indexOf(marking);
  if (index === -1 || steps === 0) {
    return marking;
  }
  return ladder[Math.max(0, Math.min(ladder.length - 1, index + steps))];
}

/**
 * A chance of some white raised by `level` steps: the chance of none is
 * raised to the power 1 + level (each step is another independent chance).
 *
 * @param {number} probability
 * @param {number} level
 * @returns {number}
 */
export function enhancedChance(probability, level) {
  if (level <= 0) {
    return probability;
  }
  const none = Math.min(1, Math.max(0, 1 - probability));
  return 1 - none ** (1 + level);
}

/**
 * Face weights with the 'none' share lowered as enhancedChance lowers it.
 *
 * @param {Object} faceWeights
 * @param {number} level
 * @returns {Object}
 */
export function enhancedFaceWeights(faceWeights, level) {
  if (level <= 0 || !faceWeights || typeof faceWeights !== 'object') {
    return faceWeights;
  }
  const none = Math.max(0, faceWeights.none ?? 0);
  const rest = Object.entries(faceWeights)
    .filter(([key]) => key !== 'none')
    .reduce((sum, [, weight]) => sum + Math.max(0, weight), 0);
  if (none <= 0 || rest <= 0) {
    return faceWeights;
  }
  const noneShare = 1 - enhancedChance(rest / (none + rest), level);
  return { ...faceWeights, none: (rest * noneShare) / (1 - noneShare) };
}

/**
 * Two W20 copies give a sabino-like body white (belly, flanks, chin) on top of
 * the face and leg white (owner 2026-12-07; VGL and Brooks et al. 2020: W20/W20
 * horses carry more white, some with white spotting). Read from the horse's
 * own genes, never inherited from a parent's markings.
 *
 * @param {Object|null} colorGenotype
 * @returns {boolean}
 */
export function hasW20BodyWhite(colorGenotype) {
  return (
    !!colorGenotype &&
    typeof colorGenotype === 'object' &&
    !Array.isArray(colorGenotype) &&
    whiteEnhancerCopies(colorGenotype.W_DominantWhite) === 2
  );
}
