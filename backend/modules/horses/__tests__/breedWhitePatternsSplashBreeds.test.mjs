/**
 * Splash White 1 in the Adaev, the Kazakh Horse and the Kustanai (Equoria-4819t).
 *
 * Q-DESK-969 A: a gene that a lab study found in horses of the breed is on about 1 in 200 founders, never more.
 * chat-1230-no-foal-only-colors: no breed has a look that only foals can have, so the two-copy pair is sold too, out of the
 * same 1 in 200. Old contract: none of the three has splash. Old and new values are in breedWhitePatternsContract.mjs.
 * This file follows the gene from the breed file to the foal. foalColorsSoldMigrations.integration.test.mjs checks the
 * migration, and foalColorsAreSold.integration.test.mjs makes the two-copy horses through the real ways in.
 * Real breed files, real generators, seeded random sources; no database and no mocks.
 */
import { describe, it, expect } from '@jest/globals';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateFounderAppearanceGenome } from '../services/appearanceFounderGeneration.mjs';
import { projectLegacyColorGenotype } from '../services/appearanceGenomeRecord.mjs';
import { splitAlleles } from '../services/allelePairRules.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { visibleWhitePattern } from '../services/storedMarkings.mjs';
import { misses, readBreed, runStream } from './coatStreamSuite.mjs';
import { foalsOf, founderPair, olderHorse, profiles } from './birthAppearanceTestUtils.mjs';
import { whitePatternSeedState, whitePatternSplashBreeds } from './breedWhitePatternsContract.mjs';

const splash = 'SW_SplashWhite';
const rolls = 100000;
const breeds = Object.keys(whitePatternSplashBreeds);
const pairAt = genotype => splitAlleles(genotype[splash]).sort().join('/');
/** Percent of new horses with each pair. Written out, never read from the seed. */
const shares = [
  [`${splash} n/n`, 99.5],
  [`${splash} SW1/n`, 0.4],
  [`${splash} SW1/SW1`, 0.1],
];
const plainBay = {
  E_Extension: 'E/E',
  A_Agouti: 'A/A',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
};

it('covers three breeds', () => {
  expect(breeds).toEqual(['Adaev', 'Kazakh Horse', 'Kustanai']);
});

describe.each(breeds)('%s', breed => {
  const { profile } = readBreed(breed);

  it('the seed allows and weighs the gene as ruled', () => {
    const { pairs, weights } = whitePatternSeedState(breed, splash);
    expect(profile.allowedAlleles[splash]).toEqual(pairs);
    expect(profile.alleleWeights[splash]).toEqual(weights);
  });

  it('new horses get one copy and two copies at their shares, and no other splash pair', () => {
    const stream = runStream(profile, { rolls, seeds: [20300101, 20300102] });
    expect(misses(stream.genotypes, shares, rolls, 0.3)).toEqual([]);
    const met = [...stream.genotypes.keys()].filter(key => key.startsWith(`${splash} `));
    expect(met.sort()).toEqual(shares.map(([key]) => key).sort());
    expect(misses(stream.flags, [['hasSplash', 0.5]], rolls, 0.3)).toEqual([]);
    expect(stream.offList).toBe(0);
  });

  it('splash, in one copy or two, leaves the coat its own name', () => {
    const rng = seededRng(20300103);
    const changed = [];
    for (let i = 0; i < 3000; i++) {
      const genotype = { ...generateGenotype(profile, rng), [splash]: 'n/n' };
      const nameWith = pair =>
        calculateBreedPhenotype({ ...genotype, [splash]: pair }, profile, seededRng(i + 1)).colorName;
      const names = ['n/n', 'SW1/n', 'SW1/SW1'].map(nameWith);
      if (new Set(names).size > 1) {
        changed.push(names);
      }
    }
    expect(changed).toEqual([]);
  });

  it('two copies show as Splash White on a bay; one copy and none have no name', () => {
    const shown = ['n/n', 'SW1/n', 'SW1/SW1'].map(pair => {
      const colorGenotype = { ...generateGenotype(profile, seededRng(20300104)), ...plainBay, [splash]: pair };
      const phenotype = calculateBreedPhenotype(colorGenotype, profile, seededRng(20300105));
      return visibleWhitePattern({ colorGenotype, phenotype });
    });
    expect(shown).toEqual([null, null, 'Splash White']);
  });

  it.each(['SW1/n', 'SW1/SW1'])('the hidden genetics keep %s on a new horse, and the breed may have it', pair => {
    const own = profiles.get(breed);
    const breedGeneticProfile = { ...own, alleleWeights: { ...own.alleleWeights, [splash]: { [pair]: 1 } } };
    for (let seed = 0; seed < 20; seed++) {
      const result = generateFounderAppearanceGenome({
        breedName: breed,
        breedGeneticProfile,
        sex: 'Mare',
        rng: seededRng(seed),
      });
      expect(result).toMatchObject({ status: 'generated', provenanceAdjustments: [] });
      const { colorGenotype, problems } = projectLegacyColorGenotype(result.genome);
      expect(problems).toEqual([]);
      expect(pairAt(colorGenotype)).toBe(pair);
    }
  });

  it.each([
    ['one parent has one copy', 'SW1/n', 'n/n', ['SW1/n', 'n/n']],
    ['both parents have one copy', 'SW1/n', 'SW1/n', ['SW1/SW1', 'SW1/n', 'n/n']],
    ['one parent has two copies', 'SW1/SW1', 'n/n', ['SW1/n']],
  ])(
    'foals through the whole new birth, %s: exactly the pairs they can inherit',
    (_label, sirePair, damPair, pairs) => {
      const { sire, dam } = founderPair(breed, 512);
      const parents = { sire: olderHorse(sire, { [splash]: sirePair }), dam: olderHorse(dam, { [splash]: damPair }) };
      const born = foalsOf(breed, parents, 60, 530);
      for (const birth of born) {
        expect(birth).toMatchObject({ source: 'new', fallbackReason: null });
      }
      expect([...new Set(born.map(({ colorGenotype }) => pairAt(colorGenotype)))].sort()).toEqual(pairs);
    },
  );
});
