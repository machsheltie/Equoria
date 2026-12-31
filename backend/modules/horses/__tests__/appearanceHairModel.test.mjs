/**
 * Equoria-8xxnf.16 (master spec §§5.1, 5.2, 6.1, 7.4, 10; owner ruling
 * Q-DESK-643 A): the hidden quantitative hair block. Hair is fixed at birth
 * from the parents and never changes: there is no season, grooming,
 * breakage, rubbing or clipping state. Pure, no database. Every random source
 * is seeded or constant, so each expected value is exact.
 *
 * A constant source of 0.5 draws a standard-normal deviate of exactly 0
 * (inverse normal of 0.5), so with it a founder sits on its breed means and a
 * foal on its parents' average: those values are derived by hand below.
 */

import { describe, it, expect } from '@jest/globals';
import { createHash } from 'node:crypto';
import { choleskyLower } from '../services/appearancePigmentModel.mjs';
import {
  awaitsParentHair,
  buildFoundationHairBlock,
  buildInheritedHairBlock,
  buildLateInheritedHairBlock,
  hairAdditiveCovariance,
  hairBlockProblems,
  hairExcludedTraits,
  hairModelVersion,
  hairPriorMeans,
  hairScore,
  hairScorePerLatent,
  hairTraitDefinitions,
  hairTraits,
  readHairBlock,
  realizedHairScores,
  seededHairRandom,
} from '../services/appearanceHairModel.mjs';

const half = () => 0.5;
const sourced = value => ({ value, status: 'gameplayEstimate', source: 'A published pure-breed study' });

describe('the hair trait registry follows spec §5.1 and Q-DESK-643', () => {
  it('lists exactly the inherited hair traits, with the spec evidence class and strength', () => {
    expect(
      hairTraitDefinitions.map(({ trait, inheritanceEvidence, strength, heritability, playerVisibility }) => [
        trait,
        inheritanceEvidence,
        strength,
        heritability,
        playerVisibility,
      ]),
    ).toEqual([
      ['maneLength', ['heritabilityEstimated', 'genomicAssociation'], 'high', 0.6, 'estimateAndObservation'],
      ['tailLength', ['suspectedHeritable'], 'lowMedium', 0.25, 'estimateAndObservation'],
      ['maneDensity', ['populationAggregation'], 'lowMedium', 0.25, 'estimateAndObservation'],
      ['tailDensity', ['suspectedHeritable'], 'low', 0.15, 'observationAndCoarseEstimate'],
      ['forelockDensity', ['populationAggregation'], 'lowMedium', 0.25, 'estimateAndObservation'],
      ['feathering', ['populationAggregation'], 'mediumLow', 0.3, 'estimateAndObservation'],
      ['hairWave', ['suspectedHeritable'], 'low', 0.15, 'observationAndCoarseEstimate'],
      ['hairSheen', ['populationAggregation'], 'low', 0.15, 'observationOnly'],
      ['uprightManeLiability', ['populationAggregation'], 'mediumLow', 0.3, 'estimateAndObservation'],
      ['whorlPosition', ['heritabilityEstimated'], 'medium', 0.4, 'estimateAndObservation'],
      ['whorlCount', ['heritabilityEstimated'], 'lowMedium', 0.25, 'observationAndCoarseEstimate'],
    ]);
    expect(hairTraits).toEqual(hairTraitDefinitions.map(entry => entry.trait));
  });

  it('keeps the seasonal traits out (no winter coat, no mustache season)', () => {
    expect(hairExcludedTraits.map(entry => entry.trait)).toEqual(['winterCoatResponse', 'mustacheLiability']);
    for (const { trait } of hairExcludedTraits) {
      expect(hairTraits).not.toContain(trait);
    }
  });

  it('the additive covariance is positive definite with the spec correlations', () => {
    const covariance = hairAdditiveCovariance();
    expect(() => choleskyLower(covariance)).not.toThrow();
    const at = (a, b) => covariance[hairTraits.indexOf(a)][hairTraits.indexOf(b)];
    // genetic correlation 0.5 between mane and tail length: 0.5 x sqrt(0.6 x 0.25)
    expect(at('maneLength', 'tailLength')).toBeCloseTo(0.5 * Math.sqrt(0.6 * 0.25), 12);
    expect(at('maneDensity', 'forelockDensity')).toBeCloseTo(0.5 * 0.25, 12);
    expect(at('whorlPosition', 'maneLength')).toBe(0);
  });

  it('maps a latent value onto the 0-1000 scale with sibling SD 100', () => {
    expect(hairScorePerLatent('maneLength')).toBeCloseTo(100 / Math.sqrt(0.7), 12);
    expect(hairScore(0, 'feathering')).toBe(500);
    expect(hairScore(1, 'maneLength')).toBe(620);
    expect(hairScore(100, 'maneLength')).toBe(1000);
    expect(hairScore(1, 'winterCoatResponse')).toBeNull();
  });
});

