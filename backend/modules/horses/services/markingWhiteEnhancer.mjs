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
 * words are recorded (q409: no invented masks). W20/W20 body white is read from
 * the genes (hasW20BodyWhite) and recorded as advancedMarkings.bodyWhitePresent,
 * which the horse page shows with the other markings (owner Q-DESK-534 A,
 * 2026-12-08: a sabino-like look). Every new horse has the key, so its presence
 * tells nothing (q72, q164); its value is the white a player sees.
 * The step sizes are a game approximation of that research, not measured
 * per-copy effects.
 */

import { dominantWhiteName, mildWhiteCopies, whiteEnhancerCopies } from './coatColorNaming.mjs';

/** Face markings from least to most white ('none' is never stepped). */
export const faceMarkingLadder = Object.freeze(['snip', 'star', 'strip', 'blaze']);

/** Leg markings from least to most white ('none' is never stepped). */
export const legMarkingLadder = Object.freeze(['coronet', 'pastern', 'sock', 'stocking']);

/**
 * Whether a colour genotype carries a white-pattern gene: tobiano, frame overo,
 * sabino1, any splash, or a strong dominant-white (W) allele. W20 and the mild W34
 * and W35 are none: they count by their copies (whiteEnhancementLevel).
 *
 * @param {Object} colorGenotype
 * @returns {boolean}
 */
export function carriesWhitePatternGene(colorGenotype) {
  const has = (locus, allele) =>
    typeof colorGenotype[locus] === 'string' && colorGenotype[locus].split('/').includes(allele);
  const splash = colorGenotype.SW_SplashWhite;
  return (
    has('TO_Tobiano', 'TO') ||
    has('O_FrameOvero', 'O') ||
    has('SB1_Sabino1', 'SB1') ||
    (typeof splash === 'string' && splash !== 'n/n') ||
    dominantWhiteName(colorGenotype.W_DominantWhite) !== null
  );
}

/**
 * How many steps of extra white a horse has. From W20: 0 without it, else one per
 * W20 copy plus one when another white gene is present (W20 adds to the other
 * white genes; Brooks et al. 2020, Anim Genet 51:707; Haase et al. 2013, PLoS
 * ONE 8:e75071: white-spotting loci act additively). Each mild copy (W34, W35) is one
 * step as well (Q-DESK-1273 A), and is not also W20's "another white gene". 0..3.
 *
 * @param {Object|null} colorGenotype
 * @returns {number}
 */
export function whiteEnhancementLevel(colorGenotype) {
  if (!colorGenotype || typeof colorGenotype !== 'object' || Array.isArray(colorGenotype)) {
    return 0;
  }
  const w20 = whiteEnhancerCopies(colorGenotype.W_DominantWhite);
  const besideW20 = w20 > 0 && carriesWhitePatternGene(colorGenotype) ? 1 : 0;
  return w20 + mildWhiteCopies(colorGenotype.W_DominantWhite) + besideW20;
}

/**
 * Whether any ladder face or leg marking sits below `level` steps. A horse the
 * engine makes after the W20 ruling never has one: a fresh roll is stepped by
 * its own level, and an inherited marking is the parent's (never below the
 * parent's level) moved by the difference in level.
 *
 * @param {Object} phenotype
 * @param {number} level
 * @returns {boolean}
 */
function hasMarkingBelowLevel(phenotype, level) {
  const below = (marking, ladder) => {
    const index = ladder.indexOf(marking);
    return index !== -1 && index < level;
  };
  if (below(phenotype.faceMarking, faceMarkingLadder)) {
    return true;
  }
  const legs = phenotype.legMarkings;
  return (
    !!legs &&
    typeof legs === 'object' &&
    !Array.isArray(legs) &&
    Object.values(legs).some(marking => below(marking, legMarkingLadder))
  );
}

/**
 * Whether a stored W20 horse still has the phenotype the engine gave it before
 * the owner's W20 ruling (2026-12-07): its markings carry none of W20's white.
 * Read from the stored name and markings, so no genotype flag has to be kept in
 * the player-visible phenotype (q72, q164: genotypes are seen only through the
 * vet's Genetic Testing).
 *   - W20/w and W20/W20: every engine before the ruling named them white
 *     (isWhite); today they are never white.
 *   - W20 with another W allele: q315 named it 'Compound Dominant White', which
 *     today needs two other W alleles. The first engine named every W horse
 *     'Dominant White', and rename-coat-colors.mjs run after the ruling renames
 *     that to today's name ('Dominant White' or 'Dominant White Sabino'), the
 *     same name a horse made after the ruling has (review 2 N1). Those two are
 *     told apart by the markings: after the ruling a face or leg marking is
 *     never below the horse's W20 level. A pre-ruling horse whose markings all
 *     happen to sit at or above that level reads as made after the ruling.
 *
 * @param {Object|null} phenotype - horses.phenotype
 * @param {Object|null} colorGenotype - horses.colorGenotype
 * @returns {boolean}
 */
export function hasPreW20WhiteName(phenotype, colorGenotype) {
  if (
    !phenotype ||
    typeof phenotype !== 'object' ||
    !colorGenotype ||
    typeof colorGenotype !== 'object' ||
    Array.isArray(colorGenotype)
  ) {
    return false;
  }
  if (whiteEnhancerCopies(colorGenotype.W_DominantWhite) === 0) {
    return false;
  }
  const currentName = dominantWhiteName(colorGenotype.W_DominantWhite);
  if (currentName === null) {
    return phenotype.isWhite === true;
  }
  if (phenotype.colorName === 'Compound Dominant White') {
    return true;
  }
  return (
    (phenotype.colorName === 'Dominant White' || phenotype.colorName === currentName) &&
    hasMarkingBelowLevel(phenotype, whiteEnhancementLevel(colorGenotype))
  );
}

/**
 * A parent's W20 white level, read from the parent's own genotype, so an
 * inherited marking is the parent's own marking without the parent's W20
 * white. A parent still stored with its pre-ruling white name has no W20
 * white in its markings and reads 0.
 *
 * @param {Object|null} phenotype - the parent's horses.phenotype
 * @param {Object|null} colorGenotype - the parent's horses.colorGenotype
 * @returns {number}
 */
export function parentWhiteEnhancementLevel(phenotype, colorGenotype) {
  if (hasPreW20WhiteName(phenotype, colorGenotype)) {
    return 0;
  }
  return whiteEnhancementLevel(colorGenotype);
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
 * own genes, never inherited from a parent's markings. markingGenerationService
 * records it as advancedMarkings.bodyWhitePresent, so a W20/W20 horse always
 * shows white, even with a bare face and legs (Codex review of 352b6e560).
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
