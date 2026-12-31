/**
 * splashedWhitePairs.test.mjs
 *
 * Owner ruling Q-DESK-1140 (2026-12-24, Equoria-8xxnf.46): "Re-roll, but allow SW1
 * pairs". A new foal can have SW1 with SW3, SW5, SW6 or SW7. Every other pair of two
 * different splashed white variants of one gene is bred again; a pair across the two
 * genes (SW1 with SW2) is born. Two identical copies, horses already in the game and
 * the other white genes are as they were.
 *
 * The live game and the hidden genetics must answer the same for every pair, in either
 * spelling, and a birth must always end in a foal.
 *
 * Real code, real breed files, seeded random sources; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { loadBreedSourceProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { getVariant, variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import { evaluateWhitePatternPairViability } from '../services/appearanceBreedProvenance.mjs';
import { isInviablePair } from '../services/appearanceFoalViability.mjs';
import { breedFoalGenes } from '../services/appearanceFoalGenes.mjs';
import { readyParentGenome } from '../services/appearanceParentGenome.mjs';
import { buildAppearanceGenomeRecord, projectLegacyColorGenotype } from '../services/appearanceGenomeRecord.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype, inheritLocus } from '../services/breedingColorInheritanceService.mjs';
import {
  allelePairKey,
  canonicalAllelePair,
  isLethalCombination,
  lethalCombinations,
  splitAlleles,
} from '../services/allelePairRules.mjs';

const locus = 'SW_SplashWhite';
const paint = (await loadBreedSourceProfiles()).get('American Paint Horse');

/** Every numbered splashed white variant the registry knows, so a new one joins by itself. */
const variants = Object.keys(variantRegistry)
  .filter(id => /_SW\d+$/.test(id))
  .map(id => ({ id, allele: id.split('_')[1], gene: getVariant(id).gene }));
const pairs = variants.flatMap((a, i) => variants.slice(i + 1).map(b => ({ a, b, name: `${a.allele}/${b.allele}` })));
const allowedBySW1 = ['SW1/SW3', 'SW1/SW5', 'SW1/SW6', 'SW1/SW7'].map(allelePairKey);
const isBorn = ({ a, b, name }) => a.gene !== b.gene || allowedBySW1.includes(allelePairKey(name));
const reRolled = pairs.filter(pair => !isBorn(pair));

let nextId = 1;
const row = (sex, pair, extra = {}) => {
  const colorGenotype = { ...generateGenotype(paint, seededRng(nextId)), [locus]: pair, ...extra };
  return { id: nextId++, sex, colorGenotype, appearanceGenome: buildAppearanceGenomeRecord(colorGenotype, sex) };
};
const splashOf = genotype => allelePairKey(genotype[locus]);
const keys = list => list.map(allelePairKey).sort();
const liveFoal = (sire, dam, rng, profile = paint) =>
  inheritColorGenotype(sire.colorGenotype, dam.colorGenotype, profile, rng);
const hiddenFoal = (sire, dam, rng, profile = paint) => {
  const result = breedFoalGenes({
    sire,
    dam,
    foalSex: 'Filly',
    breedName: 'American Paint Horse',
    breedGeneticProfile: profile,
    rng,
  });
  expect(result).toMatchObject({ status: 'bred' });
  return projectLegacyColorGenotype(result.genome).colorGenotype;
};
/** The splash pairs seen among this many foals. A quarter-chance pair missing from 120 is 1 in 10^15. */
const pairsBorn = (breedOne, sire, dam, seed, count = 120) => {
  const rng = seededRng(seed);
  return [...new Set(Array.from({ length: count }, () => splashOf(breedOne(sire, dam, rng))))].sort();
};

