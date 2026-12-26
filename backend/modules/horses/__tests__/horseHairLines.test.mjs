/**
 * Equoria-yk3fi (owner rulings Q-DESK-1012 A, Q-DESK-643 A, Q-DESK-1134 A,
 * Q-DESK-1142 A): the words for a horse's mane, tail and feathering. Records
 * come from the real founder and foal builders. A constant 0.5 source puts
 * every score exactly on the sourced value it is given, so each expected word
 * below is written by hand. Pure, no database.
 */

import { describe, it, expect } from '@jest/globals';
import {
  buildBreedSeedTendencyRecord,
  buildInheritedTendencyRecord,
  quarantinedTendencyRecord,
  readAppearanceTendencyRecord,
} from '../services/appearanceTendencyRecord.mjs';
import { appearanceTendencyModelVersion } from '../services/appearanceTendencyModel.mjs';
import { curlyBreedName } from '../services/appearanceHairPhenotype.mjs';
import { horseHairLines } from '../services/horseHairLines.mjs';

const colorGenotype = { E_Extension: 'E/e', A_Agouti: 'A/a', W_DominantWhite: 'w/w' };
const mean = { value: 500, status: 'unknown' };
const breedMeans = {
  modelVersion: appearanceTendencyModelVersion,
  bayBlackDistribution: mean,
  sooty: mean,
  pangare: mean,
  flaxen: mean,
};
const middle = () => 0.5;

/** A founder's record with each named hair trait sourced at the given score. */
function founderRecord(scores = {}) {
  const hairPriorScores = Object.fromEntries(
    Object.entries(scores).map(([trait, value]) => [
      trait,
      { value, status: 'gameplayEstimate', source: 'test source' },
    ]),
  );
  const record = buildBreedSeedTendencyRecord({ breedMeans, colorGenotype, hairPriorScores, rng: middle });
  expect(readAppearanceTendencyRecord(record)).toMatchObject({ state: 'current', problems: [] });
  expect(record.hair.status).toBe('current');
  return record;
}

/** The record of a foal whose parents both have the given record. */
function foalRecord(parent) {
  const record = buildInheritedTendencyRecord({
    sireTendencies: parent,
    damTendencies: parent,
    colorGenotype,
    rng: middle,
  });
  expect(record.status).toBe('current');
  return record;
}

const horseWith = (appearanceTendencies, own = {}) => ({
  id: 1,
  name: 'Willow',
  breed: { name: 'Thoroughbred' },
  phenotype: { colorName: 'Bay' },
  appearanceTendencies,
  ...own,
});

/** Long and thick in both, with heavy feathering. */
const richScores = {
  maneLength: 700,
  tailLength: 700,
  maneDensity: 850,
  tailDensity: 850,
  feathering: 925,
};
const richLines = [
  { label: 'Mane', value: 'Long, thick' },
  { label: 'Tail', value: 'Long, thick' },
  { label: 'Feathering', value: 'Heavy' },
];

const chip = value => ({ phenotype: { colorName: 'Bay', advancedMarkings: { sparseManeTailPresent: value } } });

function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe('mane and tail words', () => {
  it.each([
    [200, 'Short, full'],
    [475, 'Medium length, full'],
    [700, 'Long, full'],
    [900, 'Very long, full'],
  ])('says the length of a score of %i', (score, words) => {
    expect(horseHairLines(horseWith(founderRecord({ maneLength: score, tailLength: 200 })))).toEqual([
      { label: 'Mane', value: words },
      { label: 'Tail', value: 'Short, full' },
    ]);
    expect(horseHairLines(horseWith(founderRecord({ maneLength: 200, tailLength: score })))).toEqual([
      { label: 'Mane', value: 'Short, full' },
      { label: 'Tail', value: words },
    ]);
  });

  it.each([
    [150, 'Medium length, sparse'],
    [365, 'Medium length, thin'],
    [550, 'Medium length, full'],
    [850, 'Medium length, thick'],
  ])('says the thickness of a score of %i', (score, words) => {
    expect(horseHairLines(horseWith(founderRecord({ maneDensity: score, tailDensity: 365 })))).toEqual([
      { label: 'Mane', value: words },
      { label: 'Tail', value: 'Medium length, thin' },
    ]);
    expect(horseHairLines(horseWith(founderRecord({ maneDensity: 365, tailDensity: score })))).toEqual([
      { label: 'Mane', value: 'Medium length, thin' },
      { label: 'Tail', value: words },
    ]);
  });
});

