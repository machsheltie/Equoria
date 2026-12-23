import { describe, expect, it } from '@jest/globals';
import { appearanceFamilyPreviewObservation } from '../services/appearanceFamilyPreview.mjs';
import { buildFoundationHairBlock, hairScorePerLatent } from '../services/appearanceHairModel.mjs';
import { hairObservation } from '../services/appearanceHairPhenotype.mjs';

const provenance = traits => ({
  kind: 'inherited',
  axes: Object.fromEntries(traits.map(trait => [trait, 'inherited'])),
  sources: {},
});

const irisBackground = hue => ({
  irisBackgroundVersion: 1,
  status: 'current',
  breedingValues: { hue },
  residuals: { hue: 0 },
  provenance: provenance(['hue']),
  problems: [],
});

const facialFurnishings = (upperLipFullness, chinFullness) => ({
  facialFurnishingsVersion: 1,
  status: 'current',
  breedingValues: { upperLipFullness, chinFullness },
  residuals: {
    upperLipFullness: 0,
    chinFullness: 0,
    whiskerLength: 0,
    whiskerThickness: 0,
    whiskerDensity: 0,
  },
  provenance: provenance(['upperLipFullness', 'chinFullness']),
  problems: [],
});

const longHairDetail = (forelockLength, longHairFineness) => ({
  longHairDetailVersion: 1,
  status: 'current',
  breedingValues: { forelockLength, longHairFineness },
  residuals: {
    forelockLength: 0,
    maneFineness: -0.25,
    tailFineness: 0.25,
    forelockFineness: 0,
  },
  provenance: provenance(['forelockLength', 'longHairFineness']),
  problems: [],
});

function hairBlock({ seed, whorl, feathering = 500 } = {}) {
  const block = buildFoundationHairBlock({ rng: () => 0.5 });
  block.breedingValues.feathering = (feathering - 500) / hairScorePerLatent('feathering');
  block.development = { seed, whorls: [whorl] };
  return block;
}

const regionalWhorls = values => ({
  version: 1,
  cohort: 'PRE',
  breedingValues: {
    circularRight: 0,
    circularLeft: 0,
    circularCenter: 0,
    linearRight: 0,
    linearLeft: 0,
    linearCenter: 0,
    ...values,
  },
  residuals: {
    circularRight: 0,
    circularLeft: 0,
    circularCenter: 0,
    linearRight: 0,
    linearLeft: 0,
    linearCenter: 0,
  },
});

const interpretation = ({ krt25 = 0, sp6 = 0, cream = 0, pearl = {}, iris = {} } = {}) => ({
  sexChromosomes: 'XX',
  hairStructure: { curlyKrt25: { copies: krt25 }, curlySp6: { copies: sp6 } },
  patterns: { brindle: { variants: [] } },
  dilutions: { cream: { copies: cream }, pearl },
  iris: {
    tigerEye1: { copies: 0 },
    tigerEye2: { copies: 0 },
    compoundPhase: null,
    ...iris,
  },
});

const masks = (left = 'brown', right = 'brown') => ({
  eyes: {
    left: { iris: left, sclera: 'ordinary', sources: left === 'brown' ? [] : ['splash'] },
    right: { iris: right, sclera: 'ordinary', sources: right === 'brown' ? [] : ['splash'] },
  },
  skin: {},
  hooves: {},
});

function nestedKeys(value) {
  if (value === null || typeof value !== 'object') {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) => [key, ...nestedKeys(child)]);
}

const previewInput = ({
  hue = -2,
  hair,
  regional,
  molecular = { dosages: {} },
  resolved = interpretation(),
  irisPigmentation = 1,
  eyeMasks = masks(),
  ageDays = 70,
  lip = 0,
  chin = 0,
  forelock = 0,
  fineness = 0,
} = {}) => ({
  molecular,
  interpretation: resolved,
  pigmentVector: { birth: { iris: { pigmentation: irisPigmentation, amber: false } } },
  savedMaskAnatomy: eyeMasks,
  ageDays,
  hairBlock: hair,
  regionalWhorls: regional,
  irisBackgroundBlock: irisBackground(hue),
  facialFurnishingsBlock: facialFurnishings(lip, chin),
  longHairDetailBlock: longHairDetail(forelock, fineness),
});

