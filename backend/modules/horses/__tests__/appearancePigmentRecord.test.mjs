/**
 * Equoria-8xxnf.9: the stored pigment block inside the hidden tendency record.
 * Versioned storage that keeps the four slice 4 tendencies exactly as they
 * were, foundation and foal builders, deterministic legacy seeding from
 * existing shade labels (bounded `legacyInferred` evidence, never an allele),
 * the shade-source precedence (Q-3C), and the reader. Pure, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { createHash } from 'node:crypto';
import {
  awaitsParentPigment,
  buildFoundationPigmentBlock,
  buildInheritedPigmentBlock,
  buildLateInheritedPigmentBlock,
  buildLegacySeedPigmentBlock,
  buildNamedPigmentBlock,
  legacyPigmentEvidence,
  quarantinedPigmentBlock,
  readPigmentBlock,
  realizedPigmentScoresOf,
} from '../services/appearancePigmentRecord.mjs';
import { pigmentModelVersion, pigmentTraits, seededPigmentRandom } from '../services/appearancePigmentModel.mjs';
import {
  buildBreedSeedTendencyRecord,
  buildInheritedTendencyRecord,
  readAppearanceTendencyRecord,
} from '../services/appearanceTendencyRecord.mjs';
import { seededTendencyRandom } from '../services/appearanceTendencyModel.mjs';
import { resolveContinuousFamilyShade } from '../services/appearancePhenotypeNaming.mjs';

const means = {
  modelVersion: 1,
  bayBlackDistribution: { value: 500, status: 'derived' },
  sooty: { value: 420, status: 'derived' },
  pangare: { value: 359, status: 'unknown' },
  flaxen: { value: 380, status: 'override' },
};
const v1Record = values => ({
  recordVersion: 1,
  modelVersion: 1,
  status: 'current',
  values,
  provenance: { kind: 'breedSeed' },
  problems: [],
});
const fourValues = { bayBlackDistribution: 300, sooty: 600, pangare: 200, flaxen: 700 };
const average = list => list.reduce((sum, x) => sum + x, 0) / list.length;
const legacy = (horseId, phenotype, rabicanoPrevalence = 0.05) =>
  buildLegacySeedPigmentBlock({ horseId, phenotype, rabicanoPrevalence });

describe('foundation and foal pigment blocks', () => {
  it('a foundation block is current, versioned and names the source of every axis', () => {
    const block = buildFoundationPigmentBlock({ rabicanoPrevalence: 0.07, rng: seededPigmentRandom(1, 'test') });
    expect(block).toMatchObject({ pigmentModelVersion, status: 'current', problems: [] });
    expect(Object.keys(block.breedingValues)).toEqual(pigmentTraits);
    expect(Object.keys(block.residuals)).toEqual(pigmentTraits);
    expect(block.provenance.kind).toBe('breedSeed');
    expect(block.provenance.axes.pheomelaninDepth).toBe('populationDefault');
    expect(block.provenance.axes.rabicanoLiability).toBe('breedPrevalence');
    expect(readPigmentBlock(block).state).toBe('current');
  });

  it('a foal inherits from its parents’ breeding values; a parent without a current block quarantines it', () => {
    const sire = buildFoundationPigmentBlock({ rng: seededPigmentRandom(2, 'test') });
    const dam = buildFoundationPigmentBlock({ rng: seededPigmentRandom(3, 'test') });
    const foal = buildInheritedPigmentBlock({
      sirePigment: sire,
      damPigment: dam,
      rng: seededPigmentRandom(4, 'test'),
    });
    expect(foal.status).toBe('current');
    expect(foal.provenance).toEqual({
      kind: 'inherited',
      axes: Object.fromEntries(pigmentTraits.map(trait => [trait, 'inherited'])),
    });
    for (const [label, sirePigment] of [
      ['missing', undefined],
      ['quarantined', quarantinedPigmentBlock('breedSeed', [])],
      ['unreadable', { ...sire, residuals: null }],
    ]) {
      const waiting = buildInheritedPigmentBlock({ sirePigment, damPigment: dam, rng: seededPigmentRandom(5, 't') });
      expect(waiting).toEqual(
        quarantinedPigmentBlock('inherited', [{ code: 'parentPigmentNotCurrent', parent: 'sire', state: label }]),
      );
      expect(awaitsParentPigment(waiting)).toBe(true);
    }
    expect(awaitsParentPigment(foal)).toBe(false);
    expect(awaitsParentPigment(quarantinedPigmentBlock('inherited', [{ code: 'buildFailed' }]))).toBe(false);
  });

  it('the late foal block is deterministic per horse and follows the birth rule', () => {
    const sire = buildFoundationPigmentBlock({ rng: seededPigmentRandom(6, 'test') });
    const dam = buildFoundationPigmentBlock({ rng: seededPigmentRandom(7, 'test') });
    const late = buildLateInheritedPigmentBlock({ horseId: 99, sirePigment: sire, damPigment: dam });
    expect(late).toEqual(buildLateInheritedPigmentBlock({ horseId: 99, sirePigment: sire, damPigment: dam }));
    expect(late).toEqual(
      buildInheritedPigmentBlock({
        sirePigment: sire,
        damPigment: dam,
        rng: seededPigmentRandom(99, 'lateInherited'),
      }),
    );
    expect(buildLateInheritedPigmentBlock({ horseId: 100, sirePigment: sire, damPigment: dam })).not.toEqual(late);
  });

  it('a failing random source quarantines the block instead of throwing', () => {
    const failing = () => {
      throw new Error('rng down');
    };
    expect(buildFoundationPigmentBlock({ rng: failing })).toEqual(
      quarantinedPigmentBlock('breedSeed', [{ code: 'buildFailed', message: 'rng down' }]),
    );
  });
});

describe('an inherited pigment value is held at the limit the reader allows (Equoria-6f3re)', () => {
  // The limit is written here as a plain number on purpose: 8 either way.
  const founder = buildFoundationPigmentBlock({ rng: seededPigmentRandom(1, 'limitFounder') });
  const parentAt = value => ({
    ...founder,
    breedingValues: Object.fromEntries(pigmentTraits.map(trait => [trait, value])),
  });
  const foalOf = (sire, dam, rng) => buildInheritedPigmentBlock({ sirePigment: sire, damPigment: dam, rng });
  const drawsFor = parent => {
    const rng = seededPigmentRandom(1, 'limitFoal');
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
    expect(readPigmentBlock(parent).state).toBe('current');
    const refused = Array.from({ length: 30 }, (_, i) => i + 1).filter(
      seed => readPigmentBlock(foalOf(parent, parent, seededPigmentRandom(seed, 'limitFoal'))).state !== 'current',
    );
    expect(refused).toEqual([]);
  });

  // Seed 1. The values typed below as 8 or -8 were drawn past the limit; the others are the plain sums.
  it.each([
    [
      8,
      {
        pheomelaninDepth: 8,
        pheomelaninHue: 7.6692,
        eumelaninDepth: 8,
        pigmentSaturation: 7.6565,
        maneTailContrast: 7.725,
        sunFadeLiability: 8,
        rabicanoLiability: 7.756,
      },
    ],
    [
      -8,
      {
        pheomelaninDepth: -7.5666,
        pheomelaninHue: -8,
        eumelaninDepth: -7.9089,
        pigmentSaturation: -8,
        maneTailContrast: -8,
        sunFadeLiability: -7.8794,
        rabicanoLiability: -8,
      },
    ],
  ])('from parents at %i only a value past the limit moves, and it moves to the limit', (value, expected) => {
    const parent = parentAt(value);
    expect(foalOf(parent, parent, seededPigmentRandom(1, 'limitFoal')).breedingValues).toEqual(expected);
  });

  it('a foal of a held foal and an ordinary mate can be read back', () => {
    const parent = parentAt(8);
    const held = foalOf(parent, parent, seededPigmentRandom(1, 'limitFoal'));
    const foal = foalOf(held, founder, seededPigmentRandom(2, 'limitFoal'));
    expect(foal.status).toBe('current');
    expect(readPigmentBlock(foal).state).toBe('current');
  });

  it('a line bred for one trait for 40 generations never gives a foal that cannot be read', () => {
    const rng = seededPigmentRandom(1, 'limitLine:pheomelaninDepth');
    let herd = Array.from({ length: 12 }, () => buildFoundationPigmentBlock({ rng }));
    let firstRefusedGeneration = null;
    for (let generation = 1; generation <= 40 && firstRefusedGeneration === null; generation++) {
      herd.sort((a, b) => b.breedingValues.pheomelaninDepth - a.breedingValues.pheomelaninDepth);
      const [sireOne, sireTwo, damOne, damTwo] = herd;
      herd = Array.from({ length: 12 }, (_, i) => foalOf(i % 2 ? sireOne : sireTwo, i % 4 < 2 ? damOne : damTwo, rng));
      if (herd.some(foal => readPigmentBlock(foal).state !== 'current')) {
        firstRefusedGeneration = generation;
      }
    }
    expect(firstRefusedGeneration).toBeNull();
    // The line did reach the limit, so the hold was used.
    expect(Math.max(...herd.map(foal => foal.breedingValues.pheomelaninDepth))).toBe(8);
  });

  it('a founder drawn past the limit is held as well', () => {
    const highest = buildFoundationPigmentBlock({
      rabicanoPrevalence: 1,
      pigmentPriorScores: Object.fromEntries(pigmentTraits.map(trait => [trait, { value: 1000 }])),
      rng: () => 1 - 1e-12,
    });
    expect(readPigmentBlock(highest).state).toBe('current');
    expect(highest.breedingValues).toEqual({
      pheomelaninDepth: 8,
      pheomelaninHue: 8,
      eumelaninDepth: 8,
      pigmentSaturation: 8,
      maneTailContrast: 8,
      sunFadeLiability: 6.5241,
      rabicanoLiability: 6.6075,
    });
  });

  // The builders take any roll between 0 and 1, however close to either end.
  it.each([[1e-300], [1 - 2 ** -53]])('a horse’s own part is held as well, founder and foal (roll %d)', roll => {
    const rng = () => roll;
    const drawn = buildFoundationPigmentBlock({ rng });
    expect(readPigmentBlock(drawn).state).toBe('current');
    expect(readPigmentBlock(foalOf(drawn, drawn, rng)).state).toBe('current');
  });

  it('the hold takes no random draw', () => {
    expect(drawsFor(parentAt(0))).toBe(14);
    expect(drawsFor(parentAt(8))).toBe(14);
  });

  // Both digests were recorded from the code before the hold.
  it('200 founders and 200 foals inside the limit are exactly as they were', () => {
    const founders = Array.from({ length: 200 }, (_, i) =>
      buildFoundationPigmentBlock({ rng: seededPigmentRandom(i, 'limitFounder') }),
    );
    const foals = founders.map((sire, i) => foalOf(sire, founders[(i + 1) % 200], seededPigmentRandom(i, 'limitFoal')));
    expect(digest(founders)).toBe('564bd2fb748a6745b2733d11b9f4a0da7214c8162e5a0cc26a5ef3d91a43bb4d');
    expect(digest(foals)).toBe('54bbbf7280c44957cef7b92ae98b6ec5d4a68d5f2cf3ba3a71e6a0d4a3e3c37a');
  });
});

describe('a new horse’s block fits the color it is given (Equoria-8xxnf.36)', () => {
  const named = (phenotype, seed, extra = {}) =>
    buildNamedPigmentBlock({ phenotype, rabicanoPrevalence: 0.05, rng: seededPigmentRandom(seed, 'named'), ...extra });

  it('stays inside what the name states, and says which axes that name decided', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const block = named({ colorName: 'Blood Bay', modifiers: { isRabicano: false } }, seed);
      const scores = realizedPigmentScoresOf(block);
      expect(scores.pheomelaninDepth).toBeGreaterThanOrEqual(400);
      expect(scores.pheomelaninDepth).toBeLessThanOrEqual(599);
      expect(scores.pigmentSaturation).toBeGreaterThanOrEqual(700);
      expect(scores.rabicanoLiability).toBeLessThanOrEqual(499);
      expect(block.provenance).toEqual({
        kind: 'breedSeed',
        axes: {
          pheomelaninDepth: 'legacyInferred',
          pheomelaninHue: 'populationDefault',
          eumelaninDepth: 'populationDefault',
          pigmentSaturation: 'legacyInferred',
          maneTailContrast: 'populationDefault',
          sunFadeLiability: 'populationDefault',
          rabicanoLiability: 'legacyInferred',
        },
      });
    }
  });

  it('keeps a breed’s sourced average for the axes the name leaves open', () => {
    const pigmentPriorScores = { eumelaninDepth: { value: 700 } };
    const scores = Array.from(
      { length: 1500 },
      (_, seed) =>
        realizedPigmentScoresOf(named({ colorName: 'Liver Chestnut' }, seed, { pigmentPriorScores })).eumelaninDepth,
    );
    const plain = Array.from(
      { length: 1500 },
      (_, seed) => realizedPigmentScoresOf(named({ colorName: 'Liver Chestnut' }, seed)).eumelaninDepth,
    );
    expect(average(scores) - average(plain)).toBeGreaterThan(190);
    expect(average(scores) - average(plain)).toBeLessThan(210);
    expect(named({ colorName: 'Liver Chestnut' }, 1, { pigmentPriorScores }).provenance.axes.eumelaninDepth).toBe(
      'breedEvidence',
    );
  });

  it('when no draw lands inside the bounds the horse gets the free draw, not a quarantined block', () => {
    // This source always draws the lowest edge of the band, which rounds just outside it every time.
    const lowest = () => 1e-6;
    const block = named({ colorName: 'Golden Chestnut' }, 1, { rng: lowest });
    expect(block).toEqual(buildFoundationPigmentBlock({ rabicanoPrevalence: 0.05, rng: lowest }));
    expect(block.status).toBe('current');
    expect(block.provenance.axes.pheomelaninDepth).toBe('populationDefault');
  });

  it('when the draw says the bounds cannot be reached the horse gets the free draw as well', () => {
    // No breed average can put a name out of reach today, so the first roll raises the draw's own error.
    const rolls = [
      () => {
        throw new Error('pigmentBoundsUnreachable');
      },
    ];
    const block = named({ colorName: 'Liver Chestnut' }, 1, { rng: () => (rolls.pop() ?? (() => 0.5))() });
    expect(block).toEqual(buildFoundationPigmentBlock({ rabicanoPrevalence: 0.05, rng: () => 0.5 }));
    expect(block.status).toBe('current');
  });

  it('only a failing random source quarantines it', () => {
    const failing = () => {
      throw new Error('rng down');
    };
    // It fails once and works again: still a failure, never quietly a free draw.
    const rolls = [failing];
    const failingOnce = () => (rolls.pop() ?? (() => 0.5))();
    for (const [rng, message] of [
      [failing, 'rng down'],
      [failingOnce, 'rng down'],
      [() => Number.NaN, 'pigmentDrawExhausted'],
    ]) {
      expect(named({ colorName: 'Liver Chestnut' }, 1, { rng })).toEqual(
        quarantinedPigmentBlock('breedSeed', [{ code: 'buildFailed', message }]),
      );
    }
  });
});

describe('the reader', () => {
  const good = buildFoundationPigmentBlock({ rng: seededPigmentRandom(8, 'test') });

  it('names every state and refuses a malformed block', () => {
    expect(readPigmentBlock(undefined).state).toBe('missing');
    expect(readPigmentBlock(quarantinedPigmentBlock('legacySeed', [])).state).toBe('quarantined');
    for (const bad of [
      { ...good, pigmentModelVersion: 2 },
      { ...good, status: 'guess' },
      { ...good, breedingValues: { ...good.breedingValues, eumelaninDepth: 9 } },
      { ...good, breedingValues: { ...good.breedingValues, extra: 0 } },
      { ...good, residuals: { ...good.residuals, sunFadeLiability: '0.1' } },
      { ...good, provenance: { kind: 'breedSeed', axes: { ...good.provenance.axes, maneTailContrast: 'guess' } } },
      { ...good, provenance: { kind: 'measured', axes: good.provenance.axes } },
      { ...good, secret: 1 },
      { ...quarantinedPigmentBlock('inherited', []), breedingValues: good.breedingValues },
      [],
    ]) {
      expect(readPigmentBlock(bad).state).toBe('unreadable');
    }
    expect(realizedPigmentScoresOf(good)).toEqual(expect.objectContaining({ pheomelaninDepth: expect.any(Number) }));
    expect(realizedPigmentScoresOf(quarantinedPigmentBlock('inherited', []))).toBeNull();
  });
});

describe('the versioned tendency record keeps the four slice 4 tendencies and adds the pigment block', () => {
  it('a v1 record without pigment stays readable with its four values untouched', () => {
    const read = readAppearanceTendencyRecord(v1Record(fourValues));
    expect(read.state).toBe('current');
    expect(read.record.values).toEqual(fourValues);
    expect(read.record.pigment).toBeUndefined();
  });

  it('a foundation record carries the same four values it always did plus a current pigment block', () => {
    const built = buildBreedSeedTendencyRecord({
      breedMeans: means,
      colorGenotype: { A_Agouti: 'a/a' },
      rabicanoPrevalence: 0.07,
      rng: () => 0.5,
    });
    expect(built.values).toEqual({ bayBlackDistribution: 500, sooty: 420, pangare: 359, flaxen: 380 });
    expect(built.pigment.status).toBe('current');
    expect(built.pigment.provenance.axes.rabicanoLiability).toBe('breedPrevalence');
    expect(readAppearanceTendencyRecord(built).state).toBe('current');
  });

  it('a foal record inherits pigment from its parents’ blocks, and waits when a parent has none', () => {
    const rng = seededTendencyRandom('parents', 'test');
    const sire = buildBreedSeedTendencyRecord({ breedMeans: means, colorGenotype: null, rng });
    const dam = buildBreedSeedTendencyRecord({ breedMeans: means, colorGenotype: null, rng });
    const foal = buildInheritedTendencyRecord({ sireTendencies: sire, damTendencies: dam, rng });
    expect(foal.status).toBe('current');
    expect(foal.pigment.status).toBe('current');
    const waiting = buildInheritedTendencyRecord({ sireTendencies: sire, damTendencies: v1Record(fourValues), rng });
    expect(waiting.status).toBe('current');
    expect(waiting.pigment).toEqual(
      quarantinedPigmentBlock('inherited', [{ code: 'parentPigmentNotCurrent', parent: 'dam', state: 'missing' }]),
    );
  });

  it('a pigment block that fails validation is ignored as absent; the four tendencies stay readable', () => {
    const built = buildBreedSeedTendencyRecord({ breedMeans: means, colorGenotype: null, rng: () => 0.4 });
    const { pigment: _valid, ...withoutPigment } = built;
    for (const [pigment, code] of [
      [null, 'notAnObject'],
      [{ ...built.pigment, status: 'x' }, 'unknownStatus'],
      // A block from a future pigment model this code cannot read.
      [
        { ...built.pigment, pigmentModelVersion: pigmentModelVersion + 1, breedingValues: { newAxis: 1 } },
        'wrongPigmentModelVersion',
      ],
    ]) {
      const read = readAppearanceTendencyRecord({ ...built, pigment });
      expect(read.state).toBe('current');
      expect(read.record).toEqual(withoutPigment);
      expect(read.record.values).toEqual(built.values);
      expect(read.ignoredPigment.map(problem => problem.code)).toContain(code);
    }
    expect(readAppearanceTendencyRecord(built).ignoredPigment).toBeUndefined();
  });

  it('a foal of a parent with an unreadable pigment block still inherits its four tendencies; its pigment waits', () => {
    const rng = seededTendencyRandom('unreadablePigmentParents', 'test');
    const sire = buildBreedSeedTendencyRecord({ breedMeans: means, colorGenotype: null, rng });
    const dam = buildBreedSeedTendencyRecord({ breedMeans: means, colorGenotype: null, rng });
    const futureDam = { ...dam, pigment: { ...dam.pigment, pigmentModelVersion: pigmentModelVersion + 1 } };
    const foal = buildInheritedTendencyRecord({ sireTendencies: sire, damTendencies: futureDam, rng });
    expect(foal.status).toBe('current');
    expect(Object.keys(foal.values)).toEqual(Object.keys(dam.values));
    expect(awaitsParentPigment(foal.pigment)).toBe(true);
  });

  it('a pigment block on a quarantined record still makes that record unreadable', () => {
    const built = buildBreedSeedTendencyRecord({ breedMeans: means, colorGenotype: null, rng: () => 0.4 });
    expect(readAppearanceTendencyRecord({ ...built, status: 'quarantined', values: null, problems: [] }).state).toBe(
      'unreadable',
    );
  });
});

describe('legacy shade labels seed bounded legacyInferred evidence (spec §17)', () => {
  const nameCases = [
    ['Chestnut', 'Light Chestnut'],
    ['Chestnut', 'Golden Chestnut'],
    ['Chestnut', 'Standard Chestnut'],
    ['Chestnut', 'Red Chestnut'],
    ['Chestnut', 'Dark Chestnut'],
    ['Chestnut', 'Liver Chestnut'],
    ['Palomino', 'Isabella Palomino'],
    ['Palomino', 'Light Palomino'],
    ['Palomino', 'Classic Palomino'],
    ['Palomino', 'Golden Palomino'],
    ['Palomino', 'Dark Palomino'],
    ['Palomino', 'Chocolate Palomino'],
    ['Buckskin', 'Buttermilk Buckskin'],
    ['Buckskin', 'Classic Buckskin'],
    ['Buckskin', 'Golden Buckskin'],
    ['Buckskin', 'Copper Buckskin'],
    ['Bay', 'Honey Bay'],
    ['Bay', 'Golden Bay'],
    ['Bay', 'Standard Bay'],
    ['Bay', 'Blood Bay'],
    ['Bay', 'Copper Bay'],
    ['Bay', 'Mahogany Bay'],
    ['Seal Brown', 'Light Seal Brown'],
    ['Seal Brown', 'Standard Seal Brown'],
    ['Seal Brown', 'Dark Seal Brown'],
    ['Black', 'Fading Black'],
    ['Black', 'Nonfading Black'],
  ];

  it.each(nameCases)('a %s horse named %s keeps that name under the dark classifier', (family, colorName) => {
    for (let horseId = 1; horseId <= 40; horseId++) {
      const block = legacy(horseId, { colorName, shade: 'standard' });
      expect(block.status).toBe('current');
      const scores = realizedPigmentScoresOf(block);
      const named = resolveContinuousFamilyShade(family, {
        pheomelaninDepth: scores.pheomelaninDepth,
        saturation: scores.pigmentSaturation,
        eumelaninDepth: scores.eumelaninDepth,
        sunFaded: scores.sunFadeLiability >= 500,
      });
      expect(named.colorName).toBe(colorName);
    }
  });

  it('marks only the axes the label states as legacyInferred; the rest keep their prior source', () => {
    const liver = legacy(1, { colorName: 'Liver Chestnut' });
    expect(liver.provenance).toMatchObject({ kind: 'legacySeed', labelSource: 'colorName' });
    expect(liver.provenance.axes.pheomelaninDepth).toBe('legacyInferred');
    expect(liver.provenance.axes.eumelaninDepth).toBe('populationDefault');
    expect(liver.provenance.axes.sunFadeLiability).toBe('populationDefault');
    const blood = legacy(2, { colorName: 'Blood Bay' });
    expect(blood.provenance.axes.pigmentSaturation).toBe('legacyInferred');
  });

  // Equoria-jrqpy (owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084; they authorise this change). Old
  // contract: Sealskin was a second name that seeded no axis. New contract: the name is gone.
  it('Wild Bay states black distribution only, so it seeds no pigment axis', () => {
    for (const colorName of ['Wild Bay', 'Dapple Grey', 'Dominant White']) {
      const block = legacy(3, { colorName });
      expect(Object.values(block.provenance.axes)).not.toContain('legacyInferred');
      expect(block.provenance.labelSource).toBe('none');
    }
  });

  // Recorded on 8df355c3d, before the new-horse block shared this loop (Equoria-8xxnf.36).
  it('200 older horses keep exactly the block they always had', () => {
    const names = [
      'Liver Chestnut',
      'Standard Bay',
      'Blood Bay',
      'Wild Bay',
      'Black Seal Brown',
      'Nonfading Black',
      'Dapple Grey',
      'Golden Buckskin',
    ];
    const blocks = Array.from({ length: 200 }, (_, i) =>
      legacy(i + 1, { colorName: names[i % 8], shade: 'standard', modifiers: { isRabicano: i % 3 === 0 } }),
    );
    expect(createHash('sha256').update(JSON.stringify(blocks)).digest('hex')).toBe(
      'c255d88ea14dbaf63cf63d2665f60a873e658cadb5c4ed805a68d140c68a5454',
    );
  });

  it('is deterministic, and the bounded draws still vary between horses', () => {
    expect(legacy(42, { colorName: 'Golden Bay' })).toEqual(legacy(42, { colorName: 'Golden Bay' }));
    const depths = Array.from(
      { length: 60 },
      (_, i) => realizedPigmentScoresOf(legacy(i, { colorName: 'Golden Bay' })).pheomelaninDepth,
    );
    expect(new Set(depths).size).toBeGreaterThan(30);
    expect(Math.min(...depths)).toBeGreaterThanOrEqual(200);
    expect(Math.max(...depths)).toBeLessThanOrEqual(399);
  });

  it('a rare stated combination (Liver Chestnut with rabicano in a 5% breed) is seeded for every horse', () => {
    for (let horseId = 1; horseId <= 60; horseId++) {
      const block = legacy(horseId, { colorName: 'Liver Chestnut', modifiers: { isRabicano: true } });
      expect(block.status).toBe('current');
      const scores = realizedPigmentScoresOf(block);
      expect(scores.pheomelaninDepth).toBeGreaterThanOrEqual(900);
      expect(scores.rabicanoLiability).toBeGreaterThanOrEqual(500);
    }
  });

  it('a legacy rabicano flag bounds the rabicano liability; no flag leaves the breed prior', () => {
    const shown = legacy(5, { colorName: 'Bay', modifiers: { isRabicano: true } });
    const hidden = legacy(5, { colorName: 'Bay', modifiers: { isRabicano: false } });
    expect(realizedPigmentScoresOf(shown).rabicanoLiability).toBeGreaterThanOrEqual(500);
    expect(realizedPigmentScoresOf(hidden).rabicanoLiability).toBeLessThan(500);
    expect(shown.provenance.axes.rabicanoLiability).toBe('legacyInferred');
    expect(legacy(5, { colorName: 'Bay' }).provenance.axes.rabicanoLiability).toBe('breedPrevalence');
  });
});

// Q-3C and Equoria-u7xr5.3 (owner ruling 2026-12-03 #2): Horse.phenotype.shade is the
// only stored shade. The standalone column is retired; its migration moved a shade found
// only there into the phenotype, so the same evidence now comes from the phenotype shade.
describe('shade source (Q-3C: the phenotype shade is the only shade)', () => {
  it('the phenotype shade is the statement', () => {
    const evidence = legacyPigmentEvidence({ phenotype: { colorName: 'Bay', shade: 'light' } });
    expect(evidence).toEqual({
      bounds: { pheomelaninDepth: [200, 399] },
      labelSource: 'phenotypeShade',
      label: 'Golden Bay',
    });
  });

  it('a shade the migration moved into the phenotype gives the evidence the column gave', () => {
    expect(legacyPigmentEvidence({ phenotype: { colorName: 'Bay', shade: 'dark' } })).toEqual({
      bounds: { pheomelaninDepth: [800, 1000] },
      labelSource: 'phenotypeShade',
      label: 'Mahogany Bay',
    });
    // Chestnut 'dark' named Dark or Liver Chestnut: the evidence is the union of both bands.
    expect(legacyPigmentEvidence({ phenotype: { colorName: 'Chestnut', shade: 'dark' } }).bounds).toEqual({
      pheomelaninDepth: [750, 1000],
    });
  });

  it('a horse with no phenotype shade stays unknown', () => {
    for (const phenotype of [{ colorName: 'Bay' }, { colorName: 'Bay', shade: 'standard' }, null, 'corrupt']) {
      expect(legacyPigmentEvidence({ phenotype })).toEqual({
        bounds: {},
        labelSource: 'none',
        label: null,
      });
    }
  });

  it('a full shade name is the statement, whatever the shade field says', () => {
    expect(
      legacyPigmentEvidence({
        phenotype: { colorName: 'Copper Buckskin', shade: 'cream' },
      }),
    ).toEqual({ bounds: { pheomelaninDepth: [750, 1000] }, labelSource: 'colorName', label: 'Copper Buckskin' });
  });

  it('dark parents produce darker foals than light parents across a seeded cohort, with exceptions', () => {
    const cohort = (colorName, label) => {
      const parents = Array.from({ length: 40 }, (_, i) => legacy(i + 1, { colorName }));
      const rng = seededPigmentRandom(label, 'cohort');
      return Array.from({ length: 20 }, (_, i) =>
        buildInheritedPigmentBlock({ sirePigment: parents[2 * i], damPigment: parents[2 * i + 1], rng }),
      ).map(block => realizedPigmentScoresOf(block).pheomelaninDepth);
    };
    const darkFoals = cohort('Liver Chestnut', 'dark');
    const lightFoals = cohort('Light Chestnut', 'light');
    expect(average(darkFoals)).toBeGreaterThan(average(lightFoals) + 150);
    expect(Math.min(...darkFoals)).toBeLessThan(900);
  });
});
