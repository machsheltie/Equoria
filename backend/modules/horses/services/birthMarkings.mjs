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
 *     frost, body white, sooty, flaxen, pangare, rabicano, sparse mane and tail.
 *
 * The hidden white knows no breed limits, so a foal's words are then held to its breed's
 * white legs and to the face white its sex may have (Q-DESK-964 A). When that changes a
 * word, the hidden white is built again for the limited words.
 *
 * When a foal's hidden white cannot be built (a parent has none yet, or the second build
 * fails), the foal shows today's inherited face and legs under the same limits, and its
 * block says why. The markings backfill finishes a block that only waited for a parent.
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
  generateMarkings,
  inheritMarkings,
  limitFaceToSex,
  limitMarkedLegs,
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
 * @param {{ sire: object, dam: object, breedName?: string, breedGeneticProfile: object|null,
 *   colorName: string|null, colorGenotype: object|null, sex: string,
 *   relatedness?: { sireInbreeding?: number, damInbreeding?: number },
 *   rng: () => number, hiddenRng: () => number }} input
 * @returns {{ markings: object, ordinaryWhite: object, development: object|null }}
 */
export function foalBirthMarkings({
  sire,
  dam,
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
    : generateMarkings(...liveArgs, legLimitSex, breedName);
  const live = limitFaceToSex(rolled, breedGeneticProfile, sex);

  const build = liveMarkings =>
    buildInheritedOrdinaryWhite({
      sireBlock: sire.ordinaryWhite,
      damBlock: dam.ordinaryWhite,
      colorGenotype,
      liveMarkings,
      rng: hiddenRng,
      relatedness,
    });

  const free = build();
  if (free.ordinaryWhite.status !== 'current') {
    return { markings: live, ...free };
  }
  const drawn = wordsOf(free.development);
  const limited = {
    ...limitFaceToSex(drawn, breedGeneticProfile, sex),
    legMarkings: limitMarkedLegs(drawn.legMarkings, breedGeneticProfile?.markingBias, legLimitSex),
  };
  const white = sameWords(drawn, limited) ? free : build(limited);
  const markings = white.ordinaryWhite.status === 'current' ? { ...live, ...limited } : live;
  return { markings, ...white };
}
