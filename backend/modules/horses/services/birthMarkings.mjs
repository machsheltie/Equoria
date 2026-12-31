/**
 * birthMarkings.mjs
 *
 * A newborn's marking words and its hidden white, made together (Equoria-8xxnf.38), so
 * the words a horse shows are always the words its stored mask reads as:
 *
 *   - a founder (any horse without parents) rolls today's markings from its breed, as if it
 *     had no white-pattern gene, and its hidden white is fitted to those words. Then its own
 *     tobiano, frame, sabino, splash and strong white add their white to its face and legs:
 *     a likelihood, never a certainty (Q-DESK-1328, Q-DESK-591);
 *   - a foal takes its face and legs from its parents' hidden white (Q-DESK-590,
 *     Q-DESK-591). Everything else keeps today's rules: bloody shoulder, snowflake,
 *     frost, body white, sooty, flaxen, pangare, rabicano, and the sparse mane and
 *     tail, inherited from what the parents show (Q-DESK-1315 A).
 *
 * The hidden white knows no breed limits, so the words are then held to the marks the
 * breed has (Q-DESK-1143 A, see reachableWords), to its breed's white legs and to the face
 * white its sex may have (Q-DESK-964 A). A foal's forbidden mark is left off; a founder's
 * goes back to the mark it rolled, so a gene never takes white away. When that changes a
 * word, the hidden white is built again for the limited words. Every such build keeps the
 * inherited part of the first one, so a breed's limits never touch what a horse passes on
 * (Equoria-nh9na). A founder whose second build fails shows the marks it rolled.
 *
 * When a foal's hidden white cannot be built (a parent has none yet, or the second build
 * fails), the foal shows today's inherited face and legs under the same limits. After a
 * failed second build its hidden white is tried once more for those words; a block that
 * could not be built says why. The markings backfill finishes a block that only waited for a parent.
 *
 * `rng` makes exactly the live game's draws, in its order; every hidden draw comes from
 * `hiddenRng`. Only a founder with W20 and a white-pattern gene is rolled otherwise than
 * today: that roll counts the pattern gene, and here it shows by itself. The words are
 * today's words (Q-DESK-1123 A).
 *
 * A horse with W34 or W35 is first made as the same horse without them, from the same draws;
 * then their white is put on its words (mildWhite.mjs, Equoria-lvdh1) and its hidden white is
 * built again for them, so it passes on what that other horse passes on.
 *
 * Dark until the genetics cutover (Q-GEN-CUTOVER). Pure: no database access.
 */

import {
  buildFoundationOrdinaryWhite,
  buildInheritedOrdinaryWhite,
  ordinaryWhiteLabelsOf,
} from './appearanceMarkingRecord.mjs';
import { mildWhiteCopies, whiteEnhancerAllele } from './coatColorNaming.mjs';
import {
  faceMarkingDefaults,
  faceMarkingLadder,
  generateMarkings,
  inheritMarkings,
  legMarkingDefaults,
  legMarkingLadder,
  limitFaceToSex,
  limitMarkedLegs,
  parentWhiteEnhancementLevel,
  stepMarking,
  whiteEnhancementLevel,
} from './markingGenerationService.mjs';
import {
  addMildWhite,
  drawMildWhite,
  joinMildWhite,
  withMildWhiteOnBody,
  withoutMildWhite,
} from './mildWhite.mjs';

/**
 * The genes a founder's marks are rolled from: its own without the white-pattern genes. W20
 * stays, because the roll counts it, and a W20 horse with a pattern gene would roll one step
 * more: that gene's white would count twice.
 */
function withoutWhitePatternGenes(colorGenotype) {
  if (!colorGenotype) {
    return colorGenotype;
  }
  const { W_DominantWhite: wPair } = colorGenotype;
  const onlyW20 = allele => (allele === whiteEnhancerAllele ? allele : 'w');
  return {
    ...colorGenotype,
    W_DominantWhite: typeof wPair === 'string' ? wPair.split('/').map(onlyW20).join('/') : wPair,
    TO_Tobiano: undefined,
    O_FrameOvero: undefined,
    SB1_Sabino1: undefined,
    SW_SplashWhite: undefined,
  };
}

