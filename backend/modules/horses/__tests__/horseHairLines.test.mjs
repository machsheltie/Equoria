/**
 * Equoria-yk3fi (owner rulings Q-DESK-1012 A, Q-DESK-643 A, Q-DESK-1134 A,
 * Q-DESK-1142 A): the words for a horse's mane, tail and feathering. Records
 * come from the real founder and foal builders. A constant 0.5 source puts
 * every score exactly on the sourced value it is given, so each expected word
 * below is written by hand. Pure, no database.
 *
 * Equoria-aferp (Q-DESK-1013 A): the coat texture words, and the hair a curl
 * gene thins. Genes come from real stored records through the real resolver.
 */

import { describe, it, expect } from '@jest/globals';
import {
  buildBreedSeedTendencyRecord,
  buildInheritedTendencyRecord,
  quarantinedTendencyRecord,
  readAppearanceTendencyRecord,
} from '../services/appearanceTendencyRecord.mjs';
import { appearanceTendencyModelVersion } from '../services/appearanceTendencyModel.mjs';
import { createEmptyAppearanceGenome } from '../services/appearanceGenome.mjs';
import { buildGenomeNativeRecord, sexChromosomesFor } from '../services/appearanceGenomeRecord.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { resolveAppearanceGenome } from '../services/appearanceMolecularResolver.mjs';
import { variantRegistry } from '../services/appearanceVariantRegistry.mjs';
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

const fineHaired = 'CURLY_KRT25';
const fullHaired = 'CURLY_SP6';
const brindle = 'MBTPS2_BR1';