describe('founder priors are evidence-coded (pure-breed evidence only)', () => {
  it('uses a sourced breed score and leaves every other axis on the population default', () => {
    const { means, sources } = hairPriorMeans({ hairPriorScores: { feathering: sourced(800) } });
    // (800 - 500) / (100 / sqrt(1 - 0.3 / 2))
    expect(means.feathering).toBeCloseTo(300 / (100 / Math.sqrt(0.85)), 12);
    expect(sources.feathering).toBe('breedEvidence');
    expect(means.maneLength).toBe(0);
    expect(sources.maneLength).toBe('populationDefault');
  });

  it('ignores a score with no source, a wrong status, a non-axis or an out-of-range value', () => {
    const { sources } = hairPriorMeans({
      hairPriorScores: {
        feathering: { value: 800, status: 'gameplayEstimate', source: '' },
        maneLength: { value: 800, status: 'guess', source: 'x' },
        winterCoatResponse: sourced(900),
        tailLength: sourced(1200),
      },
    });
    expect(sources.feathering).toBe('populationDefault');
    expect(sources.maneLength).toBe('populationDefault');
    expect(sources.tailLength).toBe('populationDefault');
    expect(Object.hasOwn(sources, 'winterCoatResponse')).toBe(false);
  });
});

describe('a founder block is drawn once at birth', () => {
  it('sits on its means with a constant 0.5 source, with one permanent whorl', () => {
    const block = buildFoundationHairBlock({ hairPriorScores: { feathering: sourced(800) }, rng: half });
    expect(block.status).toBe('current');
    expect(block.hairModelVersion).toBe(hairModelVersion);
    expect(block.breedingValues.feathering).toBe(2.7659);
    expect(block.breedingValues.maneLength).toBe(0);
    expect(Object.values(block.residuals).every(value => value === 0)).toBe(true);
    expect(block.provenance).toEqual({
      kind: 'breedSeed',
      axes: Object.fromEntries(
        hairTraits.map(trait => [trait, trait === 'feathering' ? 'breedEvidence' : 'populationDefault']),
      ),
    });
    expect(block.development).toEqual({
      seed: '8000000080000000',
      whorls: [{ site: 'forehead', vertical: 0, lateral: 0, direction: 'counterclockwise' }],
    });
    expect(realizedHairScores(block).feathering).toBe(800);
    expect(hairBlockProblems(block)).toEqual([]);
  });

  it('a seeded founder is reproducible and its whorl layout follows its realized scores', () => {
    const first = buildFoundationHairBlock({ rng: seededHairRandom(42, 'founder') });
    const second = buildFoundationHairBlock({ rng: seededHairRandom(42, 'founder') });
    expect(second).toEqual(first);
    const scores = realizedHairScores(first);
    const expectedCount = 1 + (scores.whorlCount >= 620 ? 1 : 0) + (scores.whorlCount >= 800 ? 1 : 0);
    expect(first.development.whorls).toHaveLength(expectedCount);
    expect(first.development.whorls[0].site).toBe('forehead');
    expect(first.development.whorls[0].vertical).toBe(
      Math.max(-50, Math.min(50, Math.round((scores.whorlPosition - 500) / 6))),
    );
  });
});

describe('a foal inherits breeding values only (spec §6.1)', () => {
  const sire = buildFoundationHairBlock({ hairPriorScores: { maneLength: sourced(800) }, rng: half });
  const dam = buildFoundationHairBlock({ hairPriorScores: { maneLength: sourced(300) }, rng: half });

  it('with a constant 0.5 source the foal sits on its parents’ average', () => {
    const foal = buildInheritedHairBlock({ sireHair: sire, damHair: dam, rng: half });
    expect(foal.status).toBe('current');
    expect(foal.breedingValues.maneLength).toBe(
      Math.round(((sire.breedingValues.maneLength + dam.breedingValues.maneLength) / 2) * 10000) / 10000,
    );
    expect(foal.provenance).toEqual({
      kind: 'inherited',
      axes: Object.fromEntries(hairTraits.map(trait => [trait, 'inherited'])),
    });
  });

  it('a parent’s residuals and exact whorl layout never enter the gamete', () => {
    const changedSire = {
      ...sire,
      residuals: Object.fromEntries(hairTraits.map(trait => [trait, 1.5])),
      development: {
        seed: 'ffffffffffffffff',
        whorls: [
          { site: 'forehead', vertical: 40, lateral: -12, direction: 'clockwise' },
          { site: 'crest', vertical: 70, lateral: 0, direction: 'clockwise' },
        ],
      },
    };
    const a = buildInheritedHairBlock({ sireHair: sire, damHair: dam, rng: seededHairRandom(7, 'foal') });
    const b = buildInheritedHairBlock({ sireHair: changedSire, damHair: dam, rng: seededHairRandom(7, 'foal') });
    expect(b).toEqual(a);
  });

  it('a parent without a current block quarantines the foal, never a breed guess', () => {
    const foal = buildInheritedHairBlock({ sireHair: sire, damHair: undefined, rng: half });
    expect(foal).toEqual({
      hairModelVersion,
      status: 'quarantined',
      breedingValues: null,
      residuals: null,
      development: null,
      provenance: { kind: 'inherited', axes: {} },
      problems: [{ code: 'parentHairNotCurrent', parent: 'dam', state: 'missing' }],
    });
    expect(awaitsParentHair(foal)).toBe(true);
  });

  it('a late (backfill) block uses the birth rule on a stream seeded by the foal id', () => {
    const late = buildLateInheritedHairBlock({ horseId: 99, sireHair: sire, damHair: dam });
    expect(late).toEqual(
      buildInheritedHairBlock({ sireHair: sire, damHair: dam, rng: seededHairRandom(99, 'inherited') }),
    );
  });
});

