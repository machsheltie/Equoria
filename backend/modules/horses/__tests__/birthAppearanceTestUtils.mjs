/**
 * Newborns for the birthAppearance tests (Equoria-8xxnf.20): the real breed files,
 * seeded random sources, and a horse row with the seven fields a parent is read by.
 */

import { foalBirthAppearance, foundBirthAppearance } from '../services/birthAppearance.mjs';
import { buildAppearanceGenomeRecord } from '../services/appearanceGenomeRecord.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { loadBreedSourceProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';

export const profiles = await loadBreedSourceProfiles();
const breedNames = [...profiles.keys()];

/** A stable whole number for a breed, as its row id. */
export const breedIdOf = breedName => breedNames.indexOf(breedName) + 1;

/** A seeded random source that counts its draws. */
export function countedRng(seed) {
  const source = seededRng(seed);
  const rng = () => {
    rng.draws += 1;
    return source();
  };
  rng.draws = 0;
  return rng;
}

/** A seeded random source that throws on the draws `breaksOn` names, counted from 1. */
export function breakingRng(seed, breaksOn) {
  const source = seededRng(seed);
  let draws = 0;
  return () => {
    draws += 1;
    if (breaksOn(draws)) {
      throw new Error('the random source broke at E/e');
    }
    return source();
  };
}

/** Everything a founder needs; `changes` replaces parts of it. */
export function founderInput(breedName, sex, seed, changes = {}) {
  return {
    breedName,
    breedGeneticProfile: profiles.get(breedName),
    sex,
    rng: seededRng(seed),
    hiddenRng: seededRng(seed + 0x10000),
    ...changes,
  };
}

/** The row a birth is saved as. */
export const rowOf = (birth, { id, sex, breedName }) => ({
  id,
  sex,
  breedId: breedIdOf(breedName),
  colorGenotype: birth.colorGenotype,
  phenotype: birth.phenotype,
  appearanceGenome: birth.appearanceGenome,
  appearanceTendencies: birth.appearanceTendencies,
});

/** A founder pair as rows, made by the function under test. */
export function founderPair(breedName, seed) {
  const [sire, dam] = ['Stallion', 'Mare'].map((sex, i) =>
    rowOf(foundBirthAppearance(founderInput(breedName, sex, seed + i)), {
      id: seed * 2 + i + 1,
      sex,
      breedName,
    }),
  );
  return { sire, dam };
}

/** The sex of the foal born from this seed. Its row must say the same, or its hidden record counts as out of date. */
export const foalSexOf = seed => (seed % 2 === 0 ? 'Filly' : 'Colt');

/** Everything a foal of these parents needs; `changes` replaces parts of it. */
export function foalInput(breedName, { sire, dam }, seed, changes = {}) {
  return {
    sire,
    dam,
    breedId: breedIdOf(breedName),
    breedName,
    breedGeneticProfile: profiles.get(breedName),
    sex: foalSexOf(seed),
    relatedness: { sireInbreeding: 0, damInbreeding: 0 },
    rng: seededRng(seed),
    hiddenRng: seededRng(seed + 0x10000),
    ...changes,
  };
}

/** `count` foals of one pair, each from its own seeds. */
export const foalsOf = (breedName, pair, count, seed, changes = {}) =>
  Array.from({ length: count }, (_, i) =>
    foalBirthAppearance(foalInput(breedName, pair, seed + i, changes)),
  );

const onlyBaseGenes = {
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  TO_Tobiano: 'to/to',
  SB1_Sabino1: 'n/n',
  O_FrameOvero: 'n/n',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
};
/** The row as an older horse with these genes: which copy of a chromosome holds which is not known. */
export function olderHorse(row, genes) {
  const colorGenotype = { ...row.colorGenotype, ...onlyBaseGenes, ...genes };
  return {
    ...row,
    colorGenotype,
    appearanceGenome: buildAppearanceGenomeRecord(colorGenotype, row.sex),
  };
}