describe('Equoria-8xxnf.44 | dark family appearance preview', () => {
  it('returns observations without hidden appearance inputs or provenance', () => {
    const preview = appearanceFamilyPreviewObservation(
      previewInput({
        hair: hairBlock({
          seed: '0000000000000001',
          whorl: { site: 'forehead', vertical: 20, lateral: -3, direction: 'clockwise' },
        }),
        regional: regionalWhorls({ circularRight: 4 }),
        irisPigmentation: 0.2,
        eyeMasks: {
          ...masks('partBlue', 'brown'),
          hooves: {
            frontLeft: { horn: 'striped', coronetCoverage: 0.4, leopardStripes: 0 },
          },
        },
      }),
    );

    const keys = nestedKeys(preview);
    for (const hiddenKey of [
      'breedingValues',
      'residuals',
      'provenance',
      'seed',
      'savedMasks',
      'maskSources',
      'irisPigmentation',
      'coronetCoverage',
      'curlType',
    ]) {
      expect(keys).not.toContain(hiddenKey);
    }
    expect(preview.localPigment.eyes.left).toMatchObject({
      baseIris: 'brown',
      visibleIris: 'sectoralBrown',
    });
  });

  it('composes one mixed family and the molecular edge cases from explicit current blocks', () => {
    expect(appearanceFamilyPreviewObservation).toEqual(expect.any(Function));

    const familyInputs = [
      previewInput({
        hue: -2,
        hair: hairBlock({
          seed: '0000000000000001',
          whorl: { site: 'forehead', vertical: 20, lateral: -3, direction: 'clockwise' },
        }),
        regional: regionalWhorls({ circularRight: 4 }),
        lip: -2,
      }),
      previewInput({
        hue: 1.75,
        hair: hairBlock({
          seed: '0000000000000002',
          whorl: { site: 'forehead', vertical: 70, lateral: 5, direction: 'counterclockwise' },
        }),
        regional: regionalWhorls({ linearLeft: 4 }),
        eyeMasks: masks('partBlue', 'brown'),
        lip: 2,
      }),
      previewInput({
        hue: 1.6,
        hair: hairBlock({
          seed: '0000000000000003',
          whorl: { site: 'crest', vertical: 45, lateral: 0, direction: 'clockwise' },
        }),
        regional: regionalWhorls({ circularCenter: 4, linearRight: 4 }),
        lip: 1,
        chin: 1,
      }),
    ];
    const family = familyInputs.map(appearanceFamilyPreviewObservation);

    expect(family.map(horse => horse.localPigment.eyes.left.baseIris)).toEqual(['brown', 'green', 'green']);
    expect(family[1].localPigment.eyes.left.visibleIris).toBe('sectoralGreen');
    expect(family.map(horse => horse.growth.headAndCrest[0])).toEqual([
      { site: 'forehead', vertical: 20, lateral: -3, direction: 'clockwise' },
      { site: 'forehead', vertical: 70, lateral: 5, direction: 'counterclockwise' },
      { site: 'crest', vertical: 45, lateral: 0, direction: 'clockwise' },
    ]);

    const foalLegacy = hairObservation({
      hairBlock: familyInputs[2].hairBlock,
      interpretation: familyInputs[2].interpretation,
    });
    const {
      facialFurnishings: _newFace,
      longHairDetail: _newLongHair,
      curlType: _hiddenPreviewCurl,
      ...previewLegacyHair
    } = family[2].hair;
    const {
      facialFurnishings: _oldFace,
      longHairDetail: _oldLongHair,
      curlType: _hiddenLegacyCurl,
      ...legacyHair
    } = foalLegacy;
    expect(previewLegacyHair).toEqual(legacyHair);

    const curlyInput = previewInput({
      hair: hairBlock({
        seed: '0000000000000004',
        whorl: { site: 'forehead', vertical: 40, lateral: 0, direction: 'clockwise' },
      }),
      regional: regionalWhorls({}),
      resolved: interpretation({ krt25: 1 }),
    });
    const curly = appearanceFamilyPreviewObservation(curlyInput);
    const featheredInput = previewInput({
      hair: hairBlock({
        seed: '0000000000000005',
        whorl: { site: 'forehead', vertical: 40, lateral: 0, direction: 'clockwise' },
        feathering: 1000,
      }),
      regional: regionalWhorls({}),
    });
    const feathered = appearanceFamilyPreviewObservation(featheredInput);
    expect(curly.hair).toMatchObject({ coatTexture: 'curly' });
    expect(curly.hair).not.toHaveProperty('curlType');
    expect(feathered.hair).toMatchObject({ feathering: 'heavy', coatTexture: 'straight' });

    const dilute = appearanceFamilyPreviewObservation(
      previewInput({
        hair: featheredInput.hairBlock,
        regional: regionalWhorls({}),
        resolved: interpretation({ cream: 2 }),
        irisPigmentation: 0.2,
      }),
    );
    expect(dilute.localPigment.eyes.left).toMatchObject({
      baseIris: 'paleBlueGreen',
    });

    const champagneBase = previewInput({
      hair: curlyInput.hairBlock,
      regional: regionalWhorls({}),
      molecular: { dosages: { SLC36A1_Ch: 1 } },
    });
    expect(appearanceFamilyPreviewObservation({ ...champagneBase, ageDays: 0 }).localPigment.eyes.left.baseIris).toBe(
      'blueGreen',
    );
    expect(appearanceFamilyPreviewObservation({ ...champagneBase, ageDays: 14 }).localPigment.eyes.left.baseIris).toBe(
      'amber',
    );

    const tigerEye = appearanceFamilyPreviewObservation(
      previewInput({
        hair: familyInputs[0].hairBlock,
        regional: regionalWhorls({}),
        resolved: interpretation({ iris: { compoundPhase: 'trans' } }),
        eyeMasks: masks('partBlue', 'blue'),
      }),
    );
    expect(tigerEye.localPigment.eyes.left.visibleIris).toBe('sectoralTigerEye');
    expect(tigerEye.localPigment.eyes.right.visibleIris).toBe('blue');
  });
});