describe('an inherited hair value is held at the limit the reader allows (Equoria-6f3re)', () => {
  // The limit is written here as a plain number on purpose: 8 either way.
  const founder = buildFoundationHairBlock({ rng: seededHairRandom(1, 'limitFounder') });
  const parentAt = value => ({
    ...founder,
    breedingValues: Object.fromEntries(hairTraits.map(trait => [trait, value])),
  });
  const foalOf = (sire, dam, rng) => buildInheritedHairBlock({ sireHair: sire, damHair: dam, rng });
  const drawsFor = parent => {
    const rng = seededHairRandom(1, 'limitFoal');
    let count = 0;
    foalOf(parent, parent, () => {
      count += 1;
      return rng();
    });
    return count;
  };
  const digest = blocks => createHash('sha256').update(JSON.stringify(blocks)).digest('hex');

  it.each([[8], [-8]])('every foal of two parents at %i on every axis can be read back', value => {
    const parent = parentAt(value);
    expect(readHairBlock(parent).state).toBe('current');
    const refused = Array.from({ length: 30 }, (_, i) => i + 1).filter(
      seed => readHairBlock(foalOf(parent, parent, seededHairRandom(seed, 'limitFoal'))).state !== 'current',
    );
    expect(refused).toEqual([]);
  });

  // Seed 1. The values typed below as 8 or -8 were drawn past the limit; the others are the plain sums.
  it.each([
    [
      8,
      {
        maneLength: 8,
        tailLength: 7.6868,
        maneDensity: 7.9378,
        tailDensity: 8,
        forelockDensity: 8,
        feathering: 7.8201,
        hairWave: 7.5428,
        hairSheen: 7.856,
        uprightManeLiability: 7.3223,
        whorlPosition: 7.2365,
        whorlCount: 7.7221,
      },
    ],
    [
      -8,
      {
        maneLength: -7.8882,
        tailLength: -8,
        maneDensity: -8,
        tailDensity: -7.3822,
        forelockDensity: -7.9206,
        feathering: -8,
        hairWave: -8,
        hairSheen: -8,
        uprightManeLiability: -8,
        whorlPosition: -8,
        whorlCount: -8,
      },
    ],
  ])('from parents at %i only a value past the limit moves, and it moves to the limit', (value, expected) => {
    const parent = parentAt(value);
    expect(foalOf(parent, parent, seededHairRandom(1, 'limitFoal')).breedingValues).toEqual(expected);
  });

  it('a foal of a held foal and an ordinary mate can be read back', () => {
    const parent = parentAt(8);
    const held = foalOf(parent, parent, seededHairRandom(1, 'limitFoal'));
    const foal = foalOf(held, founder, seededHairRandom(2, 'limitFoal'));
    expect(foal.status).toBe('current');
    expect(readHairBlock(foal).state).toBe('current');
  });

  it('a line bred for one trait for 40 generations never gives a foal that cannot be read', () => {
    const rng = seededHairRandom(2, 'limitLine:maneLength');
    let herd = Array.from({ length: 12 }, () => buildFoundationHairBlock({ rng }));
    let firstRefusedGeneration = null;
    for (let generation = 1; generation <= 40 && firstRefusedGeneration === null; generation++) {
      herd.sort((a, b) => b.breedingValues.maneLength - a.breedingValues.maneLength);
      const [sireOne, sireTwo, damOne, damTwo] = herd;
      herd = Array.from({ length: 12 }, (_, i) => foalOf(i % 2 ? sireOne : sireTwo, i % 4 < 2 ? damOne : damTwo, rng));
      if (herd.some(foal => readHairBlock(foal).state !== 'current')) {
        firstRefusedGeneration = generation;
      }
    }
    expect(firstRefusedGeneration).toBeNull();
    // The line did reach the limit, so the hold was used.
    expect(Math.max(...herd.map(foal => foal.breedingValues.maneLength))).toBe(8);
  });

  it('a founder drawn past the limit is held as well', () => {
    const highest = buildFoundationHairBlock({
      hairPriorScores: Object.fromEntries(hairTraits.map(trait => [trait, sourced(1000)])),
      rng: () => 1 - 1e-12,
    });
    expect(readHairBlock(highest).state).toBe('current');
    expect(highest.breedingValues).toEqual({
      maneLength: 8,
      tailLength: 8,
      maneDensity: 8,
      tailDensity: 8,
      forelockDensity: 8,
      feathering: 8,
      hairWave: 7.5333,
      hairSheen: 7.5333,
      uprightManeLiability: 7.5353,
      whorlPosition: 8,
      whorlCount: 8,
    });
  });

  // The builders take any roll between 0 and 1, however close to either end.
  it.each([[1e-300], [1 - 2 ** -53]])('a horse’s own part is held as well, founder and foal (roll %d)', roll => {
    const rng = () => roll;
    const drawn = buildFoundationHairBlock({ rng });
    expect(readHairBlock(drawn).state).toBe('current');
    expect(readHairBlock(foalOf(drawn, drawn, rng)).state).toBe('current');
  });

  // The foal of parents at 8 has two more whorls, at four draws each; so it had before the hold.
  it('the hold takes no random draw', () => {
    expect(drawsFor(parentAt(0))).toBe(26);
    expect(drawsFor(parentAt(8))).toBe(34);
  });

  // Both digests were recorded from the code before the hold.
  it('200 founders and 200 foals inside the limit are exactly as they were', () => {
    const founders = Array.from({ length: 200 }, (_, i) =>
      buildFoundationHairBlock({ rng: seededHairRandom(i, 'limitFounder') }),
    );
    const foals = founders.map((sire, i) => foalOf(sire, founders[(i + 1) % 200], seededHairRandom(i, 'limitFoal')));
    expect(digest(founders)).toBe('df8b74a32e03a19b5a7424ba567ece50947035e2767ca3d6879e56ac7ccac75f');
    expect(digest(foals)).toBe('ab151012b3dff86fa3e758ab234639ab340dc8491461709265182952e20abd76');
  });
});

