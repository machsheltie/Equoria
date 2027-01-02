/**
 * White pattern genes, part two (Equoria-5faem; Q-DESK-681 A: a gene known from one or a few registered horses is on about 1
 * in 200 founders). Three genes are new to the whole game, so this file follows them from the breed file to the foal: the
 * share of new horses, the coat name, the hidden genetics and the pairs a foal can have. Old and new contract are in
 * breedWhitePatternsContract.mjs. Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; authorises this
 * change): a new Freiberger had at most one copy of W20; now a fifth of its carriers have two. The pair rules of every strong white are in strongWhitePairs.test.mjs.
 * Real breed files, real generators, seeded random sources; no database and no mocks.
 */
import { describe, it, expect } from '@jest/globals';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateFounderAppearanceGenome } from '../services/appearanceFounderGeneration.mjs';
import { projectLegacyColorGenotype } from '../services/appearanceGenomeRecord.mjs';
import { readyParentGenome } from '../services/appearanceParentGenome.mjs';
import { splitAlleles } from '../services/allelePairRules.mjs';
import { coatColorNames } from '../services/coatColorNames.mjs';
import {
  fromLegacyColorGenotype,
  isKnownLegacyPair,
  normalizeLegacyPair,
  toLegacyColorGenotype,
} from '../services/legacyColorGenotypeConversion.mjs';
import { misses, readBreed, runStream } from './coatStreamSuite.mjs';
import { foalSexOf, foalsOf, founderPair, olderHorse, profiles, rowOf } from './birthAppearanceTestUtils.mjs';
import { whitePatternPartTwo, whitePatternSeedState } from './breedWhitePatternsContract.mjs';

const locus = 'W_DominantWhite';
const rolls = 100000;
const breeds = Object.keys(whitePatternPartTwo);

/** Percent of new horses with each pair, and the one white coat name they make. Written out, never read from the seed. */
const expected = {
  Freiberger: {
    pairs: [
      ['w/w', 99],
      ['W20/w', 0.4],
      ['W20/W20', 0.1],
      ['W1/w', 0.5],
    ],
    whiteName: 'Dominant White',
    whitePercent: 0.5,
  },
  'Icelandic horse': {
    pairs: [
      ['w/w', 99],
      ['W8/w', 0.5],
      ['W21/w', 0.5],
    ],
    whiteName: 'Dominant White Sabino',
    whitePercent: 1,
  },
};
/** Each new gene, the breed that has it, and the name of a horse with one copy. */
const newGenes = [
  ['W1', 'Freiberger', 'Dominant White'],
  ['W8', 'Icelandic horse', 'Dominant White Sabino'],
  ['W21', 'Icelandic horse', 'Dominant White Sabino'],
];
const pairOf = ({ [locus]: pair }) => splitAlleles(pair).sort().join('/');

describe('new horses', () => {
  it.each(breeds)('%s: the seed allows and weighs each gene as ruled', breed => {
    const { profile } = readBreed(breed);
    const after = whitePatternSeedState(breed, locus);
    expect(profile.allowedAlleles[locus]).toEqual(after.pairs);
    expect(profile.alleleWeights[locus]).toEqual(after.weights);
  });

  it.each(breeds)('%s: each pair comes at its share, with the right white name', breed => {
    const { pairs, whiteName, whitePercent } = expected[breed];
    const { genotypes, names, flags, offList } = runStream(readBreed(breed).profile, {
      rolls,
      seeds: [20281601, 20281602],
    });
    const wanted = pairs.map(([pair, percent]) => [`${locus} ${pair}`, percent]);
    expect(misses(genotypes, wanted, rolls, 0.3)).toEqual([]);
    const met = [...genotypes.keys()].filter(key => key.startsWith(`${locus} `));
    expect(met.sort()).toEqual(wanted.map(([key]) => key).sort());
    expect(offList).toBe(0);
    expect(misses(names, [[whiteName, whitePercent]], rolls, 0.3)).toEqual([]);
    expect([...names.keys()].filter(name => /White/.test(name))).toEqual([whiteName]);
    expect(names.get(whiteName)).toBe(flags.get('isWhite'));
    expect(coatColorNames).toContain(whiteName);
  });
});

