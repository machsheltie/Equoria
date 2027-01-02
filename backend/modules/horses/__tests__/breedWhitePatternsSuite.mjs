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
  calculateBreedPhenotype,
  calculatePhenotype,
} from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { foalPairs, misses, readBreed, rollMarkings, runStream } from './coatStreamSuite.mjs';
import {
  whitePatternContract,
  whitePatternPartFour,
  whitePatternSeedState,
} from './breedWhitePatternsContract.mjs';
import { leopardGroup } from './leopardSpellings.mjs';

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

/** The scattered patterns, open to one copy and to two: Varnish Roan takes half of their share, the other six a twelfth. */
const scattered = percent => [
  ['Varnish Roan', percent / 2],
  ...[
    'Light Snowflake Leopard',
    'Moderate Snowflake Leopard',
    'Heavy Snowflake Leopard',
    'Light Frost Roan Varnish',
    'Moderate Frost Roan Varnish',
    'Heavy Frost Roan Varnish',
  ].map(name => [name, percent / 12]),
];
/**
 * Percent of new horses by copies of LP and by PATN1 (owner ruling Q-DESK-1252). Equoria-yew2m, the LP dosage plan Codex
 * approved on 2026-12-29 (D1; it authorises the numbers of two copies without PATN1). Old contract: 25, 70 and 5. New:
 * 35, 60 and 5, as for one copy: only PATN1 moves the amount of white.
 */
// Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30; it authorises this change). Old contract: Leopard alone had the
// last share of one copy. New: three names divide it 70, 25 and 5, and together they still have all of it.
const dividedLeopard = percent => [
  ['Leopard', percent * 0.7],
  ['Near Leopard', percent * 0.25],
  ['Peacock Leopard', percent * 0.05],
];
const oneCopyGroups = [
  ['LP/lp', false, [...scattered(35), ['Blanket', 60], ...dividedLeopard(5)]],
  ['LP/lp', true, [...scattered(5), ['Blanket', 15], ...dividedLeopard(80)]],
];
const twoCopyGroups = [
  ['LP/LP', false, [...scattered(35), ['Snowcap', 60], ['Fewspot Leopard', 5]]],
  ['LP/LP', true, [...scattered(5), ['Snowcap', 15], ['Fewspot Leopard', 80]]],
];
/**
 * Owner ruling 2026-12-30 (chat-1230-no-foal-only-colors, Equoria-qjrqr), which authorises this change. Old contract: no
 * new American Miniature Horse had two copies. New: a few have, as in the other two breeds.
 */
const leopardGroups = {
  'American Miniature Horse': [...oneCopyGroups, ...twoCopyGroups],
  Appaloosa: [...oneCopyGroups, ...twoCopyGroups],
  Knabstrupper: [...oneCopyGroups, ...twoCopyGroups],
};

/** Five breeds for each test file. */
export const whitePatternGroups = {
  A: ['Adaev', 'American Miniature Horse', 'Andalusian', 'Kustanai', 'Oldenburger'],
  B: ['Appaloosa', 'Chincoteague pony', 'Connemara pony', 'Kyrgyz Horse', 'Percheron'],
  C: ['Dutch Warmblood', 'Freiberger', 'Knabstrupper', 'Lusitano', 'Selle Français'],
  D: ['Gypsy horse', 'Kazakh Horse', 'Menorquín horse', 'New Altai', 'Thoroughbred'],
};

/** Horses with two leopard copies are too few among 5,000 of this breed to check their names, so more are added. */
const addedTwoCopyHorses = { 'American Miniature Horse': 400 };