describe('hair is fixed for life: no season, grooming, breakage, rubbing or clipping state', () => {
  const block = buildFoundationHairBlock({ rng: seededHairRandom(5, 'founder') });

  it.each([['season'], ['clipped'], ['breakage'], ['groomingState'], ['rubbing'], ['winterCoat']])(
    'a stored block carrying %s is unreadable',
    key => {
      const read = readHairBlock({ ...block, [key]: true });
      expect(read.state).toBe('unreadable');
      expect(read.problems).toContainEqual({ code: 'unexpectedKey' });
    },
  );

  it.each([['season'], ['clipped'], ['groomingState']])(
    'a stored block whose provenance carries %s is unreadable (provenance is a closed shape)',
    key => {
      const read = readHairBlock({ ...block, provenance: { ...block.provenance, [key]: 'winter' } });
      expect(read.state).toBe('unreadable');
      expect(read.problems).toContainEqual({ code: 'invalidProvenance' });
    },
  );

  it('a quarantined block whose provenance carries an extra field is unreadable too', () => {
    const quarantined = buildInheritedHairBlock({ sireHair: null, damHair: null, rng: () => 0.5 });
    expect(readHairBlock(quarantined).state).toBe('quarantined');
    const read = readHairBlock({ ...quarantined, provenance: { ...quarantined.provenance, season: 'winter' } });
    expect(read.state).toBe('unreadable');
    expect(read.problems).toContainEqual({ code: 'invalidProvenance' });
  });

  it('the realized look is read from the block alone; nothing else is an input', () => {
    expect(realizedHairScores.length).toBe(1);
    expect(realizedHairScores(block)).toEqual(realizedHairScores(JSON.parse(JSON.stringify(block))));
  });

  it('a malformed whorl layout or a wrong model version is unreadable', () => {
    expect(readHairBlock({ ...block, development: { seed: 'xyz', whorls: [] } }).state).toBe('unreadable');
    expect(readHairBlock({ ...block, hairModelVersion: 2 }).problems).toContainEqual({ code: 'wrongHairModelVersion' });
    expect(readHairBlock(undefined)).toEqual({ state: 'missing', block: null, problems: [] });
  });
});
