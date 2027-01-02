/**
 * White pattern genes, part three (Equoria-bbxnj; Q-DESK-969 A: a gene that a lab study found in horses of the breed is on
 * about 1 in 200 founders, never more). Four breeds get Splash White 1, and the Thoroughbred gets W5, W22 and frame. The
 * Arabian got frame too; Q-DESK-1301 A (2026-12-30; it authorises changing this test) took it back. Old contract: 1 new
 * Arabian in 200 had one copy, and foals of a carrier could have it. New: no new Arabian and no Arabian foal has it. This file follows each gene from the breed file to the foal: the share of new horses, the coat name, the
 * hidden genetics and the pairs a foal can have. Old and new contract are in breedWhitePatternsContract.mjs.
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorises changing this test). Old contract: one
 * copy only of Splash White 1, and of W20 in the Thoroughbred. New: a fifth of the carriers have two; no more horses carry it.
 * Real breed files, real generators, seeded random sources; no database and no mocks.
 */
import { describe, it, expect } from '@jest/globals';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateFounderAppearanceGenome } from '../services/appearanceFounderGeneration.mjs';
import { projectLegacyColorGenotype } from '../services/appearanceGenomeRecord.mjs';
import { splitAlleles } from '../services/allelePairRules.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { misses, readBreed, runStream } from './coatStreamSuite.mjs';
import { foalsOf, founderPair, olderHorse, profiles } from './birthAppearanceTestUtils.mjs';
import { whitePatternPartThree, whitePatternSeedState } from './breedWhitePatternsContract.mjs';

const white = 'W_DominantWhite';
const splash = 'SW_SplashWhite';
const frame = 'O_FrameOvero';
const rolls = 100000;
const breeds = Object.keys(whitePatternPartThree);
const splashBreeds = breeds.filter(name => splash in whitePatternPartThree[name]);

/** Percent of new horses with each pair, and the flags and white name they give. Written out, never read from the seed. */
const splashShares = [
  [`${splash} n/n`, 99.5],
  [`${splash} SW1/n`, 0.4],
  [`${splash} SW1/SW1`, 0.1],
];
const expected = {
  // A white horse shows no other pattern: 1.25% of this breed, 0.2% of the Arabians, 0.5% of the Oldenburgers
  // and 1% of the Thoroughbreds.
  'American Miniature Horse': { pairs: splashShares, flags: [['hasSplash', 0.49375]] },
  Arabian: {
    pairs: [[`${frame} n/n`, 100]],
    flags: [
      ['hasFrameOvero', 0],
      ['isWhite', 0.2],
    ],
  },
  'Dutch Warmblood': { pairs: splashShares, flags: [['hasSplash', 0.5]] },
  'Gypsy horse': { pairs: splashShares, flags: [['hasSplash', 0.5]] },
  Oldenburger: { pairs: splashShares, flags: [['hasSplash', 0.4975]] },
  Thoroughbred: {
    pairs: [
      [`${white} w/w`, 98.5],
      [`${white} W20/w`, 0.4],
      [`${white} W20/W20`, 0.1],
      [`${white} W5/w`, 0.5],
      [`${white} W22/w`, 0.5],
      [`${frame} n/n`, 99.5],
      [`${frame} O/n`, 0.5],
    ],
    flags: [
      ['hasFrameOvero', 0.495],
      ['isWhite', 1],
    ],
  },
};
/** Each new gene: breed, place and a pair a new horse has. */
const newGenes = [
  ...splashBreeds.map(name => [name, splash, 'SW1/n']),
  ['Thoroughbred', white, 'W5/w'],
  ['Thoroughbred', white, 'W22/w'],
  ['Thoroughbred', frame, 'O/n'],
];
const pairAt = (locus, genotype) => splitAlleles(genotype[locus]).sort().join('/');

it('covers six breeds', () => {
  expect(breeds).toEqual([
    'American Miniature Horse',
    'Arabian',
    'Dutch Warmblood',
    'Gypsy horse',
    'Oldenburger',
    'Thoroughbred',
  ]);
  expect(splashBreeds).toEqual(['American Miniature Horse', 'Dutch Warmblood', 'Gypsy horse', 'Oldenburger']);
  expect(Object.keys(expected)).toEqual(breeds);
});