describe('every pair of two different splashed white variants', () => {
  it('covers ten variants of two genes: 45 pairs, 20 of them bred again', () => {
    expect(variants.map(v => v.allele).sort()).toEqual(
      ['SW1', 'SW2', 'SW3', 'SW4', 'SW5', 'SW6', 'SW7', 'SW8', 'SW9', 'SW10'].sort(),
    );
    expect(new Set(variants.map(v => v.gene))).toEqual(new Set(['MITF', 'PAX3']));
    expect(pairs.length).toBe(45);
    expect(reRolled.length).toBe(20);
  });

  it.each(pairs)('$name: the live game and the hidden genetics agree, in both spellings', pair => {
    const { a, b } = pair;
    const born = isBorn(pair);
    for (const [x, y] of [
      [a, b],
      [b, a],
    ]) {
      expect(isLethalCombination(locus, `${x.allele}/${y.allele}`)).toBe(!born);
      expect(isInviablePair(x.id, y.id)).toBe(!born);
      expect(evaluateWhitePatternPairViability(x.id, y.id)).toMatchObject({ viable: born, rerollRequired: !born });
    }
  });

  it.each([
    ['SW1/SW3', true],
    ['SW1/SW5', true],
    ['SW1/SW6', true],
    ['SW1/SW7', true],
    ['SW1/SW2', true],
    ['SW3/SW5', false],
    ['SW3/SW6', false],
    ['SW5/SW6', false],
  ])('the ruling by name: %s can be born: %s', (pair, born) => {
    expect(isLethalCombination(locus, pair)).toBe(!born);
  });
});

describe('what the ruling leaves alone', () => {
  it.each(variants)('two copies of $allele: as before, the same in both systems', ({ id, allele }) => {
    const born = ['SW1', 'SW2'].includes(allele);
    expect(isLethalCombination(locus, `${allele}/${allele}`)).toBe(!born);
    expect(isInviablePair(id, id)).toBe(!born);
  });

  it('one copy, an old splash of unknown type, and the other white genes', () => {
    for (const { allele } of variants) {
      expect(isLethalCombination(locus, `${allele}/n`)).toBe(false);
      expect(isLethalCombination(locus, `n/${allele}`)).toBe(false);
      expect(isLethalCombination(locus, `SW/${allele}`)).toBe(false);
    }
    // Q-DESK-1161 A (Equoria-8xxnf.47) added the pairs of two different strong whites, 15 at that time. Old contract: those
    // 15 and 5 two-copy pairs. New contract (Equoria-5faem): W1, W8 and W21 join, with 3 two-copy and 21 strong pairs more.
    expect([...lethalCombinations.W_DominantWhite].sort()).toEqual(
      [
        ...['W3/W3', 'W5/W5', 'W10/W10', 'W13/W13', 'W22/W22'],
        ...['W3/W4', 'W3/W5', 'W3/W10', 'W3/W13', 'W3/W22', 'W4/W5', 'W4/W10', 'W4/W13'],
        ...['W4/W22', 'W5/W10', 'W5/W13', 'W5/W22', 'W10/W13', 'W10/W22', 'W13/W22'],
        // Equoria-5faem
        ...['W1/W1', 'W8/W8', 'W21/W21'],
        ...['W1/W3', 'W1/W4', 'W1/W5', 'W1/W8', 'W1/W10', 'W1/W13', 'W1/W21', 'W1/W22'],
        ...['W3/W8', 'W4/W8', 'W5/W8', 'W8/W10', 'W8/W13', 'W8/W21', 'W8/W22'],
        ...['W3/W21', 'W4/W21', 'W5/W21', 'W10/W21', 'W13/W21', 'W21/W22'],
      ].sort(),
    );
    expect([...lethalCombinations.O_FrameOvero]).toEqual(['O/O']);
    expect([...lethalCombinations.EDXW]).toEqual(['EDXW2/EDXW2']);
  });
});

describe('foals of two carriers', () => {
  const systems = [
    ['live', liveFoal],
    ['hidden', hiddenFoal],
  ];

  it.each(systems)('%s: SW1 with SW3, SW5 or SW6 is born in a breed that has both', (_name, breedOne) => {
    for (const other of ['SW3', 'SW5', 'SW6']) {
      const born = pairsBorn(breedOne, row('Stallion', 'SW1/n'), row('Mare', `${other}/n`), 101);
      expect(born).toEqual(keys(['n/n', 'SW1/n', `${other}/n`, `SW1/${other}`]));
    }
  });

  it.each(systems)('%s: SW3 with SW5, SW3 with SW6 and SW5 with SW6 give one or neither', (_name, breedOne) => {
    for (const [a, b] of [
      ['SW3', 'SW5'],
      ['SW5', 'SW3'],
      ['SW3', 'SW6'],
      ['SW6', 'SW5'],
    ]) {
      const born = pairsBorn(breedOne, row('Stallion', `${a}/n`), row('Mare', `${b}/n`), 102);
      expect(born).toEqual(keys(['n/n', `${a}/n`, `${b}/n`]));
    }
  });

  it.each(systems)('%s: no re-rolled pair is ever born without breed rules either', (_name, breedOne) => {
    const noRules = (sire, dam, rng) => breedOne(sire, dam, rng, null);
    for (const { a, b } of reRolled) {
      const born = pairsBorn(noRules, row('Stallion', `${a.allele}/n`), row('Mare', `${b.allele}/n`), 103, 60);
      expect(born).toEqual(keys(['n/n', `${a.allele}/n`, `${b.allele}/n`]));
    }
  });
});