/**
 * A founder's marks held to what its breed and sex may have. A mark it may not have goes back
 * to the mark it rolled. Too many white legs for its breed and sex (Q-DESK-701 B): legs that
 * were plain in its roll go plain again, the last leg first; the rolled ones always fit.
 */
function limitFounderWords(shown, rolled, { breedGeneticProfile, colorGenotype, sex }) {
  const markingBias = breedGeneticProfile?.markingBias;
  const reachable = reachableWords(markingBias, colorGenotype, []);
  const face = reachable.face.has(shown.faceMarking) ? shown.faceMarking : rolled.faceMarking;
  const sexKeepsIt =
    limitFaceToSex({ faceMarking: face }, breedGeneticProfile, sex).faceMarking === face;
  const legs = Object.entries(shown.legMarkings).map(([leg, word]) => [
    leg,
    reachable.legs(leg).has(word) ? word : rolled.legMarkings[leg],
  ]);
  const isRolledWhite = ([leg]) => rolled.legMarkings[leg] !== 'none';
  // The legs it rolled come first, so they are never the ones above the limit.
  const rolledFirst = [
    ...legs.filter(isRolledWhite),
    ...legs.filter(entry => !isRolledWhite(entry)),
  ];
  const limited = limitMarkedLegs(Object.fromEntries(rolledFirst), markingBias, sex);
  return {
    faceMarking: sexKeepsIt ? face : rolled.faceMarking,
    legMarkings: Object.fromEntries(legs.map(([leg]) => [leg, limited[leg]])),
  };
}

/**
 * A horse with its mild white put on: `marked` is its finished markings, and its hidden white is
 * built for them with every gene it has. The inherited part stays that of the horse without the
 * genes. When it cannot be built, the horse keeps the hidden white and the marks it had without
 * them, and a mild white that shows is on its body, which no mask holds.
 *
 * @param {{ markings: object, ordinaryWhite: object, development: object|null }} without
 * @param {object} marked
 * @param {(liveMarkings: object, options: object) => object} build - with the horse's own genes
 */
function withMildWhiteBuilt(without, marked, build) {
  const { markings, ...white } = without;
  if (white.ordinaryWhite.status !== 'current' || sameWords(markings, marked)) {
    return { markings: marked, ...white };
  }
  const { breedingValues: keptBreedingValues } = white.ordinaryWhite;
  // These words have the white of every gene in them, so none is left out of the fit.
  const built = build(marked, { keptBreedingValues, leftOutOfFit: [] });
  return built.ordinaryWhite.status === 'current'
    ? { markings: marked, ...built }
    : { markings: withMildWhiteOnBody(markings, marked), ...white };
}

/** The build of a founder's hidden white, for marks and options. */
const founderBuilder =
  ({ breedGeneticProfile, colorGenotype, hiddenRng }) =>
  (liveMarkings, options) =>
    buildFoundationOrdinaryWhite({
      markingBias: breedGeneticProfile?.markingBias,
      colorGenotype,
      liveMarkings,
      rng: hiddenRng,
      ...options,
    });

/**
 * A founder's markings and its hidden white (see the header).
 *
 * @param {{ breedName?: string, breedGeneticProfile: object|null, colorName: string|null,
 *   colorGenotype: object|null, sex: string, rng: () => number, hiddenRng: () => number }} input
 * @returns {{ markings: object, ordinaryWhite: object, development: object|null }}
 */
export function founderBirthMarkings(input) {
  const { colorGenotype, sex, rng } = input;
  const { rolled, ...without } = founderWithoutMildWhite({
    ...input,
    colorGenotype: withoutMildWhite(colorGenotype),
  });
  if (mildWhiteCopies(colorGenotype?.W_DominantWhite) === 0) {
    return without;
  }
  const horse = { ...input, legLimitSex: sex, draws: drawMildWhite(rng) };
  const marked = joinMildWhite(without.markings, addMildWhite(rolled, horse), horse);
  return withMildWhiteBuilt(without, marked, founderBuilder(input));
}

/**
 * A founder without a mild white gene, and the marks it `rolled`. Its marks are rolled and its hidden white is
 * fitted to them without its white-pattern genes, so it passes on what a twin without them
 * passes on; then those genes show.
 */