/** What the real resolver reads for a mare with these genes on each chromosome copy. */
function genesOf(copyA = [], copyB = []) {
  const genome = createEmptyAppearanceGenome({ sexChromosomes: sexChromosomesFor('Mare') });
  genome.migrationProvenance = 'founderGenerated';
  const callsOn = (ids, chromosome) =>
    ids
      .filter(id => variantRegistry[id].chromosome === chromosome)
      .map(variantId => ({ variantId, phaseQuality: 'DIRECT', ...registryCallRepresentation(variantId) }));
  for (const chromosome of new Set([...copyA, ...copyB].map(id => variantRegistry[id].chromosome))) {
    genome.chromosomes[chromosome] = {
      copies: [
        { copyId: 'A', phasedVariants: callsOn(copyA, chromosome) },
        { copyId: 'B', phasedVariants: callsOn(copyB, chromosome) },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
  }
  const built = buildGenomeNativeRecord(genome);
  expect(built.status).toBe('built');
  const read = resolveAppearanceGenome(built.record, { colorGenotype: built.colorGenotype, sex: 'Mare' });
  expect(read.status).toBe('resolved');
  return { interpretation: read.interpretation };
}

const curly = { breed: { name: curlyBreedName } };
const linesWith = (mane, tail, ...rest) => [
  { label: 'Mane', value: mane },
  { label: 'Tail', value: tail },
  { label: 'Feathering', value: 'Heavy' },
  ...rest,
];
const texture = value => ({ label: 'Coat texture', value });

describe('coat texture, once the genes are given', () => {
  it.each([
    ['one fine-haired copy', [fineHaired], [], 'Long, full', 'Curly'],
    ['two fine-haired copies', [fineHaired], [fineHaired], 'Long, sparse', 'Curly'],
    ['one full-haired copy', [fullHaired], [], 'Long, thick', 'Curly'],
    ['two full-haired copies', [fullHaired], [fullHaired], 'Long, thick', 'Curly'],
    ['one of each', [fineHaired], [fullHaired], 'Long, full', 'Curly'],
    ['neither', [], [], 'Long, thick', 'Straight'],
  ])('an American Bashkir Curly with %s', (_case, copyA, copyB, words, coat) => {
    expect(horseHairLines(horseWith(founderRecord(richScores), curly), genesOf(copyA, copyB))).toEqual(
      linesWith(words, words, texture(coat)),
    );
  });

  it('an American Bashkir Curly with a wavy coat reads Straight', () => {
    const wavy = founderRecord({ ...richScores, hairWave: 900 });
    expect(horseHairLines(horseWith(wavy, curly), genesOf())).toEqual(
      linesWith('Long, thick', 'Long, thick', texture('Straight')),
    );
  });

  it.each([
    ['straight', 200],
    ['wavy', 900],
  ])('another breed with a %s coat gets no Coat texture', (_case, hairWave) => {
    const record = founderRecord({ ...richScores, hairWave });
    expect(horseHairLines(horseWith(record), genesOf())).toEqual(richLines);
    expect(horseHairLines(horseWith(record, { breed: null }), genesOf())).toEqual(richLines);
  });

  it('another horse that is curly says so', () => {
    const record = founderRecord(richScores);
    expect(horseHairLines(horseWith(record), genesOf([fineHaired]))).toEqual(
      linesWith('Long, full', 'Long, full', texture('Curly')),
    );
    expect(horseHairLines(horseWith(record, { breed: null }), genesOf([fullHaired]))).toEqual(
      linesWith('Long, thick', 'Long, thick', texture('Curly')),
    );
  });

  it('keeps Coat texture last when there is no feathering to show', () => {
    const record = founderRecord({ maneLength: 700, tailLength: 200 });
    expect(horseHairLines(horseWith(record, curly), genesOf([fullHaired]))).toEqual([
      { label: 'Mane', value: 'Long, full' },
      { label: 'Tail', value: 'Short, full' },
      texture('Curly'),
    ]);
  });

  it('the "Sparse mane and tail" marking still makes both sparse', () => {
    const record = founderRecord(richScores);
    const sparseCurly = horseWith(record, { ...curly, ...chip(true) });
    for (const copies of [[fineHaired], [fullHaired]]) {
      expect(horseHairLines(sparseCurly, genesOf(copies))).toEqual(
        linesWith('Long, sparse', 'Long, sparse', texture('Curly')),
      );
    }
    expect(horseHairLines(sparseCurly, genesOf())).toEqual(
      linesWith('Long, sparse', 'Long, sparse', texture('Straight')),
    );
    expect(horseHairLines(horseWith(record, chip(true)), genesOf())).toEqual(linesWith('Long, sparse', 'Long, sparse'));
  });

  it('never names the stripes of a brindle coat; two copies thin the mane and tail', () => {
    const horse = horseWith(founderRecord(richScores));
    expect(horseHairLines(horse, genesOf([brindle]))).toEqual(richLines);
    expect(horseHairLines(horse, genesOf([brindle], [brindle]))).toEqual(linesWith('Long, sparse', 'Long, sparse'));
  });

  it('gives no gene name and no number, also after a paid test, and changes nothing', () => {
    const record = founderRecord({ ...richScores, hairWave: 900, hairSheen: 900, uprightManeLiability: 900 });
    const genes = genesOf([fineHaired, brindle], [fullHaired]);
    const horse = horseWith(record, { ...curly, colorGeneticsTested: true });
    const before = JSON.parse(JSON.stringify({ horse, genes }));
    const lines = horseHairLines(deepFreeze(horse), deepFreeze(genes));
    expect(lines).toEqual(linesWith('Long, full', 'Long, full', texture('Curly')));
    expect(JSON.stringify(lines)).not.toMatch(/\d|KRT|SP6|BR1|stripe|type/i);
    expect({ horse, genes }).toEqual(before);
  });
});

describe('genes that cannot be read', () => {
  const missingCopies = () => {
    const { interpretation } = genesOf([fineHaired]);
    return { ...interpretation, hairStructure: { ...interpretation.hairStructure, curlyKrt25: { copies: null } } };
  };

  it.each([
    ['not given', () => undefined],
    ['null', () => null],
    ['empty', () => ({})],
    ['refused by the resolver', () => resolveAppearanceGenome(null, { colorGenotype, sex: 'Mare' }).interpretation],
    ['without a curl count', missingCopies],
  ])('%s: an American Bashkir Curly gets no lines, another breed its lines without genes', (_case, make) => {
    const options = { interpretation: make() };
    expect(horseHairLines(horseWith(founderRecord(richScores), curly), options)).toEqual([]);
    expect(horseHairLines(horseWith(founderRecord(richScores)), options)).toEqual(richLines);
  });

  const withCurlCounts = (krt25, sp6) => {
    const { interpretation } = genesOf();
    const hairStructure = { ...interpretation.hairStructure, curlyKrt25: { copies: krt25 }, curlySp6: { copies: sp6 } };
    return { interpretation: { ...interpretation, hairStructure } };
  };

  it.each([
    [-1, 0],
    [3, 0],
    [1.5, 0],
    [0, -1],
    [0, 3],
    [0, 1.5],
  ])('curl counts of %p and %p are not read as Curly or Straight', (krt25, sp6) => {
    const options = withCurlCounts(krt25, sp6);
    expect(horseHairLines(horseWith(founderRecord(richScores), curly), options)).toEqual([]);
    expect(horseHairLines(horseWith(founderRecord(richScores)), options)).toEqual(richLines);
  });

  it.each([
    [
      'a null brindle entry',
      genes => ({ patterns: { ...genes.patterns, brindle: { present: true, variants: [null] } } }),
    ],
    [
      'a brindle entry with no variant id',
      genes => ({ patterns: { ...genes.patterns, brindle: { present: true, variants: [{ copies: 1 }] } } }),
    ],
    [
      'brindle present with nothing listed',
      genes => ({ patterns: { ...genes.patterns, brindle: { present: true, variants: [] } } }),
    ],
    ['a damaged list of unread channels', () => ({ unresolvedChannels: [null] })],
    ['no list of unread channels', () => ({ unresolvedChannels: undefined })],
  ])('%s is not read as Straight, nor as Curly', (_case, damage) => {
    for (const copies of [[], [fineHaired]]) {
      const { interpretation } = genesOf(copies);
      const options = { interpretation: { ...interpretation, ...damage(interpretation) } };
      expect(horseHairLines(horseWith(founderRecord(richScores), curly), options)).toEqual([]);
      expect(horseHairLines(horseWith(founderRecord(richScores)), options)).toEqual(richLines);
    }
  });

  it('readable genes give no lines to a horse with no readable hair', () => {
    const genes = genesOf([fineHaired]);
    for (const horse of [undefined, null, {}, horseWith(null, curly), horseWith({ status: 'current' }, curly)]) {
      expect(horseHairLines(horse, genes)).toEqual([]);
    }
  });
});
