/**
 * Equoria-8xxnf.19 (q72, q274, q419, Q-DESK-826): what a paid color test shows.
 * Real records, resolver and readers; no database. The route that will send
 * this is Equoria-8xxnf.42's, so nothing here goes through HTTP.
 */

import { describe, it, expect } from '@jest/globals';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { breedsDir, readSeedFile } from '../../../scripts/generate-appearance-tendency-means.mjs';
import { breedRosterCount } from '../../../__tests__/helpers/breedRosterCount.mjs';
import {
  appearanceGenomeRecordVersion,
  buildAppearanceGenomeRecord,
  buildGenomeNativeRecord,
  legacyGenotypeFingerprint,
  readAppearanceGenomeRecord,
  sexChromosomesFor,
} from '../services/appearanceGenomeRecord.mjs';
import { createEmptyAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import {
  appearanceTendencyRecordVersion,
  buildLegacySeedTendencyRecord,
  quarantinedTendencyRecord,
  readAppearanceTendencyRecord,
} from '../services/appearanceTendencyRecord.mjs';
import { appearanceTendencyModelVersion, appearanceTendencyTraits } from '../services/appearanceTendencyModel.mjs';
import { buildFoundationHairBlock } from '../services/appearanceHairModel.mjs';
import { genericDefaults, genericStarterWeights } from '../services/genotypeGenerationService.mjs';
import { legacyLocusKeys } from '../services/legacyColorGenotypeConversion.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { vetAppearanceView } from '../services/vetAppearanceView.mjs';

const curlyBreed = 'American Bashkir Curly';
const colorLabels = ['Black spread', 'Sooty', 'Pangare', 'Flaxen'];
const curlyLabels = ['Curly Coat, fine-haired type', 'Curly Coat, full-haired type'];

const bayGenes = { E_Extension: 'E/e', A_Agouti: 'A/a', W_DominantWhite: 'w/w', BR1_Brindle1: 'n/n' };

/** A readable tendency record: 500 everywhere unless a value is given. */
function tendencies(values = {}) {
  const record = {
    recordVersion: appearanceTendencyRecordVersion,
    modelVersion: appearanceTendencyModelVersion,
    status: 'current',
    values: { bayBlackDistribution: 500, sooty: 500, pangare: 500, flaxen: 500, ...values },
    provenance: { kind: 'breedSeed' },
    problems: [],
    hair: buildFoundationHairBlock({ rng: () => 0.5 }),
  };
  expect(readAppearanceTendencyRecord(record)).toMatchObject({ state: 'current', problems: [] });
  return record;
}

/** A tested horse with readable hidden records, built from its color genotype. */
function testedHorse(genes = {}, own = {}) {
  const colorGenotype = { ...bayGenes, ...genes };
  const sex = own.sex ?? 'Mare';
  return {
    breedName: 'Thoroughbred',
    colorGenotype,
    sex,
    phenotype: calculatePhenotype(colorGenotype),
    appearanceGenome: buildAppearanceGenomeRecord(colorGenotype, sex),
    appearanceTendencies: tendencies(),
    colorGeneticsTested: true,
    ...own,
  };
}

/** A phased genome from the variant ids on each chromosome copy. */
function phasedGenome(copyA, copyB, sex = 'Mare') {
  const genome = createEmptyAppearanceGenome({ sexChromosomes: sexChromosomesFor(sex) });
  genome.migrationProvenance = 'founderGenerated';
  const chromosomes = new Set([...copyA, ...copyB].map(id => variantRegistry[id].chromosome));
  const callsOn = (ids, chromosome) =>
    ids
      .filter(id => variantRegistry[id].chromosome === chromosome)
      .map(variantId => ({ variantId, phaseQuality: 'DIRECT', ...registryCallRepresentation(variantId) }));
  for (const chromosome of chromosomes) {
    genome.chromosomes[chromosome] = {
      copies: [
        { copyId: 'A', phasedVariants: callsOn(copyA, chromosome) },
        { copyId: 'B', phasedVariants: callsOn(copyB, chromosome) },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
  }
  return genome;
}

/** A tested horse whose genome is its own source. */
function nativeHorse(copyA, copyB, own = {}) {
  const built = buildGenomeNativeRecord(phasedGenome(copyA, copyB));
  expect(built.status).toBe('built');
  return testedHorse(built.colorGenotype, { appearanceGenome: built.record, ...own });
}

/** What must never be in an answer's gene table: anything but a known gene with a plain pair, or Brindle. */
function expectPlainGeneTable(table) {
  for (const [locus, pair] of Object.entries(table)) {
    expect(legacyLocusKeys).toContain(locus);
    expect(pair).toEqual(expect.stringMatching(/^[A-Za-z]+[0-9]*\/[A-Za-z]+[0-9]*$/));
  }
  expect(table).not.toHaveProperty('BR1_Brindle1');
  expect(['A/A', 'A/a', 'a/A', 'a/a', undefined]).toContain(table.A_Agouti);
}

const withoutBrindle = ({ BR1_Brindle1: _brindle, ...genes }) => genes;

const labelsOf = rows => rows.map(row => row.label);
const colorRows = view => view.estimates.filter(row => colorLabels.includes(row.label));
const estimate = (view, label) => view.estimates.find(row => row.label === label);

const horses = {
  bay: testedHorse(),
  chestnut: testedHorse({ E_Extension: 'e/e' }),
  black: testedHorse({ A_Agouti: 'a/a' }),
  'seal brown': testedHorse({ A_Agouti: 'At/a' }),
  'wild bay': testedHorse({ A_Agouti: 'A+/A' }),
  white: testedHorse({ W_DominantWhite: 'W5/w' }),
  gray: testedHorse({ G_Gray: 'G/g' }),
  'brindle mare': testedHorse({ BR1_Brindle1: 'br1/n' }),
  'curly mare': nativeHorse(['CURLY_KRT25', 'CURLY_SP6'], ['CURLY_SP6'], { breedName: curlyBreed }),
};

describe('vetAppearanceView before the paid test', () => {
  it.each(Object.entries(horses))('an untested %s gives nothing at all', (_name, horse) => {
    for (const colorGeneticsTested of [false, undefined, null, 'true', 1]) {
      expect(vetAppearanceView({ ...horse, colorGeneticsTested })).toBeNull();
    }
  });

  it('no horse gives nothing', () => {
    expect(vetAppearanceView()).toBeNull();
  });
});

describe('vetAppearanceView after the paid test', () => {
  it.each(Object.entries(horses))('%s: three plain parts and no hidden value', (_name, horse) => {
    const view = vetAppearanceView(horse);
    expect(Object.keys(view).sort()).toEqual(['colorGenotype', 'dna', 'estimates']);
    expect(view.estimates.length).toBeGreaterThan(0);
    expect(view.dna).toContainEqual({ label: 'Brindle', value: expect.any(String) });
    for (const row of view.estimates) {
      expect(Object.keys(row).sort()).toEqual(['confidence', 'label', 'value']);
      expect(['Low', 'Average', 'High']).toContain(row.value);
      expect(['Low', 'Moderate', 'High']).toContain(row.confidence);
    }
    for (const row of view.dna) {
      expect(Object.keys(row).sort()).toEqual(['label', 'value']);
      expect(['Not found', 'One copy', 'Two copies']).toContain(row.value);
    }
    for (const label of labelsOf([...view.estimates, ...view.dna])) {
      expect(label).toMatch(/^[A-Z][a-z]+(?:[ ,-]+[A-Za-z]+)*$/);
      expect(label).not.toMatch(/[a-z][A-Z]/);
    }
    expectPlainGeneTable(view.colorGenotype);
    expect(Object.keys(view.colorGenotype)).toEqual(Object.keys(withoutBrindle(horse.colorGenotype)));
    const words = JSON.stringify([view.estimates, view.dna]).toLowerCase();
    expect(words).not.toMatch(/[0-9%_]/);
    expect(words).not.toMatch(/health|disease|lethal|risk|fatal|foal|odds|chance|breed|carrier/);
    for (const { gene } of Object.values(variantRegistry).filter(entry => entry.gene)) {
      expect(words).not.toContain(gene.toLowerCase());
    }
  });

  it('leaves the stored genotype as it was', () => {
    const horse = testedHorse({ A_Agouti: 'At/a', BR1_Brindle1: 'br1/n' });
    const before = JSON.parse(JSON.stringify(horse));
    vetAppearanceView(horse);
    expect(horse).toEqual(before);
  });
});

describe('the gene table', () => {
  it.each([
    ['A+/At', 'A/A'],
    ['A+/a', 'A/a'],
    ['At/At', 'A/A'],
    ['At/a', 'A/a'],
    ['A/a', 'A/a'],
    ['a/a', 'a/a'],
  ])('Agouti %s shows as %s', (stored, shown) => {
    expect(vetAppearanceView(testedHorse({ A_Agouti: stored })).colorGenotype.A_Agouti).toBe(shown);
  });

  it('gives every other pair as it is stored', () => {
    const genes = { E_Extension: 'E/E', Cr_Cream: 'n/Cr', TO_Tobiano: 'TO/to', G_Gray: 'G/G' };
    expect(vetAppearanceView(testedHorse(genes)).colorGenotype).toEqual({
      ...genes,
      A_Agouti: 'A/a',
      W_DominantWhite: 'w/w',
    });
  });

  it('brindle is only ever a DNA row, and nothing at all when it cannot be read', () => {
    const horse = testedHorse({ BR1_Brindle1: 'br1/n' });
    const read = vetAppearanceView(horse);
    expect(read.dna).toEqual([{ label: 'Brindle', value: 'One copy' }]);
    expect(read.colorGenotype).not.toHaveProperty('BR1_Brindle1');
    const unread = vetAppearanceView({ ...horse, appearanceGenome: null });
    expect(unread.dna).toEqual([]);
    expect(unread.colorGenotype).toEqual({ E_Extension: 'E/e', A_Agouti: 'A/a', W_DominantWhite: 'w/w' });
  });

  const strayFields = {
    breedOdds: { chestnut: 0.42 },
    healthRisk: 'carrier',
    foalOutcome: 'E/e',
    constructor: 'n/n',
    CURLY_SP6: 'n/n',
  };
  const readable = {};
  const unreadable = { appearanceGenome: null, appearanceTendencies: null };

  it.each([
    ['readable', readable],
    ['unreadable', unreadable],
  ])('a field that is no gene is left out, with %s hidden records', (_name, records) => {
    const horse = testedHorse(strayFields, records);
    const view = vetAppearanceView(horse);
    expect(view.estimates.length > 0).toBe(records === readable);
    expect(view.colorGenotype).toEqual({ E_Extension: 'E/e', A_Agouti: 'A/a', W_DominantWhite: 'w/w' });
  });

  it.each([
    ['E_Extension', 17],
    ['E_Extension', { chance: 0.42 }],
    ['E_Extension', ['E/e']],
    ['E_Extension', null],
    ['E_Extension', 'E'],
    ['E_Extension', 'E/e/e'],
    ['E_Extension', 'E/?'],
    ['E_Extension', 'Cr/n'],
    ['A_Agouti', 'At/0.42'],
    ['A_Agouti', 42],
    ['Cr_Cream', 'cr/prl'],
    ['Cr_Cream', 'n/constructor'],
    ['W_DominantWhite', 'W99/w'],
    ['O_FrameOvero', 'carrier'],
    ['Prl_Pearl', 'Cr/prl'],
  ])('%s holding %j is left out and the other genes stay', (locus, value) => {
    const { [locus]: _replaced, ...others } = { ...bayGenes, G_Gray: 'G/g' };
    for (const records of [readable, unreadable]) {
      const view = vetAppearanceView(testedHorse({ G_Gray: 'G/g', [locus]: value }, records));
      expect(view.colorGenotype).toEqual(withoutBrindle(others));
    }
  });

  it('shows every pair a breed or a starter horse can have, except Brindle', () => {
    const profiles = readdirSync(breedsDir)
      .filter(file => file.endsWith('.txt'))
      .map(file => readSeedFile(join(breedsDir, file)).profile);
    expect(profiles).toHaveLength(breedRosterCount);
    const pairs = new Map();
    const add = (locus, pair) => pairs.set(`${locus} ${pair}`, [locus, pair]);
    for (const { allowedAlleles, alleleWeights } of profiles) {
      for (const [locus, allowed] of Object.entries(allowedAlleles)) {
        allowed.forEach(pair => add(locus, pair));
      }
      for (const [locus, weights] of Object.entries(alleleWeights)) {
        Object.keys(weights).forEach(pair => add(locus, pair));
      }
    }
    Object.entries(genericDefaults).forEach(([locus, pair]) => add(locus, pair));
    for (const [locus, weights] of Object.entries(genericStarterWeights)) {
      Object.keys(weights).forEach(pair => add(locus, pair));
    }
    expect(pairs.size).toBeGreaterThan(60);
    expect([...pairs.keys()]).toEqual(expect.arrayContaining(['Prl_Pearl cr/prl', 'Sdp_Snowdrop sdp/n']));
    for (const [locus, pair] of pairs.values()) {
      const shown = locus === 'A_Agouti' ? pair.replaceAll(/At|A\+/g, 'A') : pair;
      const expected = locus === 'BR1_Brindle1' ? {} : { [locus]: shown };
      expect(vetAppearanceView({ colorGenotype: { [locus]: pair }, colorGeneticsTested: true })).toEqual({
        colorGenotype: expected,
        estimates: [],
        dna: [],
      });
    }
  });
});

describe('color estimates', () => {
  const breedMeans = {
    modelVersion: appearanceTendencyModelVersion,
    ...Object.fromEntries(appearanceTendencyTraits.map(trait => [trait, { value: 500, status: 'derived' }])),
  };

  it.each([
    ['seal brown', 'At/a', 'High'],
    ['Wild Bay', 'A+/A', 'Low'],
  ])('a %s from before the switch shows A in the table and %s gives black spread %s', (_name, pair, value) => {
    const horse = testedHorse({ A_Agouti: pair });
    for (const horseId of [1, 2, 3, 4, 5]) {
      const seeded = buildLegacySeedTendencyRecord({ ...horse, horseId, breedMeans });
      expect(seeded.status).toBe('current');
      const view = vetAppearanceView({ ...horse, appearanceTendencies: seeded });
      expect(view.colorGenotype.A_Agouti).not.toMatch(/At|\+/);
      expect(estimate(view, 'Black spread')).toEqual({ label: 'Black spread', value, confidence: 'Moderate' });
    }
  });

  it.each([
    [0, 'Low'],
    [399, 'Low'],
    [400, 'Average'],
    [600, 'Average'],
    [601, 'High'],
    [1000, 'High'],
  ])('a value of %i reads %s, with the confidence of its kind', (score, value) => {
    const values = { bayBlackDistribution: score, sooty: score, pangare: score, flaxen: score };
    const seen = horse => colorRows(vetAppearanceView({ ...horse, appearanceTendencies: tendencies(values) }));
    expect(seen(horses.bay)).toEqual([
      { label: 'Black spread', value, confidence: 'Moderate' },
      { label: 'Sooty', value, confidence: 'Low' },
      { label: 'Pangare', value, confidence: 'Low' },
    ]);
    expect(seen(horses.chestnut)).toEqual([
      { label: 'Sooty', value, confidence: 'Low' },
      { label: 'Pangare', value, confidence: 'Low' },
      { label: 'Flaxen', value, confidence: 'Low' },
    ]);
  });

  it('a black has neither a black spread nor a flaxen row', () => {
    expect(labelsOf(colorRows(vetAppearanceView(horses.black)))).toEqual(['Sooty', 'Pangare']);
  });

  it.each([
    ['palomino', { Cr_Cream: 'Cr/n' }, false],
    ['red dun', { D_Dun: 'D/nd2' }, false],
    ['champagne', { Ch_Champagne: 'Ch/n' }, false],
    ['two pearl copies', { Prl_Pearl: 'prl/prl' }, false],
    ['one pearl copy, which does not show', { Prl_Pearl: 'prl/n' }, true],
    ['one snowdrop and one sunshine', { Sdp_Snowdrop: 'sdp/n', Sun_Sunshine: 'sun/n' }, false],
    ['grey', { G_Gray: 'G/g' }, true],
  ])('flaxen on a red horse with %s', (_name, genes, shown) => {
    const view = vetAppearanceView(testedHorse({ E_Extension: 'e/e', ...genes }));
    expect(labelsOf(view.estimates).includes('Flaxen')).toBe(shown);
  });

  it('a white horse has no color estimate but keeps its hair estimates', () => {
    const view = vetAppearanceView(horses.white);
    expect(colorRows(view)).toEqual([]);
    expect(labelsOf(view.estimates)).toContain('Mane length');
    // Its stored look may be missing; its genes still say white.
    expect(colorRows(vetAppearanceView({ ...horses.white, phenotype: null }))).toEqual([]);
    // The white-adding W20 alone is not a white horse.
    const w20 = vetAppearanceView(testedHorse({ W_DominantWhite: 'W20/w' }));
    expect(labelsOf(colorRows(w20))).toEqual(['Black spread', 'Sooty', 'Pangare']);
  });

  it('an unreadable Extension pair gives no row that depends on the base color', () => {
    const view = vetAppearanceView(testedHorse({ E_Extension: 'E/?' }));
    expect(labelsOf(colorRows(view))).toEqual(['Sooty', 'Pangare']);
  });
});

describe('hair DNA rows', () => {
  it('a curly mare shows the right row and copies', () => {
    expect(vetAppearanceView(horses['curly mare']).dna).toEqual([
      { label: curlyLabels[0], value: 'One copy' },
      { label: curlyLabels[1], value: 'Two copies' },
      { label: 'Brindle', value: 'Not found' },
    ]);
  });

  it('curly rows show for the curly breed without a copy, and for a horse of any breed with one', () => {
    const plainCurly = vetAppearanceView(testedHorse({}, { breedName: curlyBreed }));
    expect(plainCurly.dna.slice(0, 2)).toEqual(curlyLabels.map(label => ({ label, value: 'Not found' })));
    const cross = vetAppearanceView(nativeHorse(['CURLY_SP6'], [], { breedName: 'Thoroughbred' }));
    expect(cross.dna.slice(0, 2)).toEqual([
      { label: curlyLabels[0], value: 'Not found' },
      { label: curlyLabels[1], value: 'One copy' },
    ]);
  });

  it('a Thoroughbred, or a horse whose breed is not given, has no curly row', () => {
    for (const breedName of ['Thoroughbred', undefined, null]) {
      expect(labelsOf(vetAppearanceView(testedHorse({}, { breedName })).dna)).toEqual(['Brindle']);
    }
  });
});

describe('what the calls cannot settle is never told', () => {
  it('two white-pattern genes give the same answer on one chromosome copy or on both', () => {
    const together = nativeHorse(['KIT_TO', 'KIT_W20'], []);
    const apart = nativeHorse(['KIT_TO'], ['KIT_W20']);
    expect(together.appearanceGenome).not.toEqual(apart.appearanceGenome);
    expect(vetAppearanceView(together)).toEqual(vetAppearanceView(apart));
  });

  it.each([
    ['grey copy number', { G_Gray: 'G/G' }, [['STX17_G2'], ['STX17_G2']], [['STX17_G2'], ['STX17_G3']]],
    ['roan marker', { Rn_Roan: 'Rn/rn' }, [['KIT_RN1'], []], [['KIT_RN2'], []]],
    ['tiger eye', {}, [['SLC24A5_TE1'], []], [[], []]],
  ])('the %s changes nothing in the answer', (_name, genes, first, second) => {
    const colorGenotype = { ...bayGenes, ...genes };
    const [a, b] = [first, second].map(([copyA, copyB]) => {
      const appearanceGenome = {
        recordVersion: appearanceGenomeRecordVersion,
        status: 'genomeNative',
        sourceFingerprint: legacyGenotypeFingerprint(colorGenotype),
        sexChromosomes: 'XX',
        genome: phasedGenome(copyA, copyB),
        unresolved: [],
        reconciliations: [],
        problems: [],
      };
      expect(readAppearanceGenomeRecord(appearanceGenome, { colorGenotype, sex: 'Mare' }).state).toBe('current');
      return vetAppearanceView(testedHorse(genes, { appearanceGenome }));
    });
    expect(a.estimates.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });
});

describe('unreadable hidden records', () => {
  const horse = testedHorse({ A_Agouti: 'At/a' });
  const other = testedHorse({ E_Extension: 'e/e' });

  it.each([
    ['no hidden records', { appearanceGenome: null, appearanceTendencies: null }],
    ['no genome', { appearanceGenome: undefined }],
    ['an old-style genome', { appearanceGenome: { ...horse.appearanceGenome, recordVersion: 0 } }],
    ['a genome of another genotype', { appearanceGenome: other.appearanceGenome }],
    ['a quarantined genome', { appearanceGenome: { ...horse.appearanceGenome, status: 'quarantined', genome: null } }],
    ['junk', { appearanceGenome: 'x', appearanceTendencies: [1] }],
  ])('%s: the gene table and two empty lists', (_name, broken) => {
    expect(vetAppearanceView({ ...horse, ...broken })).toEqual({
      colorGenotype: { ...withoutBrindle(horse.colorGenotype), A_Agouti: 'A/a' },
      estimates: [],
      dna: [],
    });
  });

  // Old contract: hidden values that cannot be read, or that have no hair part, hid the DNA rows
  // too. New: the genes alone decide a DNA row; without the values only the estimates are missing
  // (Equoria-8xxnf.49; note (a) of Equoria-8xxnf.19's review).
  const { hair: _hair, ...withoutHair } = tendencies();
  const unreadableTendencies = [
    ['no tendencies', undefined],
    ['old-style tendencies', { ...horse.appearanceTendencies, modelVersion: 0 }],
    ['quarantined tendencies', quarantinedTendencyRecord('breedSeed', [])],
    ['junk tendencies', [1]],
  ];

  it.each(unreadableTendencies)('%s: every DNA row, and no estimate', (_name, appearanceTendencies) => {
    expect(vetAppearanceView({ ...horse, appearanceTendencies })).toEqual({
      colorGenotype: { ...withoutBrindle(horse.colorGenotype), A_Agouti: 'A/a' },
      estimates: [],
      dna: [{ label: 'Brindle', value: 'Not found' }],
    });
  });

  it('a record without a hair part keeps its color estimates and its DNA rows', () => {
    const view = vetAppearanceView({ ...horse, appearanceTendencies: withoutHair });
    expect(labelsOf(view.estimates)).toEqual(['Black spread', 'Sooty', 'Pangare']);
    expect(view.dna).toEqual([{ label: 'Brindle', value: 'Not found' }]);
    expect(view.colorGenotype).not.toHaveProperty('BR1_Brindle1');
  });

  it.each([...unreadableTendencies, ['no hair part', withoutHair]])(
    'a curly mare with %s has the DNA rows of one that can be read; untested she has nothing',
    (_name, appearanceTendencies) => {
      const mare = { ...horses['curly mare'], appearanceTendencies };
      expect(vetAppearanceView(mare).dna).toEqual(vetAppearanceView(horses['curly mare']).dna);
      expect(vetAppearanceView({ ...mare, colorGeneticsTested: false })).toBeNull();
    },
  );

  it.each([null, undefined, 'E/e', ['E/e']])('a genotype that is %p gives an empty table, not an error', value => {
    expect(vetAppearanceView({ ...horse, colorGenotype: value })).toEqual({
      colorGenotype: null,
      estimates: [],
      dna: [],
    });
  });
});