function founderWithoutMildWhite(input) {
  const { breedName, breedGeneticProfile, colorName, colorGenotype, sex, rng } = input;
  const rolled = limitFaceToSex(
    generateMarkings(
      breedGeneticProfile,
      colorName,
      rng,
      withoutWhitePatternGenes(colorGenotype),
      sex,
      breedName,
    ),
    breedGeneticProfile,
    sex,
  );
  const build = founderBuilder(input);

  const first = build(rolled, { showLeftOutWhite: true });
  if (first.ordinaryWhite.status !== 'current') {
    return { rolled, markings: rolled, ...first };
  }
  const shown = wordsOf(first.development);
  const limited = limitFounderWords(shown, rolled, { breedGeneticProfile, colorGenotype, sex });
  if (sameWords(shown, limited)) {
    return { rolled, markings: { ...rolled, ...shown }, ...first };
  }
  const { breedingValues: keptBreedingValues } = first.ordinaryWhite;
  // The limited words were drawn with every white gene it has, so none is left out of the fit.
  const cut = build(limited, { keptBreedingValues, leftOutOfFit: [] });
  if (cut.ordinaryWhite.status === 'current') {
    return { rolled, markings: { ...rolled, ...limited }, ...cut };
  }
  // One more try, for the marks it rolled; a block that fails again says so.
  return { rolled, markings: rolled, ...build(rolled, { keptBreedingValues }) };
}

/** The face and leg words a mask reads as, in the shape of the live markings. */
function wordsOf(development) {
  const { face, legs } = ordinaryWhiteLabelsOf(development);
  return {
    faceMarking: face.legacyTerm,
    legMarkings: Object.fromEntries(
      Object.entries(legs).map(([leg, label]) => [leg, label.legacyTerm]),
    ),
  };
}

/** Whether a parent is known to be of another breed than the foal. */
const isOfAnotherBreed = (parent, breedId) =>
  Number.isInteger(breedId) && Number.isInteger(parent.breedId) && parent.breedId !== breedId;

/**
 * The marks the live game could give a foal: those its breed's table gives a chance, each
 * also with the foal's own W20 white added a step at a time, so white from a gene it
 * carries is not lost. The live game copies a parent's mark whatever the foal's breed, so a
 * foal with a parent of another breed may also have the marks either parent shows, without
 * the parent's W20 white and with its own. A purebred foal never may (Q-DESK-1143 A).
 *
 * @param {object|null|undefined} markingBias
 * @param {object|null} colorGenotype - the foal's
 * @param {object[]} givers - the parents whose shown marks it may have too
 * @returns {{ face: Set<string>, legs: (leg: string) => Set<string> }}
 */
function reachableWords(markingBias, colorGenotype, givers) {
  const ownWhite = whiteEnhancementLevel(colorGenotype);
  const steps = (word, ladder, parentWhite) =>
    Array.from({ length: ownWhite + 1 }, (_, step) =>
      stepMarking(word, ladder, step - parentWhite),
    );
  const reach = (table, ladder, shownBy) =>
    new Set([
      'none',
      ...Object.keys(table)
        .filter(word => table[word] > 0)
        .flatMap(word => steps(word, ladder, 0)),
      ...givers.flatMap(({ phenotype, colorGenotype: genes }) =>
        steps(shownBy(phenotype), ladder, parentWhiteEnhancementLevel(phenotype, genes)),
      ),
    ]);
  const legChance =
    markingBias?.legsGeneralProbability ?? legMarkingDefaults.legsGeneralProbability;
  const legTable =
    markingBias?.legSpecificProbabilities ?? legMarkingDefaults.legSpecificProbabilities;
  return {
    face: reach(markingBias?.face ?? faceMarkingDefaults, faceMarkingLadder, p => p.faceMarking),
    legs: leg => reach(legChance > 0 ? legTable : {}, legMarkingLadder, p => p.legMarkings?.[leg]),
  };
}

const sameWords = (a, b) =>
  a.faceMarking === b.faceMarking &&
  Object.keys(a.legMarkings).every(leg => a.legMarkings[leg] === b.legMarkings[leg]);