describe('a birth always ends in a foal', () => {
  it('when every try lands on the same re-rolled pair, the foal has one of the two genes', () => {
    for (const { a, b } of reRolled) {
      const pair = inheritLocus(locus, `${a.allele}/n`, `${b.allele}/n`, () => 0.1);
      expect(pair).toBe(`${a.allele}/n`);
    }
  });

  // No such horse can be bred now, but the game may hold older ones.
  it.each([
    ['SW3/SW5', 'SW3/SW5'],
    ['SW3/SW5', 'SW6/SW3'],
    ['SW3/SW3', 'SW5/SW5'],
    ['SW2/SW4', 'SW4/SW10'],
  ])('two parents with no pair that can be born (%s and %s) still have a live foal', (fromSire, fromDam) => {
    const sire = row('Stallion', fromSire);
    const dam = row('Mare', fromDam);
    const rng = seededRng(104);
    for (const profile of [null, paint]) {
      for (let i = 0; i < 20; i++) {
        const pair = liveFoal(sire, dam, rng, profile)[locus];
        expect(isLethalCombination(locus, pair)).toBe(false);
        const [first, second] = splitAlleles(pair);
        expect(second).toBe('n');
        expect(['n', ...splitAlleles(fromSire), ...splitAlleles(fromDam)]).toContain(first);
      }
    }
  });

  it('the hidden genetics answers such parents without a throw, so the live rules can give the foal', () => {
    const result = breedFoalGenes({
      sire: row('Stallion', 'SW3/SW3'),
      dam: row('Mare', 'SW5/SW5'),
      foalSex: 'Filly',
      breedName: 'American Paint Horse',
      breedGeneticProfile: paint,
      rng: seededRng(105),
    });
    expect(result).toMatchObject({ status: 'refused', reason: 'noViableCombination' });
  });
});

describe('a horse already in the game with a pair that is now bred again', () => {
  it.each(['SW3/SW5', 'SW3/SW6', 'SW5/SW6', 'SW1/SW8'])('%s: keeps its genes and its look', pair => {
    const horse = row('Mare', pair);
    const before = JSON.parse(JSON.stringify(horse));
    expect(calculatePhenotype(horse.colorGenotype)).toMatchObject({ hasSplash: true });
    expect(horse.appearanceGenome.status).toBe('converted');
    const ready = readyParentGenome(horse);
    expect(ready).toMatchObject({ status: 'ready', source: 'stored' });
    expect(projectLegacyColorGenotype(ready.genome).colorGenotype[locus]).toBe(canonicalAllelePair(locus, pair));
    expect(horse).toEqual(before);
  });

  // The old pair says one gene came from each parent, so a foal gets one of them.
  it.each(['SW3/SW5', 'SW3/SW6', 'SW5/SW6'])('%s: gives each foal one of the two, as in the live game', pair => {
    const plain = row('Stallion', 'n/n');
    const expected = keys(splitAlleles(pair).map(allele => `${allele}/n`));
    for (let i = 0; i < 6; i++) {
      const horse = row('Mare', pair);
      expect(pairsBorn(liveFoal, plain, horse, 106, 60)).toEqual(expected);
      // Here the two genes lie close together on a real chromosome: once in a thousand foals or less,
      // a crossover between them gives a foal with neither. It never gives one with both.
      const hidden = pairsBorn(hiddenFoal, plain, horse, 107, 60).filter(born => born !== 'n/n');
      expect(hidden).toEqual(expected);
    }
  });
});

describe('a new starting horse', () => {
  it.each(['SW3/SW5', 'SW5/SW3'])('never starts with %s, even if a breed file listed it', pair => {
    const rng = seededRng(108);
    const profile = {
      allowedAlleles: { [locus]: ['n/n', 'SW1/SW3', pair] },
      alleleWeights: { [locus]: { 'n/n': 0.2, 'SW1/SW3': 0.4, [pair]: 0.4 } },
    };
    const seen = new Set(Array.from({ length: 300 }, () => generateGenotype(profile, rng)[locus]));
    expect(seen).toEqual(new Set(['n/n', 'SW1/SW3']));
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
