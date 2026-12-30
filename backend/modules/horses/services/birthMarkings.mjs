/**
 * birthMarkings.mjs
 *
 * A newborn's marking words and its hidden white, made together (Equoria-8xxnf.38), so
 * the words a horse shows are always the words its stored mask reads as:
 *
 *   - a founder rolls today's markings from its breed, and its hidden white is fitted to
 *     those words;
 *   - a foal takes its face and legs from its parents' hidden white (Q-DESK-590,
 *     Q-DESK-591). Everything else keeps today's rules: bloody shoulder, snowflake,
 *     frost, body white, sooty, flaxen, pangare, rabicano, and the sparse mane and
 *     tail, inherited from what the parents show (Q-DESK-1315 A).
 *
 * The hidden white knows no breed limits, so a foal's words are then held to the marks its
 * breed has (Q-DESK-1143 A, see reachableWords), to its breed's white legs and to the face
 * white its sex may have (Q-DESK-964 A). When that changes a word, the hidden white is
 * built again for the limited words. Every such build keeps the inherited part of the first,
 * free one, so a breed's limits never touch what a foal passes on (Equoria-nh9na).
 *
 * When a foal's hidden white cannot be built (a parent has none yet, or the second build
 * fails), the foal shows today's inherited face and legs under the same limits. After a
 * failed second build its hidden white is tried once more for those words; a block that
 * could not be built says why. The markings backfill finishes a block that only waited for a parent.
 *
 * `rng` makes exactly the live game's draws, in its order; every hidden draw comes from
 * `hiddenRng`. The words are today's words (Q-DESK-1123 A).
 *
 * Dark until the genetics cutover (Q-GEN-CUTOVER). Pure: no database access.
 */

import {
  buildFoundationOrdinaryWhite,
  buildInheritedOrdinaryWhite,
  ordinaryWhiteLabelsOf,
} from './appearanceMarkingRecord.mjs';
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

/**
 * A founder's markings and the hidden white fitted to them.
 *
 * @param {{ breedName?: string, breedGeneticProfile: object|null, colorName: string|null,
 *   colorGenotype: object|null, sex: string, rng: () => number, hiddenRng: () => number }} input
 * @returns {{ markings: object, ordinaryWhite: object, development: object|null }}
 */
export function founderBirthMarkings({
  breedName,
  breedGeneticProfile,
  colorName,
  colorGenotype,
  sex,
  rng,
  hiddenRng,
}) {
  const rolled = generateMarkings(
    breedGeneticProfile,
    colorName,
    rng,
    colorGenotype,
    sex,
    breedName,
  );
  const markings = limitFaceToSex(rolled, breedGeneticProfile, sex);
  const white = buildFoundationOrdinaryWhite({
    markingBias: breedGeneticProfile?.markingBias,
    colorGenotype,
    liveMarkings: markings,
    rng: hiddenRng,
  });
  return { markings, ...white };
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
export function foalBirthMarkings({
  sire,
  dam,
  breedId,
  breedName,
  breedGeneticProfile,
  colorName,
  colorGenotype,
  sex,
  relatedness,
  rng,
  hiddenRng,
}) {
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

  const build = (liveMarkings, options) =>
    buildInheritedOrdinaryWhite({
      sireBlock: sire.ordinaryWhite,
      damBlock: dam.ordinaryWhite,
      colorGenotype,
      liveMarkings,
      rng: hiddenRng,
      relatedness,
      ...options,
    });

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