/**
 * A foal's markings and its hidden white. A parent is
 * `{ phenotype, colorGenotype, ordinaryWhite }`, the last its stored hidden white block.
 *
 * As in foalingService.mjs, a foal with a parent that has no markings rolls the live ones
 * from its breed, under the breed's leg limit for its sex (Q-DESK-701 B); a foal of
 * marked parents follows the ordinary limit.
 *
 * `breedId` and each parent's own `breedId` tell a foal with a parent of another breed;
 * without them the foal counts as purebred, the stricter rule.
 *
 * @param {{ sire: object, dam: object, breedId?: number, breedName?: string, breedGeneticProfile: object|null,
 *   colorName: string|null, colorGenotype: object|null, sex: string,
 *   relatedness?: { sireInbreeding?: number, damInbreeding?: number },
 *   rng: () => number, hiddenRng: () => number }} input
 * @returns {{ markings: object, ordinaryWhite: object, development: object|null }}
 */
export function foalBirthMarkings(input) {
  const { sire, dam, colorGenotype, sex, rng } = input;
  const without = foalWithoutMildWhite({
    ...input,
    colorGenotype: withoutMildWhite(colorGenotype),
  });
  if (mildWhiteCopies(colorGenotype?.W_DominantWhite) === 0) {
    return without;
  }
  const legLimitSex = sire.phenotype && dam.phenotype ? undefined : sex;
  const horse = { ...input, legLimitSex, draws: drawMildWhite(rng) };
  return withMildWhiteBuilt(without, addMildWhite(without.markings, horse), foalBuilder(input));
}

/** The build of a foal's hidden white, for marks and options, or for neither (a free draw). */
const foalBuilder =
  ({ sire, dam, colorGenotype, relatedness, hiddenRng }) =>
  (liveMarkings, options) =>
    buildInheritedOrdinaryWhite({
      sireBlock: sire.ordinaryWhite,
      damBlock: dam.ordinaryWhite,
      colorGenotype,
      liveMarkings,
      rng: hiddenRng,
      relatedness,
      ...options,
    });

/** foalBirthMarkings for a foal without a mild white gene. */
function foalWithoutMildWhite(input) {
  const { sire, dam, breedId, breedName, breedGeneticProfile } = input;
  const { colorName, colorGenotype, sex, rng } = input;
  const liveArgs = [breedGeneticProfile, colorName, rng, colorGenotype];
  const inheritsMarkings = Boolean(sire.phenotype && dam.phenotype);
  const legLimitSex = inheritsMarkings ? undefined : sex;
  const rolled = inheritsMarkings
    ? inheritMarkings(
        sire.phenotype,
        dam.phenotype,
        ...liveArgs,
        { sire: sire.colorGenotype, dam: dam.colorGenotype },
        breedName,
      )
    : generateMarkings(...liveArgs, legLimitSex, breedName, [sire.phenotype, dam.phenotype]);

  const markingBias = breedGeneticProfile?.markingBias;
  const isCrossbred = [sire, dam].some(parent => isOfAnotherBreed(parent, breedId));
  const reachable = reachableWords(
    markingBias,
    colorGenotype,
    isCrossbred && inheritsMarkings ? [sire, dam] : [],
  );
  /** Left-out marks first, so they never use up one of the breed's white legs. */
  const limit = words => {
    const legMarkings = Object.fromEntries(
      Object.entries(words.legMarkings).map(([leg, word]) => [
        leg,
        reachable.legs(leg).has(word) ? word : 'none',
      ]),
    );
    const faceMarking = reachable.face.has(words.faceMarking) ? words.faceMarking : 'none';
    return {
      ...limitFaceToSex({ ...words, faceMarking }, breedGeneticProfile, sex),
      legMarkings: limitMarkedLegs(legMarkings, markingBias, legLimitSex),
    };
  };
  const live = limit(rolled);

  const build = foalBuilder(input);
  const free = build();
  if (free.ordinaryWhite.status !== 'current') {
    return { markings: live, ...free };
  }
  const drawn = wordsOf(free.development);
  const limited = limit(drawn);
  const { breedingValues: keptBreedingValues } = free.ordinaryWhite;
  // These words were drawn with every white gene the foal has, so none is left out of the fit.
  const white = sameWords(drawn, limited)
    ? free
    : build(limited, { keptBreedingValues, leftOutOfFit: [] });
  if (white.ordinaryWhite.status === 'current') {
    return { markings: { ...live, ...limited }, ...white };
  }
  // One more try, for the live words it shows now; a block that fails again says so.
  return { markings: live, ...build(live, { keptBreedingValues }) };
}