describe('new horses', () => {
  it.each(breeds)('%s: the seed allows and weighs each gene as ruled', breed => {
    const { profile } = readBreed(breed);
    for (const locus of Object.keys(whitePatternPartThree[breed])) {
      const { pairs, weights } = whitePatternSeedState(breed, locus);
      expect([locus, profile.allowedAlleles[locus]]).toEqual([locus, pairs]);
      expect([locus, profile.alleleWeights[locus]]).toEqual([locus, weights]);
    }
  });

  it.each(breeds)('%s: each pair comes at its share, and no other pair', breed => {
    const { pairs, flags } = expected[breed];
    const stream = runStream(readBreed(breed).profile, { rolls, seeds: [20291201, 20291202] });
    expect(misses(stream.genotypes, pairs, rolls, 0.3)).toEqual([]);
    const places = Object.keys(whitePatternPartThree[breed]);
    const met = [...stream.genotypes.keys()].filter(key => places.includes(key.split(' ')[0]));
    expect(met.sort()).toEqual(pairs.map(([key]) => key).sort());
    expect(stream.offList).toBe(0);
    expect(misses(stream.flags, flags, rolls, 0.3)).toEqual([]);
  });

  it('Thoroughbred: every white horse is a Dominant White Sabino', () => {
    const { names, flags } = runStream(readBreed('Thoroughbred').profile, { rolls, seeds: [20291203, 20291204] });
    expect([...names.keys()].filter(name => /White/.test(name))).toEqual(['Dominant White Sabino']);
    expect(names.get('Dominant White Sabino')).toBe(flags.get('isWhite'));
  });

  it.each(newGenes.filter(([, locus]) => locus !== white))(
    '%s: one copy at %s leaves the coat its own name and makes no white horse',
    (breed, locus, pair) => {
      const { profile } = readBreed(breed);
      const rng = seededRng(20291205);
      const changed = [];
      for (let i = 0; i < 3000; i++) {
        // The name of a leopard horse is a hash of all its genes, so any gene draws it again (Equoria-mgw17).
        const genotype = { ...generateGenotype(profile, rng), LP_LeopardComplex: 'lp/lp', [locus]: 'n/n' };
        const without = calculateBreedPhenotype(genotype, profile, seededRng(i + 1));
        const carrier = calculateBreedPhenotype({ ...genotype, [locus]: pair }, profile, seededRng(i + 1));
        if (without.colorName !== carrier.colorName || without.isWhite !== carrier.isWhite) {
          changed.push([without.colorName, carrier.colorName]);
        }
      }
      expect(changed).toEqual([]);
    },
  );
});

describe('the hidden genetics', () => {
  it.each(newGenes)(
    '%s: a new horse keeps its gene at %s (%s), and the breed may have it',
    (breedName, locus, pair) => {
      const own = profiles.get(breedName);
      const breedGeneticProfile = { ...own, alleleWeights: { ...own.alleleWeights, [locus]: { [pair]: 1 } } };
      for (let seed = 0; seed < 20; seed++) {
        const result = generateFounderAppearanceGenome({
          breedName,
          breedGeneticProfile,
          sex: 'Mare',
          rng: seededRng(seed),
        });
        expect(result).toMatchObject({ status: 'generated', provenanceAdjustments: [] });
        const { colorGenotype, problems } = projectLegacyColorGenotype(result.genome);
        expect(problems).toEqual([]);
        expect(pairAt(locus, colorGenotype)).toBe(pairAt(locus, { [locus]: pair }));
      }
    },
  );
});

describe('foals, through the whole new birth', () => {
  const foals = (breedName, locus, sirePair, damPair) => {
    const { sire, dam } = founderPair(breedName, 512);
    const parents = { sire: olderHorse(sire, { [locus]: sirePair }), dam: olderHorse(dam, { [locus]: damPair }) };
    return foalsOf(breedName, parents, 60, 530);
  };
  const thoroughbredPairs = [
    ['both parents have frame', frame, 'O/n', 'O/n', ['O/n', 'n/n']],
    ['both parents have W5', white, 'W5/w', 'W5/w', ['W5/w', 'w/w']],
    ['both parents have W22', white, 'W22/w', 'W22/w', ['W22/w', 'w/w']],
    ['W5 and W22', white, 'W5/w', 'W22/w', ['W22/w', 'W5/w', 'w/w']],
    ['W3 and W5', white, 'W3/w', 'W5/w', ['W3/w', 'W5/w', 'w/w']],
    ['W3 and W22', white, 'W3/w', 'W22/w', ['W22/w', 'W3/w', 'w/w']],
    ['W5 and W20', white, 'W5/w', 'W20/w', ['W20/W5', 'W20/w', 'W5/w', 'w/w']],
    ['W22 and W20', white, 'W22/w', 'W20/w', ['W20/W22', 'W20/w', 'W22/w', 'w/w']],
  ].map(([label, ...rest]) => [`Thoroughbred, ${label}`, 'Thoroughbred', ...rest]);
  const arabianPairs = [
    ['Arabian, one parent has frame', 'Arabian', frame, 'O/n', 'n/n', ['n/n']],
    ['Arabian, both parents have frame', 'Arabian', frame, 'O/n', 'O/n', ['n/n']],
  ];
  const splashPairs = splashBreeds.flatMap(name => [
    [`${name}, one parent has splash`, name, splash, 'SW1/n', 'n/n', ['SW1/n', 'n/n']],
    [`${name}, both parents have splash`, name, splash, 'SW1/n', 'SW1/n', ['SW1/SW1', 'SW1/n', 'n/n']],
  ]);

  it.each([...arabianPairs, ...thoroughbredPairs, ...splashPairs])(
    '%s: exactly the pairs that can live are born',
    (_label, breedName, locus, sirePair, damPair, pairs) => {
      const born = foals(breedName, locus, sirePair, damPair);
      for (const birth of born) {
        expect(birth).toMatchObject({ source: 'new', fallbackReason: null });
      }
      expect([...new Set(born.map(({ colorGenotype }) => pairAt(locus, colorGenotype)))].sort()).toEqual(pairs);
    },
  );

  it.each(['W5', 'W22'])('a Thoroughbred foal with one %s is a Dominant White Sabino; one without it is not', gene => {
    const born = foals('Thoroughbred', white, `${gene}/w`, 'w/w');
    for (const { colorGenotype, phenotype } of born) {
      const carries = colorGenotype[white] !== 'w/w';
      expect([carries, phenotype.isWhite]).toEqual([carries, carries]);
      expect(phenotype.colorName === 'Dominant White Sabino').toBe(carries);
    }
    expect(new Set(born.map(({ phenotype }) => phenotype.isWhite)).size).toBe(2);
  });
});
