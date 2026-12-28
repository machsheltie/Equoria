/**
 * The per-breed checks of the 20 breeds of Equoria-0nmvf, shared by breedWhitePatternsCoatColorsGroupA to GroupD. The
 * breeds do not depend on each other, so each file takes five and the test workers share them.
 *
 * W20 adds white to the markings and changes no coat name (Q-DESK-534 A), so no coat share of a breed moves for it.
 * Shares are hard-coded, never read from the seed. A tolerance is 4.2 sampling deviations of its own share.
 */
import { describe, it, expect } from '@jest/globals';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import {
  appaloosaMinimalNames,
  appaloosaPatternNames,
  calculateBreedPhenotype,
  calculatePhenotype,
} from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { foalPairs, misses, readBreed, rollMarkings, runStream } from './coatStreamSuite.mjs';
import { whitePatternContract, whitePatternSeedState } from './breedWhitePatternsContract.mjs';

const rolls = 100000;
const markingRolls = 20000;
const markingCap = 1.5;
const nameDraws = 20000;
const dominantWhite = 'W_DominantWhite';
/** Another white gene adds a step of its own to W20, so the marking check rolls horses without one. */
const noOtherWhite = {
  TO_Tobiano: { 'to/to': 1 },
  O_FrameOvero: { 'n/n': 1 },
  SB1_Sabino1: { 'n/n': 1 },
  SW_SplashWhite: { 'n/n': 1 },
};
/** Percent of horses without W20: [bare face, white on the front left leg]. */
export const plainMarkings = {
  Adaev: [30, 40],
  'American Miniature Horse': [22, 50],
  Andalusian: [50, 25],
  Appaloosa: [20, 55],
  'Chincoteague pony': [55, 25],
  'Connemara pony': [50, 25],
  'Dutch Warmblood': [25, 50],
  Freiberger: [35, 45],
  'Gypsy horse': [55, 25],
  'Kazakh Horse': [52, 25],
  Knabstrupper: [32, 45],
  Kustanai: [42, 30],
  'Kyrgyz Horse': [52, 25],
  Lusitano: [40, 30],
  'Menorquín horse': [60, 8],
  'New Altai': [55, 20],
  Oldenburger: [35, 35],
  Percheron: [55, 20],
  'Selle Français': [35, 35],
  Thoroughbred: [35, 35],
};
/** The breeds of the 20 that have leopard complex horses. */
const leopardBreeds = ['American Miniature Horse', 'Appaloosa', 'Knabstrupper'];

/** Five breeds for each test file. */
export const whitePatternGroups = {
  A: ['Adaev', 'American Miniature Horse', 'Andalusian', 'Kustanai', 'Oldenburger'],
  B: ['Appaloosa', 'Chincoteague pony', 'Connemara pony', 'Kyrgyz Horse', 'Percheron'],
  C: ['Dutch Warmblood', 'Freiberger', 'Knabstrupper', 'Lusitano', 'Selle Français'],
  D: ['Gypsy horse', 'Kazakh Horse', 'Menorquín horse', 'New Altai', 'Thoroughbred'],
};

/** 5,000 new horses without a white gene, and those of them that show a leopard pattern (gray hides it). */
function rollHorses(profile) {
  const rng = seededRng(20281403);
  const horses = Array.from({ length: 5000 }, () => ({
    ...generateGenotype(profile, rng),
    [dominantWhite]: 'w/w',
  }));
  const leopards = new Set(
    horses.filter(horse => horse.LP_LeopardComplex !== 'lp/lp' && horse.G_Gray === 'g/g'),
  );
  return { horses, leopards };
}

