/**
 * Equoria-nh9na: the four builders of a horse's hidden face and leg white, called the
 * same way, for the splashed white tests. Real code, seeded random sources, no database.
 */

import { expect } from '@jest/globals';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import {
  buildFoundationOrdinaryWhite,
  buildInheritedOrdinaryWhite,
  buildLateInheritedOrdinaryWhite,
  buildLegacySeedOrdinaryWhite,
  ordinaryWhiteLabelsOf,
} from '../services/appearanceMarkingRecord.mjs';

export const legNames = ['frontLeft', 'frontRight', 'hindLeft', 'hindRight'];
export const regions = ['face', ...legNames];

export const showing = (faceMarking, legWords) => ({
  faceMarking,
  legMarkings: Object.fromEntries(legNames.map((leg, i) => [leg, legWords[i]])),
});
export const plainMarks = showing('none', ['none', 'none', 'none', 'none']);
export const whiteMarks = showing('blaze', ['stocking', 'none', 'sock', 'coronet']);

/** Genes with this splash pair (none when undefined), beside any others. */
export const withSplash = (pair, others = {}) => ({
  ...others,
  ...(pair && { SW_SplashWhite: pair }),
});

/** The words saved masks read as, in the shape of the markings. */
export function wordsOf(development) {
  const { face, legs } = ordinaryWhiteLabelsOf(development);
  return showing(
    face.legacyTerm,
    legNames.map(leg => legs[leg].legacyTerm),
  );
}

/** Two failed blocks are equal too, so every block that is compared goes through here. */
export function usable(built) {
  expect(built.ordinaryWhite.status).toBe('current');
  expect(built.ordinaryWhite.problems).toEqual([]);
  expect(built.development).not.toBeNull();
  return built;
}

const storeHorse = ({ seed, colorGenotype, marks, rng = seededRng(seed) }) =>
  buildFoundationOrdinaryWhite({ colorGenotype, liveMarkings: marks, rng });

/** An ordinary pair of parents without splash: one plain, one with white marks. */
const mates = [
  usable(storeHorse({ seed: 9001, colorGenotype: {}, marks: plainMarks })),
  usable(storeHorse({ seed: 9002, colorGenotype: {}, marks: whiteMarks })),
].map(({ ordinaryWhite }) => ordinaryWhite);

/**
 * Each builder takes `{ seed, colorGenotype, marks }`: the same seed gives the same random
 * numbers, and `marks` are the words to fit (none: a free draw). Foals also take
 * `parents`, two hidden white blocks; the first two take their own `rng`.
 */
export const builders = {
  storeHorse,
  foal: ({ seed, colorGenotype, marks, parents = mates, rng = seededRng(seed) }) =>
    buildInheritedOrdinaryWhite({
      sireBlock: parents[0],
      damBlock: parents[1],
      colorGenotype,
      liveMarkings: marks,
      rng,
    }),
  lateFoal: ({ seed, colorGenotype, marks, parents = mates }) =>
    buildLateInheritedOrdinaryWhite({
      horseId: seed,
      sireBlock: parents[0],
      damBlock: parents[1],
      colorGenotype,
      liveMarkings: marks,
    }),
  oldHorse: ({ seed, colorGenotype, marks }) =>
    buildLegacySeedOrdinaryWhite({ horseId: seed, colorGenotype, phenotype: marks }),
};

/** The builders that can also draw freely (an old horse always has marks). */
export const freeBuilders = ['storeHorse', 'foal', 'lateFoal'];

export const listedSeeds = (count, start = 100) =>
  Array.from({ length: count }, (_, i) => start + i);