describe('the hidden genetics', () => {
  it('knows every white gene that any breed file lists or weighs', () => {
    const unknown = [];
    for (const [breed, profile] of profiles) {
      const pairs = [...(profile.allowedAlleles?.[locus] ?? []), ...Object.keys(profile.alleleWeights?.[locus] ?? {})];
      unknown.push(...pairs.filter(pair => !isKnownLegacyPair(locus, pair)).map(pair => `${breed}: ${pair}`));
    }
    expect(unknown).toEqual([]);
  });

  it.each(newGenes)('%s goes into the hidden record and back, alone and beside another white gene', gene => {
    for (const [pair, wanted] of [
      [`${gene}/w`, [`KIT_${gene}`]],
      [`${gene}/W20`, [`KIT_${gene}`, 'KIT_W20']],
    ]) {
      const { genome, unresolved } = fromLegacyColorGenotype({ [locus]: pair });
      expect(unresolved).toEqual([]);
      const calls = genome.chromosomes.ECA3.unphasedCalls;
      expect(calls.map(({ variantId }) => variantId).sort()).toEqual([...wanted].sort());
      expect(calls.map(({ dosage }) => dosage)).toEqual(wanted.map(() => 1));
      const { genotype, loss } = toLegacyColorGenotype(genome);
      expect(loss).toEqual([]);
      expect(normalizeLegacyPair(locus, genotype[locus])).toEqual(normalizeLegacyPair(locus, pair));
    }
  });

  it.each(newGenes)('a new horse with %s keeps it', (gene, breedName) => {
    const own = profiles.get(breedName);
    const breedGeneticProfile = {
      ...own,
      alleleWeights: { ...own.alleleWeights, [locus]: { [`${gene}/w`]: 1 } },
    };
    for (let seed = 0; seed < 20; seed++) {
      const result = generateFounderAppearanceGenome({
        breedName,
        breedGeneticProfile,
        sex: 'Mare',
        rng: seededRng(seed),
      });
      expect(result).toMatchObject({ status: 'generated' });
      expect(pairOf(projectLegacyColorGenotype(result.genome).colorGenotype)).toBe(`${gene}/w`);
    }
  });
});

describe('foals, through the whole new birth', () => {
  /** 60 foals of two parents with these pairs, each with its own sex. */
  const foals = (breedName, sirePair, damPair, seed) => {
    const { sire, dam } = founderPair(breedName, seed);
    const parents = {
      sire: olderHorse(sire, { [locus]: sirePair }),
      dam: olderHorse(dam, { [locus]: damPair }),
    };
    const firstSeed = seed + 10;
    return foalsOf(breedName, parents, 60, firstSeed).map((birth, i) => ({ ...birth, sex: foalSexOf(firstSeed + i) }));
  };

  it.each([
    ['one parent has W1', 'Freiberger', 'W1/w', 'w/w', ['W1/w', 'w/w']],
    ['both parents have W1', 'Freiberger', 'W1/w', 'W1/w', ['W1/w', 'w/w']],
    ['W1 and W20', 'Freiberger', 'W1/w', 'W20/w', ['W1/W20', 'W1/w', 'W20/w', 'w/w']],
    ['both parents have W8', 'Icelandic horse', 'W8/w', 'W8/w', ['W8/w', 'w/w']],
    ['both parents have W21', 'Icelandic horse', 'W21/w', 'W21/w', ['W21/w', 'w/w']],
    ['W8 and W21', 'Icelandic horse', 'W8/w', 'W21/w', ['W21/w', 'W8/w', 'w/w']],
  ])('%s: exactly the pairs that can live are born, both records agree', (_label, breedName, sire, dam, pairs) => {
    const born = foals(breedName, sire, dam, 416);
    expect([...new Set(born.map(birth => pairOf(birth.colorGenotype)))].sort()).toEqual(pairs);
    expect(new Set(born.map(({ sex }) => sex))).toEqual(new Set(['Filly', 'Colt']));
    for (const [i, birth] of born.entries()) {
      expect(birth).toMatchObject({ source: 'new', fallbackReason: null });
      const ready = readyParentGenome(rowOf(birth, { id: 90000 + i, sex: birth.sex, breedName }));
      expect(ready).toMatchObject({ status: 'ready', source: 'stored' });
      expect(pairOf(projectLegacyColorGenotype(ready.genome).colorGenotype)).toBe(pairOf(birth.colorGenotype));
    }
  });

  it.each(newGenes)(
    'a foal with one %s has its white name, and a brother or sister without it is not white',
    (...row) => {
      const [gene, breedName, whiteName] = row;
      for (const { colorGenotype, phenotype } of foals(breedName, `${gene}/w`, 'w/w', 417)) {
        const white = colorGenotype[locus] !== 'w/w';
        expect([gene, white, phenotype.isWhite]).toEqual([gene, white, white]);
        expect(phenotype.colorName === whiteName).toBe(white);
      }
    },
  );

  it('tobiano or sabino from the other parent can be born with each new gene', () => {
    for (const [gene, breedName] of newGenes) {
      for (const [place, pair, plain] of [
        ['TO_Tobiano', 'TO/to', 'to/to'],
        ['SB1_Sabino1', 'SB1/n', 'n/n'],
      ]) {
        // A breed that lists no such pair takes it from every foal, so there the foals are born without breed rules.
        const inBreed = profiles.get(breedName).allowedAlleles[place].includes(pair);
        const changes = inBreed ? {} : { breedGeneticProfile: null };
        const { sire, dam } = founderPair(breedName, 418);
        const parents = {
          sire: olderHorse(sire, { [locus]: `${gene}/w` }),
          dam: olderHorse(dam, { [place]: pair }),
        };
        const together = foalsOf(breedName, parents, 60, 430, changes).filter(
          ({ source, colorGenotype }) =>
            source === 'new' && splitAlleles(colorGenotype[locus]).includes(gene) && colorGenotype[place] !== plain,
        );
        expect([gene, place, together.length > 0]).toEqual([gene, place, true]);
      }
    }
  });
});