export function describeWhitePatternBreeds(group) {
  const breeds = whitePatternGroups[group];
  describe(`the white pattern genes of 20 breeds, group ${group} (Equoria-0nmvf)`, () => {
    it.each(breeds)('%s: the seed allows and weighs each gene as ruled', breed => {
      const { name, profile } = readBreed(breed);
      expect(name).toBe(breed);
      for (const locus of Object.keys(whitePatternContract[breed])) {
        const after = whitePatternSeedState(breed, locus);
        expect([locus, profile.allowedAlleles[locus]]).toEqual([locus, after.pairs]);
        expect([locus, profile.alleleWeights[locus]]).toEqual([locus, after.weights]);
      }
    });

    it.each(breeds)('%s: 1 new horse in 200 carries each new gene', breed => {
      const { genotypes, offList } = runStream(readBreed(breed).profile, {
        rolls,
        seeds: [20281401, 20281402],
      });
      const expected = [
        [`${dominantWhite} W20/w`, 0.5],
        [`${dominantWhite} W20/W20`, 0],
      ];
      if (breed === 'Oldenburger') {
        expected.push([`${dominantWhite} W22/w`, 0.5]);
      }
      if (breed === 'American Miniature Horse') {
        expected.push([`${dominantWhite} W13/w`, 1.25]);
      }
      if (breed === 'Selle Français') {
        expected.push(['TO_Tobiano TO/to', 0.5], ['TO_Tobiano TO/TO', 0]);
      }
      expect(misses(genotypes, expected, rolls, 0.3)).toEqual([]);
      expect(offList).toBe(0);
    });

    it.each(breeds)('%s: W20 changes no coat name and makes no white horse', breed => {
      const { profile } = readBreed(breed);
      const { horses, leopards } = rollHorses(profile);
      const changed = [];
      for (const [i, genotype] of horses.entries()) {
        // The same shade rolls for both: a gray without rolls takes its name from a hash of all its genes (q311).
        const plain = calculateBreedPhenotype(genotype, profile, seededRng(i + 1));
        const carrier = calculateBreedPhenotype(
          { ...genotype, [dominantWhite]: 'W20/w' },
          profile,
          seededRng(i + 1),
        );
        // The name of a leopard horse has its own check below; everything else about it is held here.
        const namePart = leopards.has(genotype) ? { colorName: null, shade: null } : {};
        const seen = [
          { ...plain, ...namePart },
          { ...carrier, ...namePart },
        ];
        if (JSON.stringify(seen[0]) !== JSON.stringify(seen[1]) || carrier.isWhite) {
          changed.push([plain.colorName, carrier.colorName]);
        }
      }
      expect(changed).toEqual([]);
      expect([breed, leopards.size > 0]).toEqual([breed, leopardBreeds.includes(breed)]);
    });

    const leopardHere = breeds.filter(breed => leopardBreeds.includes(breed));
    if (leopardHere.length > 0) {
      /*
       * The game draws the pattern name of a leopard horse from a hash of all its genes, so any change of any gene draws
       * again (Equoria-mgw17). Comparing one draw with one draw therefore says nothing about W20. This check adds a key
       * that is no gene and changes it for every draw, so each horse draws many times: with and without W20 every name of
       * the horse's own pattern list has the same even share, and no name of another list or of a white horse is met.
       */
      it.each(leopardHere)(
        '%s: W20 leaves a leopard horse the same pattern names at the same shares',
        breed => {
          const { profile } = readBreed(breed);
          const leopards = [...rollHorses(profile).leopards];
          const lists = [
            [
              appaloosaPatternNames,
              leopards.filter(horse => horse.PATN1_Pattern1 !== 'patn1/patn1'),
            ],
            [
              appaloosaMinimalNames,
              leopards.filter(horse => horse.PATN1_Pattern1 === 'patn1/patn1'),
            ],
          ];
          for (const [names, horses] of lists) {
            expect(horses.length).toBeGreaterThan(100);
            for (const pair of ['w/w', 'W20/w']) {
              const met = new Map();
              for (let i = 0; i < nameDraws; i++) {
                const genotype = {
                  ...horses[i % horses.length],
                  [dominantWhite]: pair,
                  notAGene: i,
                };
                const { colorName } = calculatePhenotype(genotype);
                met.set(colorName, (met.get(colorName) ?? 0) + 1);
              }
              const even = names.map(name => [name, 100 / names.length]);
              expect([pair, misses(met, even, nameDraws, markingCap)]).toEqual([pair, []]);
              expect([pair, [...met.keys()].sort()]).toEqual([pair, [...names].sort()]);
            }
          }
        },
      );
    }

    it.each(breeds.map(breed => [breed, plainMarkings[breed]]))(
      '%s: one W20 copy squares the chance of a bare face and of a leg without white',
      (breed, [bareFace, whiteLeg]) => {
        const { profile } = readBreed(breed);
        const roll = pair =>
          rollMarkings(
            profile,
            20281404,
            { ...noOtherWhite, [dominantWhite]: { [pair]: 1 } },
            markingRolls,
          );
        const shares = (bare, leg) => [
          ['face none', bare],
          ['front left leg', leg],
        ];
        const withW20 = shares(bareFace ** 2 / 100, 100 - (100 - whiteLeg) ** 2 / 100);
        expect(misses(roll('w/w'), shares(bareFace, whiteLeg), markingRolls, markingCap)).toEqual(
          [],
        );
        expect(misses(roll('W20/w'), withW20, markingRolls, markingCap)).toEqual([]);
      },
    );

    it.each(breeds)('%s: two W20 carriers have foals with no, one or two copies', breed => {
      expect(foalPairs(readBreed(breed).profile, dominantWhite, 'W20/w', 20281405)).toEqual([
        'W20/W20',
        'W20/w',
        'w/w',
      ]);
    });
  });
}
