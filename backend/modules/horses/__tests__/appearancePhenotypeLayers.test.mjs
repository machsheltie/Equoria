/**
 * Equoria-8xxnf.15: dark distributed-white layers and local anatomy.
 *
 * Old contract: leopard varnish and gray whitening advanced with the horse's age over the birth
 * coat. New contract (owner rulings Q-DESK-1097 A and Q-DESK-1100 A, 2026-12-23): a horse keeps
 * the coat it was born with, and nothing stores or resolves a mark that appears later.
 *
 * These tests exercise saved phenotype state and pure appearance resolvers.
 * They do not touch the live phenotype, renderer, routes, or health systems.
 */

import { describe, expect, it } from '@jest/globals';
import {
  buildPhenotypeLayerRecord,
  readPhenotypeLayerRecord,
  resolvePhenotypeFromRecord,
} from '../services/appearancePhenotypeLayers.mjs';
import { resolveLocalPigmentAnatomy } from '../services/appearanceLocalPigmentAnatomy.mjs';
import { combinePatternMasks, localAnatomyFromMasks } from '../services/appearancePatternBodyMap.mjs';
import { resolveAppearanceGenome } from '../services/appearanceMolecularResolver.mjs';
import { patternMolecularInput } from '../services/appearancePatternExpressionModel.mjs';
import {
  appearanceGenomeRecordVersion,
  legacyGenotypeFingerprint,
  sexChromosomesFor,
} from '../services/appearanceGenomeRecord.mjs';
import { createEmptyAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { variantRegistry } from '../services/appearanceVariantRegistry.mjs';

const deepCopy = value => JSON.parse(JSON.stringify(value));

const leopardComponent = Object.freeze({
  channel: 'leopardWhite',
  maskId: 'leopardComplexMaskBirth123',
  cells: Object.freeze({ poll: 0.4, withers: 0.7, leftBarrelFrontMid: 0.8, leftHipUpper: 0.5 }),
  details: Object.freeze({
    spots: Object.freeze({ leftBarrelFrontMid: 3, leftHipUpper: 1 }),
    spotSize: 0.45,
    spotContrast: 0.7,
    retainedPigmentStrength: 0.6,
    sclera: Object.freeze({ left: 'white', right: 'ordinary' }),
    mottledSkin: Object.freeze(['muzzle', 'leftEye']),
    hoofStripes: Object.freeze({ frontLeft: 2, frontRight: 0, hindLeft: 1, hindRight: 0 }),
  }),
});

const classicRoanComponent = Object.freeze({
  channel: 'hairDepigmentation',
  maskId: 'classicRoanMaskBirth456',
  cells: Object.freeze({ leftBarrelFrontMid: 0.75, rightBarrelFrontMid: 0.72, forehead: 0.08 }),
  details: Object.freeze({}),
});

const patternResult = Object.freeze({
  fieldVersion: 1,
  components: Object.freeze({
    leopardComplex: leopardComponent,
    classicRoan: classicRoanComponent,
  }),
});

const molecular = dosages => ({ dosages, kitPhase: 'resolved', kitCopies: [] });

describe('saved birth phenotype and classic roan', () => {
  it('returns the saved LP/PATN1 birth mask and adds no varnish or gray whitening to it', () => {
    const record = buildPhenotypeLayerRecord({
      sourceFingerprint: 'genomeFingerprintLpPatn1',
      developmentalSeed: '0123456789abcdef0123456789abcdef',
      molecular: molecular({ TRPM1_LP: 1, RFWD3_PATN1: 1 }),
      patternResult,
    });
    const stored = deepCopy(record);
    const read = readPhenotypeLayerRecord(stored, {
      sourceFingerprint: 'genomeFingerprintLpPatn1',
      developmentalSeed: '0123456789abcdef0123456789abcdef',
    });

    expect(read.state).toBe('current');
    expect(read.record.birth.components.leopardComplex).toEqual(leopardComponent);

    const resolved = resolvePhenotypeFromRecord(read.record);
    expect(resolved.birth).toEqual(record.birth);
    expect(resolved.birth.components.leopardComplex).toEqual(leopardComponent);
    expect(Object.keys(resolved.overlays)).toEqual(['classicRoan']);
    expect(Object.keys(record.layers)).toEqual(['classicRoan']);
    expect(
      buildPhenotypeLayerRecord({
        sourceFingerprint: 'genomeFingerprintLpPatn1',
        developmentalSeed: '0123456789abcdef0123456789abcdef',
        molecular: molecular({ TRPM1_LP: 1, RFWD3_PATN1: 1 }),
        patternResult,
      }),
    ).toEqual(record);
  });

  it('keeps PATN1 cryptic without LP', () => {
    const record = buildPhenotypeLayerRecord({
      sourceFingerprint: 'patnOnly',
      developmentalSeed: '1123456789abcdef0123456789abcdef',
      molecular: molecular({ RFWD3_PATN1: 2 }),
      patternResult: { fieldVersion: 1, components: {} },
    });

    expect(record.birth.components).toEqual({});
    expect(resolvePhenotypeFromRecord(record).birth.components).toEqual({});
    expect(record.layers.classicRoan.present).toBe(false);
  });

  it('stores classic roan marker evidence without treating a marker as a causal allele', () => {
    const record = buildPhenotypeLayerRecord({
      sourceFingerprint: 'rnMarker',
      developmentalSeed: '2123456789abcdef0123456789abcdef',
      molecular: molecular({ KIT_RN1: 1, KIT_RN3: 1 }),
      patternResult,
    });

    expect(record.layers.classicRoan).toMatchObject({
      present: true,
      expressionBasis: 'associatedMarkerEvidence',
      markerEvidence: ['KIT_RN1', 'KIT_RN3'],
      unexplainedExpression: false,
      birthMaskId: classicRoanComponent.maskId,
    });
    expect(record.layers.classicRoan).not.toHaveProperty('causalAllele');
    expect(resolvePhenotypeFromRecord(record).overlays.classicRoan.cells).toEqual(classicRoanComponent.cells);
  });

  it('represents marker-negative classic roan independently from rabicano and frosty roan', () => {
    const unexplained = buildPhenotypeLayerRecord({
      sourceFingerprint: 'markerNegativeRoan',
      developmentalSeed: '3123456789abcdef0123456789abcdef',
      molecular: molecular({ roanUnknownKit: 1 }),
      patternResult,
      descriptive: { rabicanoObserved: true, frostyRoanObserved: true },
    });
    expect(unexplained.layers.classicRoan).toMatchObject({
      present: true,
      expressionBasis: 'unexplainedClassicRoan',
      markerEvidence: [],
      unexplainedExpression: true,
    });
    expect(unexplained.descriptiveWhite).toEqual({
      rabicano: { observed: true, inheritanceModel: 'descriptiveOnly' },
      frostyRoan: { observed: true, inheritanceModel: 'descriptiveOnly' },
    });

    const descriptiveOnly = buildPhenotypeLayerRecord({
      sourceFingerprint: 'legacyRabicanoOnly',
      developmentalSeed: '4123456789abcdef0123456789abcdef',
      molecular: molecular({}),
      patternResult: { fieldVersion: 1, components: {} },
      descriptive: { rabicanoObserved: true, frostyRoanObserved: true },
    });
    expect(descriptiveOnly.layers.classicRoan.present).toBe(false);
    expect(JSON.stringify(descriptiveOnly)).not.toMatch(/KIT_RN|rabicanoAllele|frostyRoanAllele/i);

    expect(resolvePhenotypeFromRecord(unexplained).overlays.classicRoan.channel).toBe('hairDepigmentation');
  });

  it('rejects stale or malformed saved records instead of recomputing their birth phenotype', () => {
    const record = buildPhenotypeLayerRecord({
      sourceFingerprint: 'current',
      developmentalSeed: '5123456789abcdef0123456789abcdef',
      molecular: molecular({ TRPM1_LP: 1 }),
      patternResult,
    });
    expect(
      readPhenotypeLayerRecord(record, {
        sourceFingerprint: 'changed',
        developmentalSeed: '5123456789abcdef0123456789abcdef',
      }).state,
    ).toBe('stale');
    expect(
      readPhenotypeLayerRecord(
        { ...record, birth: [] },
        {
          sourceFingerprint: 'current',
          developmentalSeed: '5123456789abcdef0123456789abcdef',
        },
      ).state,
    ).toBe('invalid');
  });

  it('rejects a record whose layers are empty or malformed instead of throwing on resolve', () => {
    const identity = {
      sourceFingerprint: 'layerShape',
      developmentalSeed: '6123456789abcdef0123456789abcdef',
    };
    const record = buildPhenotypeLayerRecord({
      ...identity,
      molecular: molecular({ TRPM1_LP: 1, KIT_RN1: 1 }),
      patternResult,
    });
    const malformed = [
      {},
      { classicRoan: {} },
      { classicRoan: 'present' },
      { classicRoan: null },
      {
        classicRoan: { ...record.layers.classicRoan, markerEvidence: 'KIT_RN1' },
      },
    ];
    for (const layers of malformed) {
      const read = readPhenotypeLayerRecord({ ...deepCopy(record), layers }, identity);
      expect(read.state).toBe('invalid');
      expect(read.problems.map(problem => problem.code)).toContain('layersInvalid');
    }
    const valid = readPhenotypeLayerRecord(deepCopy(record), identity);
    expect(valid.state).toBe('current');
    expect(() => resolvePhenotypeFromRecord(valid.record)).not.toThrow();
  });
});

const savedMaskAnatomy = Object.freeze({
  eyes: Object.freeze({
    left: Object.freeze({ iris: 'partBlue', sclera: 'white', sources: ['splash'] }),
    right: Object.freeze({ iris: 'brown', sclera: 'ordinary', sources: [] }),
  }),
  skin: Object.freeze({
    muzzle: 'mottled',
    leftEye: 'partlyPink',
    rightEye: 'dark',
    groin: 'dark',
  }),
  hooves: Object.freeze({
    frontLeft: Object.freeze({ horn: 'light', coronetCoverage: 1, leopardStripes: 0 }),
    frontRight: Object.freeze({ horn: 'striped', coronetCoverage: 0.4, leopardStripes: 0 }),
    hindLeft: Object.freeze({ horn: 'striped', coronetCoverage: 0, leopardStripes: 2 }),
    hindRight: Object.freeze({ horn: 'dark', coronetCoverage: 0, leopardStripes: 0 }),
  }),
});

const irisBackground = hue => ({
  irisBackgroundVersion: 1,
  status: 'current',
  breedingValues: { hue },
  residuals: { hue: 0 },
  provenance: { kind: 'inherited', axes: { hue: 'inherited' }, sources: {} },
  problems: [],
});

const pigmentVectorWithIrisDepth = pigmentation => ({
  birth: { iris: { pigmentation, amber: false } },
});

/**
 * A real genome run through the real molecular resolver. `phased` is
 * { chromosomeId: [copyAVariantIds, copyBVariantIds] } with resolved phase;
 * `unphased` is [[variantId, dosage], ...] with phase left unknown.
 */
function resolvedGenome({ phased = {}, unphased = [] }) {
  const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
  for (const [chromosomeId, [copyA, copyB]] of Object.entries(phased)) {
    const call = variantId => ({
      variantId,
      ...registryCallRepresentation(variantId),
      phaseQuality: 'DIRECT',
    });
    genome.chromosomes[chromosomeId] = {
      copies: [
        { copyId: 'A', phasedVariants: copyA.map(call) },
        { copyId: 'B', phasedVariants: copyB.map(call) },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
  }
  for (const [variantId, dosage] of unphased) {
    const chromosomeId = variantRegistry[variantId].chromosome;
    genome.chromosomes[chromosomeId] ??= {
      copies: [
        { copyId: 'A', phasedVariants: [] },
        { copyId: 'B', phasedVariants: [] },
      ],
      unphasedCalls: [],
      phaseResolution: 'UNRESOLVED',
    };
    genome.chromosomes[chromosomeId].unphasedCalls.push({
      variantId,
      dosage,
      ...registryCallRepresentation(variantId),
    });
  }
  const colorGenotype = { probe: JSON.stringify(genome) };
  const stored = {
    recordVersion: appearanceGenomeRecordVersion,
    status: 'converted',
    sourceFingerprint: legacyGenotypeFingerprint(colorGenotype),
    sexChromosomes: sexChromosomesFor('Mare'),
    genome,
    unresolved: [],
    reconciliations: [],
    problems: [],
  };
  const result = resolveAppearanceGenome(stored, { colorGenotype, sex: 'Mare' });
  expect(result.status).toBe('resolved');
  return { molecular: patternMolecularInput(genome), interpretation: result.interpretation };
}

const eyeCases = {
  teTrans: { phased: { ECA1: [['SLC24A5_TE1'], ['SLC24A5_TE2']] } },
  teCis: { phased: { ECA1: [['SLC24A5_TE1', 'SLC24A5_TE2'], []] } },
  teUnknown: {
    unphased: [
      ['SLC24A5_TE1', 1],
      ['SLC24A5_TE2', 1],
    ],
  },
  teHomozygous: { phased: { ECA1: [['SLC24A5_TE1'], ['SLC24A5_TE1']] } },
  creamPearlTrans: { phased: { ECA21: [['SLC45A2_Cr'], ['SLC45A2_Prl']] } },
  creamPearlCis: { phased: { ECA21: [['SLC45A2_Cr', 'SLC45A2_Prl'], []] } },
  creamPearlUnknown: {
    unphased: [
      ['SLC45A2_Cr', 1],
      ['SLC45A2_Prl', 1],
    ],
  },
  doubleCream: { phased: { ECA21: [['SLC45A2_Cr'], ['SLC45A2_Cr']] } },
};
const anatomyFor = (name, ageDays = 70) => {
  const { molecular: dosageInput, interpretation } = resolvedGenome(eyeCases[name]);
  return resolveLocalPigmentAnatomy({
    molecular: dosageInput,
    interpretation,
    savedMaskAnatomy,
    ageDays,
  });
};

describe('molecular state plus saved local masks resolve eyes, skin, and each hoof', () => {
  it.each([
    [-3, 'darkBrown'],
    [-2, 'brown'],
    [-1, 'lightBrown'],
    [0, 'hazel'],
    [1, 'amber'],
    [2, 'green'],
    [3, 'blueGreen'],
    [4, 'blue'],
    [5, 'paleBlue'],
  ])('resolves ordinary iris hue %s as %s from one explicit current block', (hue, expected) => {
    const resolved = resolvedGenome({});
    const result = resolveLocalPigmentAnatomy({
      ...resolved,
      pigmentVector: pigmentVectorWithIrisDepth(1),
      irisBackgroundBlock: irisBackground(hue),
      savedMaskAnatomy: {
        ...savedMaskAnatomy,
        eyes: {
          left: { iris: 'brown', sclera: 'ordinary', sources: [] },
          right: { iris: 'brown', sclera: 'ordinary', sources: [] },
        },
      },
      ageDays: 70,
    });

    expect(result.eyes.left.baseIris).toBe(expected);
    expect(result.eyes.right.baseIris).toBe(expected);
  });

  it('uses one ordinary iris background beneath molecular effects, then applies each saved white mask', () => {
    const { molecular: dosageInput, interpretation } = resolvedGenome({});
    const masks = {
      ...savedMaskAnatomy,
      eyes: {
        left: { iris: 'partBlue', sclera: 'white', sources: ['splash'] },
        right: { iris: 'brown', sclera: 'white', sources: [] },
      },
    };

    const anatomy = resolveLocalPigmentAnatomy({
      molecular: dosageInput,
      interpretation,
      pigmentVector: pigmentVectorWithIrisDepth(0.82),
      irisBackgroundBlock: irisBackground(1.75),
      savedMaskAnatomy: masks,
      ageDays: 70,
    });

    expect(anatomy.eyes.left).toMatchObject({
      baseIris: 'green',
      visibleIris: 'sectoralGreen',
      irisPigmentation: 0.82,
      sclera: 'white',
    });
    expect(anatomy.eyes.right).toMatchObject({
      baseIris: 'green',
      visibleIris: 'green',
      irisPigmentation: 0.82,
      sclera: 'white',
    });
  });

  it('keeps Tiger Eye, double-dilute and Champagne iris effects above an ordinary background', () => {
    const background = irisBackground(1.75);
    const vector = pigmentVectorWithIrisDepth(0.2);
    const plainMasks = {
      ...savedMaskAnatomy,
      eyes: {
        left: { iris: 'brown', sclera: 'ordinary', sources: [] },
        right: { iris: 'brown', sclera: 'ordinary', sources: [] },
      },
    };
    const resolveCase = (genome, ageDays = 70) => {
      const resolved = resolvedGenome(genome);
      return resolveLocalPigmentAnatomy({
        ...resolved,
        pigmentVector: vector,
        irisBackgroundBlock: background,
        savedMaskAnatomy: plainMasks,
        ageDays,
      }).eyes.left.baseIris;
    };

    expect(resolveCase(eyeCases.teTrans)).toBe('tigerEye');
    expect(resolveCase(eyeCases.doubleCream)).toBe('paleBlueGreen');
    expect(
      resolveLocalPigmentAnatomy({
        molecular: molecular({ SLC36A1_Ch: 1 }),
        pigmentVector: vector,
        irisBackgroundBlock: background,
        savedMaskAnatomy: plainMasks,
        ageDays: 0,
      }).eyes.left.baseIris,
    ).toBe('amber');
    expect(
      resolveLocalPigmentAnatomy({
        molecular: molecular({ SLC36A1_Ch: 1 }),
        pigmentVector: vector,
        irisBackgroundBlock: background,
        savedMaskAnatomy: plainMasks,
        ageDays: 14,
      }).eyes.left.baseIris,
    ).toBe('amber');
  });

  it('stores each eye independently and layers a white sector over a tiger-eye iris', () => {
    const anatomy = anatomyFor('teTrans', 14);

    expect(anatomy.eyes.left).toEqual({
      baseIris: 'tigerEye',
      visibleIris: 'sectoralTigerEye',
      whiteSector: 'partBlue',
      sclera: 'white',
      maskSources: ['splash'],
    });
    expect(anatomy.eyes.right).toEqual({
      baseIris: 'tigerEye',
      visibleIris: 'tigerEye',
      whiteSector: 'none',
      sclera: 'ordinary',
      maskSources: [],
    });
  });

  it.each([0, 6, 7, 3650])('gives a champagne horse two amber eyes at %i days old', ageDays => {
    const result = resolveLocalPigmentAnatomy({
      molecular: molecular({ SLC36A1_Ch: 1 }),
      irisBackgroundBlock: irisBackground(1.75),
      savedMaskAnatomy: {},
      ageDays,
    });

    expect(result.eyes.left.baseIris).toBe('amber');
    expect(result.eyes.right.baseIris).toBe('amber');
  });

  it.each([
    ['teTrans', 'tigerEye'],
    ['doubleCream', 'paleBlueGreen'],
  ])('keeps the %s iris effect above champagne', (name, expected) => {
    const resolved = resolvedGenome(eyeCases[name]);
    const result = resolveLocalPigmentAnatomy({
      molecular: { ...resolved.molecular, dosages: { ...resolved.molecular.dosages, SLC36A1_Ch: 1 } },
      interpretation: resolved.interpretation,
      savedMaskAnatomy: {},
      ageDays: 0,
    });

    expect(result.eyes.left.baseIris).toBe(expected);
    expect(result.eyes.right.baseIris).toBe(expected);
  });

  it('gives champagne amber eyes from birth and keeps double-dilute eyes pale', () => {
    const champagneBirth = resolveLocalPigmentAnatomy({
      molecular: molecular({ SLC36A1_Ch: 1 }),
      savedMaskAnatomy: {
        ...savedMaskAnatomy,
        eyes: {
          left: { iris: 'brown', sclera: 'ordinary', sources: [] },
          right: { iris: 'brown', sclera: 'ordinary', sources: [] },
        },
      },
      ageDays: 0,
    });
    const champagneMature = resolveLocalPigmentAnatomy({
      molecular: molecular({ SLC36A1_Ch: 1 }),
      savedMaskAnatomy: champagneBirth.savedMasks,
      ageDays: 14,
    });
    expect(champagneBirth.eyes.left.baseIris).toBe('amber');
    expect(champagneMature.eyes.left.baseIris).toBe('amber');

    for (const name of ['doubleCream', 'creamPearlTrans']) {
      const result = anatomyFor(name);
      expect(result.eyes.left.baseIris).toBe('paleBlueGreen');
      expect(result.eyes.right.baseIris).toBe('paleBlueGreen');
    }
  });

  it('expresses tiger eye only for a homozygous or trans TE1/TE2 pair, never a cis pair', () => {
    expect(anatomyFor('teTrans').eyes.left.baseIris).toBe('tigerEye');
    expect(anatomyFor('teHomozygous').eyes.left.baseIris).toBe('tigerEye');
    expect(anatomyFor('teCis').eyes.left.baseIris).toBe('brown');
    expect(anatomyFor('teCis').eyes.right.baseIris).toBe('brown');
    expect(anatomyFor('teUnknown').eyes.left.baseIris).toBe('brown');
  });

  it('gives cream plus pearl pale eyes only in trans, never in cis or with phase unknown', () => {
    expect(anatomyFor('creamPearlTrans').eyes.left.baseIris).toBe('paleBlueGreen');
    expect(anatomyFor('creamPearlCis').eyes.left.baseIris).toBe('brown');
    expect(anatomyFor('creamPearlCis').eyes.right.baseIris).toBe('brown');
    expect(anatomyFor('creamPearlUnknown').eyes.left.baseIris).toBe('brown');
  });

  it('applies no compound iris effect when no resolver interpretation is supplied', () => {
    const { molecular: dosageInput } = resolvedGenome(eyeCases.creamPearlTrans);
    const result = resolveLocalPigmentAnatomy({ molecular: dosageInput, savedMaskAnatomy, ageDays: 70 });
    expect(result.eyes.left.baseIris).toBe('brown');
  });

  it('keeps local pink skin, LP mottling, champagne freckles, and gray skin pigment separate', () => {
    const withGray = resolveLocalPigmentAnatomy({
      molecular: molecular({ TRPM1_LP: 1, SLC36A1_Ch: 1, STX17_G3: 1 }),
      savedMaskAnatomy,
      ageDays: 70,
    });
    const withoutGray = resolveLocalPigmentAnatomy({
      molecular: molecular({ TRPM1_LP: 1, SLC36A1_Ch: 1 }),
      savedMaskAnatomy,
      ageDays: 70,
    });

    expect(withGray.skin.leftEye).toBe('partlyPink');
    expect(withGray.skin.muzzle).toBe('mottledFreckled');
    expect(withGray.skin.rightEye).toBe('freckledDark');
    expect(withGray.skin).toEqual(withoutGray.skin);
    expect(withGray).not.toHaveProperty('health');
    expect(withGray).not.toHaveProperty('risk');
  });

  it('preserves four independent saved hoof outcomes on every rerender', () => {
    const input = { molecular: molecular({ TRPM1_LP: 1 }), savedMaskAnatomy, ageDays: 70 };
    const first = resolveLocalPigmentAnatomy(input);
    const second = resolveLocalPigmentAnatomy(deepCopy(input));

    expect(first.hooves).toEqual({
      frontLeft: { horn: 'light', coronetCoverage: 1, leopardStripes: 0 },
      frontRight: { horn: 'striped', coronetCoverage: 0.4, leopardStripes: 0 },
      hindLeft: { horn: 'striped', coronetCoverage: 0, leopardStripes: 2 },
      hindRight: { horn: 'dark', coronetCoverage: 0, leopardStripes: 0 },
    });
    expect(second).toEqual(first);
    expect(first.savedMasks).toEqual(savedMaskAnatomy);
  });
});

describe('Cream dilution of pigmented skin (Equoria-8xxnf.29)', () => {
  const plain = localAnatomyFromMasks(combinePatternMasks({}), {});

  it.each([
    ['double Cream', eyeCases.doubleCream, 'pale'],
    ['two unphased Cream copies', { unphased: [['SLC45A2_Cr', 2]] }, 'pale'],
    ['Cream/Pearl in trans', eyeCases.creamPearlTrans, 'pale'],
    ['single Cream', { unphased: [['SLC45A2_Cr', 1]] }, 'dark'],
    ['single Pearl', { unphased: [['SLC45A2_Prl', 1]] }, 'dark'],
    ['Cream/Pearl in cis', eyeCases.creamPearlCis, 'dark'],
    ['Cream/Pearl of unknown phase', eyeCases.creamPearlUnknown, 'dark'],
  ])('renders the muzzle for %s', (_name, genome, expected) => {
    const result = resolveLocalPigmentAnatomy({
      ...resolvedGenome(genome),
      savedMaskAnatomy: plain,
    });
    expect(result.skin.muzzle).toBe(expected);
    expect(result.savedMasks.skin.muzzle).toBe('dark');
  });

  it('never infers a compound from raw dosages without an interpretation', () => {
    const { molecular } = resolvedGenome(eyeCases.creamPearlTrans);
    expect(resolveLocalPigmentAnatomy({ molecular, savedMaskAnatomy: plain }).skin.muzzle).toBe('dark');
  });

  it('keeps pale skin independent of tiger eye and local white, LP, Champagne and Gray', () => {
    const components = {
      leopardComplex: leopardComponent,
      splash: { channel: 'melanocyteAbsence', cells: { leftEye: 1, forehead: 0.2 } },
    };
    const masks = localAnatomyFromMasks(combinePatternMasks(components), components);
    const original = deepCopy(masks);
    const phased = {
      ...eyeCases.creamPearlTrans.phased,
      ECA1: [['TRPM1_LP', 'SLC24A5_TE1'], ['SLC24A5_TE2']],
    };
    const birth = resolveLocalPigmentAnatomy({
      ...resolvedGenome({ phased }),
      savedMaskAnatomy: masks,
      ageDays: 0,
    });
    expect(birth.eyes.right.baseIris).toBe('tigerEye');
    expect(birth.eyes.left.visibleIris).toBe('blue');
    expect(birth.skin).toMatchObject({
      chin: 'pale',
      leftEye: 'pink',
      forehead: 'partlyPink',
      muzzle: 'mottled',
    });

    const combined = resolvedGenome({
      phased,
      unphased: [
        ['SLC36A1_Ch', 1],
        ['STX17_G3', 1],
      ],
    });
    const first = resolveLocalPigmentAnatomy({ ...combined, savedMaskAnatomy: masks, ageDays: 0 });
    const older = resolveLocalPigmentAnatomy({
      ...combined,
      savedMaskAnatomy: deepCopy(first.savedMasks),
      ageDays: 3650,
    });
    expect(first.skin).toMatchObject({
      chin: 'freckledPale',
      leftEye: 'pink',
      forehead: 'partlyPink',
      muzzle: 'mottledFreckled',
    });
    expect(older.skin).toEqual(first.skin);
    expect(older.hooves).toEqual(original.hooves);
    expect(older.savedMasks).toEqual(original);
    expect(masks).toEqual(original);
  });
});

const slc45a2Pair = (copyA, copyB) => ({ phased: { ECA21: [copyA, copyB] } });
const bothPresent = (first, second) => ({
  unphased: [
    [first, 1],
    [second, 1],
  ],
});
const withAlso = (genome, ...calls) => ({
  ...genome,
  unphased: [...(genome.unphased ?? []), ...calls],
});
const lightCases = {
  twoSnowdrops: slc45a2Pair(['SLC45A2_Sno'], ['SLC45A2_Sno']),
  twoSnowdropsUnphased: { unphased: [['SLC45A2_Sno', 2]] },
  creamAndTwoSnowdrops: slc45a2Pair(['SLC45A2_Cr', 'SLC45A2_Sno'], ['SLC45A2_Sno']),
  snowdropSunshineTrans: slc45a2Pair(['SLC45A2_Sno'], ['SLC45A2_Sun']),
  twoPearls: slc45a2Pair(['SLC45A2_Prl'], ['SLC45A2_Prl']),
  twoPearlsUnphased: { unphased: [['SLC45A2_Prl', 2]] },
  creamAndTwoPearls: slc45a2Pair(['SLC45A2_Cr', 'SLC45A2_Prl'], ['SLC45A2_Prl']),
};
const ordinaryCases = [
  ['one Snowdrop', slc45a2Pair(['SLC45A2_Sno'], [])],
  ['one Pearl', slc45a2Pair(['SLC45A2_Prl'], [])],
  ['one Sunshine', slc45a2Pair(['SLC45A2_Sun'], [])],
  ['two Sunshines', slc45a2Pair(['SLC45A2_Sun'], ['SLC45A2_Sun'])],
  ['Cream with one Snowdrop', slc45a2Pair(['SLC45A2_Cr'], ['SLC45A2_Sno'])],
  ['Snowdrop and Sunshine on the same copy', slc45a2Pair(['SLC45A2_Sno', 'SLC45A2_Sun'], [])],
  ['Snowdrop and Sunshine of unknown phase', bothPresent('SLC45A2_Sno', 'SLC45A2_Sun')],
  ['Cream and Pearl on the same copy', eyeCases.creamPearlCis],
  ['Cream and Pearl of unknown phase', eyeCases.creamPearlUnknown],
];

describe('pale skin for two Snowdrops, Snowdrop with Sunshine, and two Pearls (Equoria-yn6py)', () => {
  const plain = localAnatomyFromMasks(combinePatternMasks({}), {});
  const skinOf = (genome, masks = plain) =>
    resolveLocalPigmentAnatomy({ ...resolvedGenome(genome), savedMaskAnatomy: masks }).skin;

  it.each(Object.entries(lightCases))('gives %s a pale muzzle', (_name, genome) => {
    expect(skinOf(genome).muzzle).toBe('pale');
  });

  it.each(ordinaryCases)('keeps the muzzle dark for %s', (_name, genome) => {
    expect(skinOf(genome).muzzle).toBe('dark');
  });

  it.each(Object.entries(lightCases))('never reads pale skin for %s from raw gene counts', (_name, genome) => {
    const { molecular: dosageInput } = resolvedGenome(genome);
    const result = resolveLocalPigmentAnatomy({ molecular: dosageInput, savedMaskAnatomy: plain });
    expect(result.skin.muzzle).toBe('dark');
  });

  it.each(Object.entries(lightCases))(
    'keeps pink, partly pink and mottled areas of %s, and puts Champagne freckles on the pale tone',
    (_name, genome) => {
      const masks = {
        ...savedMaskAnatomy,
        skin: { ...savedMaskAnatomy.skin, forehead: 'pink' },
      };
      expect(skinOf(genome, masks)).toEqual({
        muzzle: 'mottled',
        leftEye: 'partlyPink',
        rightEye: 'pale',
        groin: 'pale',
        forehead: 'pink',
      });
      expect(skinOf(withAlso(genome, ['SLC36A1_Ch', 1]), masks)).toEqual({
        muzzle: 'mottledFreckled',
        leftEye: 'partlyPink',
        rightEye: 'freckledPale',
        groin: 'freckledPale',
        forehead: 'pink',
      });
    },
  );
});

describe('light eyes for two Snowdrops, Snowdrop with Sunshine, and two Pearls (Equoria-yn6py)', () => {
  const eyeMasks = (left, right) => ({
    ...savedMaskAnatomy,
    eyes: {
      left: { iris: left, sclera: 'ordinary', sources: [] },
      right: { iris: right, sclera: 'ordinary', sources: [] },
    },
  });
  const eyesOf = (genome, { masks = eyeMasks('brown', 'brown'), ageDays = 70 } = {}) => {
    const { eyes } = resolveLocalPigmentAnatomy({
      ...resolvedGenome(genome),
      irisBackgroundBlock: irisBackground(1.75),
      savedMaskAnatomy: masks,
      ageDays,
    });
    return eyes;
  };
  const bothEyes = iris => {
    const eye = expect.objectContaining({ baseIris: iris, visibleIris: iris });
    return { left: eye, right: eye };
  };
  const expectedIris = {
    twoSnowdrops: 'paleBlueGreen',
    twoSnowdropsUnphased: 'paleBlueGreen',
    creamAndTwoSnowdrops: 'paleBlueGreen',
    snowdropSunshineTrans: 'paleBlueGreen',
    twoPearls: 'lightBrown',
    twoPearlsUnphased: 'lightBrown',
    creamAndTwoPearls: 'paleBlueGreen',
  };
  const irisCases = Object.entries(expectedIris).map(([name, iris]) => [name, lightCases[name], iris]);

  it.each(irisCases)('gives %s two light eyes at every age', (_name, genome, expected) => {
    for (const ageDays of [0, 14, 3650]) {
      expect(eyesOf(genome, { ageDays })).toEqual(bothEyes(expected));
    }
  });

  it.each(ordinaryCases)('keeps the ordinary eye color for %s', (_name, genome) => {
    expect(eyesOf(genome)).toEqual(bothEyes('green'));
  });

  it.each(irisCases)('never reads light eyes for %s from raw gene counts', (_name, genome) => {
    const { molecular: dosageInput } = resolvedGenome(genome);
    const result = resolveLocalPigmentAnatomy({
      molecular: dosageInput,
      irisBackgroundBlock: irisBackground(1.75),
      savedMaskAnatomy: eyeMasks('brown', 'brown'),
    });
    expect(result.eyes).toEqual(bothEyes('green'));
  });

  it.each(irisCases)('applies blue from white markings last for %s', (_name, genome, expected) => {
    const sectoral = `sectoral${expected[0].toUpperCase()}${expected.slice(1)}`;
    const oneSided = eyesOf(genome, { masks: eyeMasks('brown', 'blue') });
    expect(oneSided.left).toMatchObject({ visibleIris: expected, whiteSector: 'none' });
    expect(oneSided.right).toMatchObject({ visibleIris: 'blue', whiteSector: 'fullBlue' });
    const mirrored = eyesOf(genome, { masks: eyeMasks('partBlue', 'brown') });
    expect(mirrored.left).toMatchObject({ visibleIris: sectoral, whiteSector: 'partBlue' });
    expect(mirrored.right).toMatchObject({ visibleIris: expected, whiteSector: 'none' });
  });

  it.each(irisCases)('keeps Tiger Eye above %s', (_name, genome) => {
    const tigerEye = withAlso(genome, ['SLC24A5_TE1', 2]);
    expect(eyesOf(tigerEye)).toEqual(bothEyes('tigerEye'));
  });

  it.each([
    ['alone', {}, 'amber'],
    ['with one Cream', slc45a2Pair(['SLC45A2_Cr'], []), 'amber'],
    ['with two Pearls', lightCases.twoPearls, 'amber'],
    ['with two Snowdrops', lightCases.twoSnowdrops, 'paleBlueGreen'],
    ['with Snowdrop opposite Sunshine', lightCases.snowdropSunshineTrans, 'paleBlueGreen'],
  ])('gives Champagne %s its eyes at 0, 14 and 3650 days', (_name, genome, expected) => {
    for (const ageDays of [0, 14, 3650]) {
      expect(eyesOf(withAlso(genome, ['SLC36A1_Ch', 1]), { ageDays })).toEqual(bothEyes(expected));
    }
  });
});
