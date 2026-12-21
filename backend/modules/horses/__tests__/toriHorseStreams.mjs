/**
 * Shared draws of the two Tori horse coat color test files, toriHorseCoatColors.test.mjs and
 * toriHorseShadeStreams.test.mjs (Equoria-3i8kk). Not a test.
 *
 * Draw cost: most of a genotype draw is the generator matching each weighted pair against the breed's allowed lists, so
 * the large streams leave those lists out. The draws are identical as long as every weighted pair is allowed and no
 * list adds a locus: both files check that on the lists (allowedListGaps) and against the seed's own profile
 * (differingDraws).
 */
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { coreLoci, generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const file = new URL('../../../data/breeds/Tori horse.txt', import.meta.url);
export const loadToriSeed = () =>
  parseBreedSourceFile(readFileSync(file, 'utf8'), 'Tori horse.txt');

// The seed's profile with only the named loci replaced.
const forcedProfile = (profile, weights) => ({
  ...profile,
  alleleWeights: { ...profile.alleleWeights, ...weights },
});
export const streamProfile = (profile, weights = {}) => ({
  ...forcedProfile(profile, weights),
  allowedAlleles: {},
});

export const allowedListGaps = (profile, weights = {}) => [
  ...Object.keys(profile.allowedAlleles).filter(locus => !coreLoci.includes(locus)),
  ...Object.entries(forcedProfile(profile, weights).alleleWeights).flatMap(([locus, pairs]) =>
    Object.keys(pairs)
      .filter(pair => !profile.allowedAlleles[locus]?.includes(pair))
      .map(pair => `${locus} ${pair}`),
  ),
];

export const differingDraws = (profile, weights, seed, count) => {
  const listed = forcedProfile(profile, weights);
  const bare = streamProfile(profile, weights);
  const listedRng = seededRng(seed);
  const bareRng = seededRng(seed);
  let differing = 0;
  for (let i = 0; i < count; i++) {
    const expected = JSON.stringify(generateGenotype(listed, listedRng));
    differing += expected === JSON.stringify(generateGenotype(bare, bareRng)) ? 0 : 1;
  }
  return differing;
};

// Splash White is left out: it is expected, and checked horse by horse against the genotype.
const patternFlags = [
  'isGrey',
  'isRoan',
  'isWhite',
  'hasFrameOvero',
  'hasSabino',
  'isBrindle',
  'hasTobiano',
  'isAppaloosa',
];
export const newPatternTally = () => ({
  flags: new Set(),
  carriers: 0,
  homozygous: 0,
  splashMismatches: 0,
});
export const notePatterns = (tally, genotype, phenotype) => {
  const copies = genotype.SW_SplashWhite.split('/').filter(allele => allele === 'SW1').length;
  tally.carriers += copies > 0 ? 1 : 0;
  tally.homozygous += copies > 1 ? 1 : 0;
  tally.splashMismatches += phenotype.hasSplash === copies > 0 ? 0 : 1;
  for (const flag of patternFlags) {
    if (phenotype[flag]) {
      tally.flags.add(flag);
    }
  }
};

export const countName = (counts, name) => counts.set(name, (counts.get(name) ?? 0) + 1);

export const rollStream = ({ profile, weights, rolls, seed, counts, tally, onHorse }) => {
  const drawn = streamProfile(profile, weights);
  const rng = seededRng(seed);
  const phenotypeRng = seededRng(seed + 1);
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(drawn, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
    countName(counts, phenotype.colorName);
    notePatterns(tally, genotype, phenotype);
    onHorse?.(genotype);
  }
};

// Checks are [label, target percent, tolerance in points].
export const misses = (checks, measure) =>
  checks
    .map(([label, target, tolerance]) => ({ label, target, value: measure(label), tolerance }))
    .filter(({ target, value, tolerance }) => !(Math.abs(value - target) <= tolerance));
export const sdOfShare = (share, rolls) =>
  Math.sqrt(((share / 100) * (1 - share / 100)) / rolls) * 100;