/** 5,000 new horses without a white gene, and those of them that show a leopard pattern (gray hides it). */
function rollHorses(profile, breed) {
  const rng = seededRng(20281403);
  const newHorse = () => ({ ...generateGenotype(profile, rng), [dominantWhite]: 'w/w' });
  const horses = Array.from({ length: 5000 }, newHorse);
  for (let i = 0; i < (addedTwoCopyHorses[breed] ?? 0); i++) {
    horses.push({ ...newHorse(), LP_LeopardComplex: 'LP/LP' });
  }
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
      // Old contract: no new horse has two copies. A breed of part four sells them (chat-1230-no-foal-only-colors).
      const two = breed in whitePatternPartFour ? 0.1 : 0;
      const expected = [
        [`${dominantWhite} W20/w`, 0.5 - two],
        [`${dominantWhite} W20/W20`, two],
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
      const { horses, leopards } = rollHorses(profile, breed);
      const changed = [];
      for (const [i, genotype] of horses.entries()) {
        // The same rolls for both. A new gray and a new leopard horse draw their names from them (Q-DESK-1252), so W20
        // must leave those names alone as well.
        const plain = calculateBreedPhenotype(genotype, profile, seededRng(i + 1));
        const carrier = calculateBreedPhenotype(
          { ...genotype, [dominantWhite]: 'W20/w' },
          profile,
          seededRng(i + 1),
        );
        if (JSON.stringify(plain) !== JSON.stringify(carrier) || carrier.isWhite) {
          changed.push([plain.colorName, carrier.colorName]);
        }
      }
      expect(changed).toEqual([]);
      expect([breed, leopards.size > 0]).toEqual([breed, leopardBreeds.includes(breed)]);
    });

    const leopardHere = breeds.filter(breed => leopardBreeds.includes(breed));
    if (leopardHere.length > 0) {
      it.each(leopardHere)(
        '%s: W20 leaves a new leopard horse the pattern names of its genes at their shares',
        breed => {
          const { profile } = readBreed(breed);
          const leopards = [...rollHorses(profile, breed).leopards];
          for (const [lp, pattern1, shares] of leopardGroups[breed]) {
            const horses = leopards.filter(
              horse =>
                horse.LP_LeopardComplex === lp &&
                (horse.PATN1_Pattern1 !== 'patn1/patn1') === pattern1,
            );
            expect(horses.length).toBeGreaterThan(100);
            for (const [seed, pair] of ['w/w', 'W20/w'].entries()) {
              const rng = seededRng(20281410 + seed);
              const met = new Map();
              for (let i = 0; i < nameDraws; i++) {
                const genotype = { ...horses[i % horses.length], [dominantWhite]: pair };
                const { colorName } = calculateBreedPhenotype(genotype, profile, rng);
                met.set(colorName, (met.get(colorName) ?? 0) + 1);
              }
              const group = [lp, pattern1, pair];
              expect([...group, misses(met, shares, nameDraws, markingCap)]).toEqual([
                ...group,
                [],
              ]);
              if (lp === 'LP/lp') {
                const together = leopardGroup.reduce((sum, name) => sum + met.get(name), 0);
                const total = [['Leopard group', pattern1 ? 80 : 5]];
                const metTogether = new Map([['Leopard group', together]]);
                expect([...group, misses(metTogether, total, nameDraws, markingCap)]).toEqual([
                  ...group,
                  [],
                ]);
              }
              const names = shares.map(([name]) => name).sort();
              expect([...group, [...met.keys()].sort()]).toEqual([...group, names]);
            }
          }
          // No leopard horse of the breed is outside the groups above.
          const listed = leopardGroups[breed].map(([lp]) => lp);
          expect(leopards.filter(horse => !listed.includes(horse.LP_LeopardComplex))).toEqual([]);
        },
      );

      /*
       * A coat read back without a roll takes the pattern name from a hash of all its genes, so any change of any gene
       * draws again (Equoria-mgw17). No new horse is named this way. Comparing one draw with one draw therefore says nothing about W20. This check adds a key
       * that is no gene and changes it for every draw, so each horse draws many times: with and without W20 every name of
       * the horse's own genes has the same share, and no name of other genes or of a white horse is met.
       *
       * Equoria-yew2m, the LP dosage plan Codex approved on 2026-12-29 under Stacey's directive of that day (enforce the
       * approved matrix in naming); both authorise changing this check. Old contract: each name of a horse's PATN1 list
       * evenly, which gave names of two copies to horses with one. New: the names of its LP copies and PATN1 at the
       * approved shares above. What it protects is the same: W20 changes no coat name (Q-DESK-534 A).
       */
      it.each(leopardHere)(
        '%s: W20 leaves a leopard coat read back without a roll the same names at the same shares',
        breed => {
          const { profile } = readBreed(breed);
          const leopards = [...rollHorses(profile, breed).leopards];
          for (const [lp, pattern1, shares] of leopardGroups[breed]) {
            const horses = leopards.filter(
              horse =>
                horse.LP_LeopardComplex === lp &&
                (horse.PATN1_Pattern1 !== 'patn1/patn1') === pattern1,
            );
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
              const group = [lp, pattern1, pair];
              expect([...group, misses(met, shares, nameDraws, markingCap)]).toEqual([
                ...group,
                [],
              ]);
              if (lp === 'LP/lp') {
                const together = leopardGroup.reduce((sum, name) => sum + met.get(name), 0);
                const total = [['Leopard group', pattern1 ? 80 : 5]];
                const metTogether = new Map([['Leopard group', together]]);
                expect([...group, misses(metTogether, total, nameDraws, markingCap)]).toEqual([
                  ...group,
                  [],
                ]);
              }
              const names = shares.map(([name]) => name).sort();
              expect([...group, [...met.keys()].sort()]).toEqual([...group, names]);
            }
          }
          // No leopard horse of the breed is outside the groups above.
          const listed = leopardGroups[breed].map(([lp]) => lp);
          expect(leopards.filter(horse => !listed.includes(horse.LP_LeopardComplex))).toEqual([]);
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