describe('feathering', () => {
  const featheringOf = record => horseHairLines(horseWith(record)).filter(line => line.label === 'Feathering');

  it.each([
    [500, []],
    [625, []],
    [775, [{ label: 'Feathering', value: 'Moderate' }]],
    [925, [{ label: 'Feathering', value: 'Heavy' }]],
  ])('shows only Moderate and Heavy, for a founder and a foal (score %i)', (score, expected) => {
    const founder = founderRecord({ feathering: score });
    expect(founder.hair.provenance.axes.feathering).toBe('breedEvidence');
    expect(featheringOf(founder)).toEqual(expected);

    const foal = foalRecord(founder);
    expect(foal.hair.provenance.axes.feathering).toBe('inherited');
    expect(featheringOf(foal)).toEqual(expected);
  });

  it('is left out when the value is only the general default, however high', () => {
    const record = founderRecord({ maneLength: 700 });
    expect(record.hair.provenance.axes.feathering).toBe('populationDefault');
    record.hair.breedingValues.feathering = 4;
    expect(horseHairLines(horseWith(record))).toEqual([
      { label: 'Mane', value: 'Long, full' },
      { label: 'Tail', value: 'Medium length, full' },
    ]);
    // The same value with a source shows: only the source hid it.
    record.hair.provenance.axes.feathering = 'breedEvidence';
    expect(horseHairLines(horseWith(record))).toEqual([
      { label: 'Mane', value: 'Long, full' },
      { label: 'Tail', value: 'Medium length, full' },
      { label: 'Feathering', value: 'Heavy' },
    ]);
  });
});

describe('the "Sparse mane and tail" marking', () => {
  it('keeps each length and makes both sparse', () => {
    const record = founderRecord({ ...richScores, tailLength: 475, tailDensity: 365 });
    expect(horseHairLines(horseWith(record, chip(true)))).toEqual([
      { label: 'Mane', value: 'Long, sparse' },
      { label: 'Tail', value: 'Medium length, sparse' },
      { label: 'Feathering', value: 'Heavy' },
    ]);
  });

  it.each([
    ['false', chip(false)],
    ['a word instead of true', chip('false')],
    ['an empty list of markings', { phenotype: { advancedMarkings: {} } }],
    ['no phenotype', { phenotype: null }],
  ])('changes nothing when it is %s', (_case, own) => {
    expect(horseHairLines(horseWith(founderRecord(richScores), own))).toEqual(richLines);
  });
});

describe('a horse with nothing to say', () => {
  it.each([[undefined], [null], [{}]])('gives no lines for %p', horse => {
    expect(horseHairLines(horse)).toEqual([]);
  });

  it.each([
    ['missing', () => undefined],
    ['null', () => null],
    ['a word', () => 'long'],
    ['a list', () => []],
    ['from another model version', () => ({ ...founderRecord(richScores), modelVersion: 99 })],
    ['quarantined', () => quarantinedTendencyRecord('breedSeed', [{ code: 'noBreedMeans' }])],
    [
      'without hair',
      () => {
        const { hair: _hair, ...record } = founderRecord(richScores);
        return record;
      },
    ],
    [
      'with a damaged hair block',
      () => {
        const record = founderRecord(richScores);
        record.hair.breedingValues.maneLength = 'long';
        return record;
      },
    ],
    ['with an empty hair block', () => ({ ...founderRecord(richScores), hair: {} })],
  ])('gives no lines when the record is %s', (_case, makeRecord) => {
    expect(horseHairLines(horseWith(makeRecord()))).toEqual([]);
    expect(horseHairLines(horseWith(makeRecord(), chip(true)))).toEqual([]);
  });

  it('gives no lines for a foal whose parent has no hair recorded', () => {
    const { hair: _hair, ...hairless } = founderRecord(richScores);
    const foal = buildInheritedTendencyRecord({
      sireTendencies: hairless,
      damTendencies: founderRecord(richScores),
      colorGenotype,
      rng: middle,
    });
    expect(foal.status).toBe('current');
    expect(foal.hair.status).toBe('quarantined');
    expect(horseHairLines(horseWith(foal))).toEqual([]);
  });

  it('gives no lines while the coat genes that would change the words are unread', () => {
    const own = { breed: { name: curlyBreedName } };
    expect(horseHairLines(horseWith(founderRecord(richScores), own))).toEqual([]);
    expect(horseHairLines(horseWith(founderRecord(richScores), { ...own, ...chip(true) }))).toEqual([]);
  });

  it.each([[undefined], [null], [{}]])('keeps the lines of a horse whose breed is %p', breed => {
    expect(horseHairLines(horseWith(founderRecord(richScores), { breed }))).toEqual(richLines);
  });
});

describe('what is never told', () => {
  it('gives only the three labels, in order, with no number, also after a paid test', () => {
    // A wavy, glossy, upright coat has more looks than the three; none may pass.
    const record = founderRecord({ ...richScores, hairWave: 900, hairSheen: 900, uprightManeLiability: 900 });
    for (const colorGeneticsTested of [false, true]) {
      const lines = horseHairLines(horseWith(record, { colorGeneticsTested }));
      expect(lines).toEqual(richLines);
      expect(JSON.stringify(lines)).not.toMatch(/\d/);
    }
  });

  it('leaves the horse unchanged', () => {
    const horse = horseWith(founderRecord(richScores), chip(true));
    const before = JSON.parse(JSON.stringify(horse));
    expect(horseHairLines(deepFreeze(horse))).toHaveLength(3);
    expect(horse).toEqual(before);
  });
});
