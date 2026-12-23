import { describe, expect, it } from '@jest/globals';
import {
  coatStructureTraits,
  readCoatStructureBlock,
  readIrisBackgroundBlock,
} from '../services/appearanceDetailReaders.mjs';
import { buildBreedSeedTendencyRecord, readAppearanceTendencyRecord } from '../services/appearanceTendencyRecord.mjs';

const means = {
  modelVersion: 1,
  bayBlackDistribution: { value: 500, status: 'derived' },
  sooty: { value: 420, status: 'derived' },
  pangare: { value: 359, status: 'unknown' },
  flaxen: { value: 380, status: 'override' },
};

const inheritedProvenance = traits => ({
  kind: 'inherited',
  axes: Object.fromEntries(traits.map(trait => [trait, 'inherited'])),
  sources: {},
});

const currentBlock = (versionKey, traits) => ({
  [versionKey]: 1,
  status: 'current',
  breedingValues: Object.fromEntries(traits.map((trait, index) => [trait, index / 10])),
  residuals: Object.fromEntries(traits.map((trait, index) => [trait, -index / 20])),
  provenance: inheritedProvenance(traits),
  problems: [],
});

const irisTraits = ['hue'];
const coatTraits = ['bodyLength', 'bodyFineness', 'bodyDensity'];
const irisBackground = () => currentBlock('irisBackgroundVersion', irisTraits);
const coatStructure = () => currentBlock('coatStructureVersion', coatTraits);

describe('Equoria-8xxnf.44 | independent appearance-detail readers', () => {
  it('reads inherited iris hue and coat structure without inventing founder defaults', () => {
    expect(coatStructureTraits).toEqual(coatTraits);
    expect(readIrisBackgroundBlock(undefined)).toEqual({ state: 'missing', block: null, problems: [] });
    expect(readCoatStructureBlock(undefined)).toEqual({ state: 'missing', block: null, problems: [] });
    expect(readIrisBackgroundBlock(irisBackground())).toMatchObject({ state: 'current' });
    expect(readCoatStructureBlock(coatStructure())).toMatchObject({ state: 'current' });
  });

  it('requires exact inherited maps and source-identified breed evidence', () => {
    const inherited = irisBackground();
    expect(
      readIrisBackgroundBlock({
        ...inherited,
        provenance: { kind: 'breedSeed', axes: { hue: 'qualitative' }, sources: {} },
      }).problems,
    ).toContainEqual({ code: 'invalidProvenance' });
    expect(
      readIrisBackgroundBlock({
        ...inherited,
        provenance: {
          kind: 'breedSeed',
          axes: { hue: 'qualitative' },
          sources: { hue: 'https://example.invalid/source' },
        },
      }).state,
    ).toBe('current');
    expect(
      readCoatStructureBlock({
        ...coatStructure(),
        breedingValues: { bodyLength: 0, bodyFineness: 0 },
      }).problems,
    ).toContainEqual({ code: 'invalidTraitMap', field: 'breedingValues' });
  });

  it('keeps legacy v1 records readable and isolates each malformed optional sibling', () => {
    const legacy = buildBreedSeedTendencyRecord({ breedMeans: means, rng: () => 0.5 });
    const full = { ...legacy, irisBackground: irisBackground(), coatStructure: coatStructure() };
    expect(readAppearanceTendencyRecord(legacy).record).toBe(legacy);
    expect(readAppearanceTendencyRecord(full).record).toBe(full);

    const badIris = Object.freeze({
      ...full,
      irisBackground: { ...full.irisBackground, irisBackgroundVersion: 2 },
    });
    const irisRead = readAppearanceTendencyRecord(badIris);
    expect(irisRead.state).toBe('current');
    expect(irisRead.record).toEqual({ ...legacy, coatStructure: full.coatStructure });
    expect(irisRead.ignoredIrisBackground).toEqual([{ code: 'wrongIrisBackgroundVersion' }]);
    expect(badIris).toHaveProperty('irisBackground');

    const badCoat = Object.freeze({ ...full, coatStructure: { ...full.coatStructure, season: 'winter' } });
    const coatRead = readAppearanceTendencyRecord(badCoat);
    expect(coatRead.state).toBe('current');
    expect(coatRead.record).toEqual({ ...legacy, irisBackground: full.irisBackground });
    expect(coatRead.ignoredCoatStructure).toEqual([{ code: 'unexpectedKey' }]);
    expect(badCoat).toHaveProperty('coatStructure');
  });

  it.each([
    ['irisBackground', irisBackground(), 'irisBackgroundOnQuarantinedRecord'],
    ['coatStructure', coatStructure(), 'coatStructureOnQuarantinedRecord'],
  ])('does not retain a %s block on a quarantined parent record', (key, block, code) => {
    const stored = {
      recordVersion: 1,
      modelVersion: 1,
      status: 'quarantined',
      values: null,
      provenance: { kind: 'breedSeed' },
      problems: [],
      [key]: block,
    };
    expect(readAppearanceTendencyRecord(stored)).toMatchObject({
      state: 'unreadable',
      record: null,
      problems: expect.arrayContaining([{ code }]),
    });
  });
});
