/**
 * Equoria-8xxnf.15: dark distributed-white age layers and local anatomy.
 *
 * These tests exercise saved phenotype state and pure appearance resolvers.
 * They do not touch the live phenotype, renderer, routes, or health systems.
 */

import { describe, expect, it } from '@jest/globals';
import {
  buildPhenotypeLayerRecord,
  readPhenotypeLayerRecord,
  resolvePhenotypeAtAge,
} from '../services/appearancePhenotypeLayers.mjs';
import { resolveLocalPigmentAnatomy } from '../services/appearanceLocalPigmentAnatomy.mjs';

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
    varnish: Object.freeze({ rate: 1.2, endState: 0.9 }),
  }),
});

const classicRoanComponent = Object.freeze({
  channel: 'hairDepigmentation',
  maskId: 'classicRoanMaskBirth456',
  cells: Object.freeze({ leftBarrelFrontMid: 0.75, rightBarrelFrontMid: 0.72, forehead: 0.08 }),
  details: Object.freeze({ cornSpotResponseLiability: 0.25 }),
});

const patternResult = Object.freeze({
  fieldVersion: 1,
  components: Object.freeze({
    leopardComplex: leopardComponent,
    classicRoan: classicRoanComponent,
  }),
});

const molecular = dosages => ({ dosages, kitPhase: 'resolved', kitCopies: [] });

describe('saved birth phenotype and independent age layers', () => {
  it('keeps the LP/PATN1 birth mask unchanged while varnish advances over it', () => {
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

    const birth = resolvePhenotypeAtAge(read.record, { ageDays: 0 });
    const ageFive = resolvePhenotypeAtAge(read.record, { ageDays: 35 });
    const ageTen = resolvePhenotypeAtAge(read.record, { ageDays: 70 });

    expect(birth.birth).toEqual(ageFive.birth);
    expect(ageFive.birth).toEqual(ageTen.birth);
    expect(ageTen.birth.components.leopardComplex).toEqual(leopardComponent);
    expect(birth.overlays.leopardVarnish.amount).toBe(0);
    expect(ageFive.overlays.leopardVarnish.amount).toBeGreaterThan(0);
    expect(ageTen.overlays.leopardVarnish.amount).toBeGreaterThan(ageFive.overlays.leopardVarnish.amount);
    expect(ageTen.overlays.leopardVarnish.amount).toBeLessThanOrEqual(ageTen.overlays.leopardVarnish.endState);
    expect(ageTen.overlays.leopardVarnish.cells.poll).toBe(0);
    expect(ageTen.overlays.leopardVarnish.cells.withers).toBe(0);
    expect(ageTen.overlays.leopardVarnish.cells.leftBarrelFrontMid).toBeGreaterThan(0);
    expect(
      buildPhenotypeLayerRecord({
        sourceFingerprint: 'genomeFingerprintLpPatn1',
        developmentalSeed: '0123456789abcdef0123456789abcdef',
        molecular: molecular({ TRPM1_LP: 1, RFWD3_PATN1: 1 }),
        patternResult,
      }),
    ).toEqual(record);
  });

  it('keeps PATN1 cryptic without LP and never creates a varnish trajectory from PATN1 alone', () => {
    const record = buildPhenotypeLayerRecord({
      sourceFingerprint: 'patnOnly',
      developmentalSeed: '1123456789abcdef0123456789abcdef',
      molecular: molecular({ RFWD3_PATN1: 2 }),
      patternResult: { fieldVersion: 1, components: {} },
    });

    expect(record.birth.components).toEqual({});
    expect(record.trajectories.leopardVarnish).toMatchObject({ eligible: false, reason: 'lpAbsent' });
    expect(resolvePhenotypeAtAge(record, { ageDays: 700 }).overlays.leopardVarnish.amount).toBe(0);
  });

  it('stores classic roan marker evidence without treating a marker as a causal allele', () => {
    const record = buildPhenotypeLayerRecord({
      sourceFingerprint: 'rnMarker',
      developmentalSeed: '2123456789abcdef0123456789abcdef',
      molecular: molecular({ KIT_RN1: 1, KIT_RN3: 1 }),
      patternResult,
    });

    expect(record.trajectories.classicRoan).toMatchObject({
      present: true,
      expressionBasis: 'associatedMarkerEvidence',
      markerEvidence: ['KIT_RN1', 'KIT_RN3'],
      unexplainedExpression: false,
      birthMaskId: classicRoanComponent.maskId,
    });
    expect(record.trajectories.classicRoan).not.toHaveProperty('causalAllele');
    expect(resolvePhenotypeAtAge(record, { ageDays: 0 }).overlays.classicRoan).toEqual(
      resolvePhenotypeAtAge(record, { ageDays: 140 }).overlays.classicRoan,
    );
  });

  it('represents marker-negative classic roan independently from gray, rabicano, and frosty roan', () => {
    const unexplained = buildPhenotypeLayerRecord({
      sourceFingerprint: 'markerNegativeRoan',
      developmentalSeed: '3123456789abcdef0123456789abcdef',
      molecular: molecular({ roanUnknownKit: 1 }),
      patternResult,
      descriptive: { rabicanoObserved: true, frostyRoanObserved: true },
    });
    expect(unexplained.trajectories.classicRoan).toMatchObject({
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
    expect(descriptiveOnly.trajectories.classicRoan.present).toBe(false);
    expect(JSON.stringify(descriptiveOnly)).not.toMatch(/KIT_RN|rabicanoAllele|frostyRoanAllele/i);

    const gray = { isGray: true, grayAmount: 0.6, stage: 'lightGray' };
    const atAge = resolvePhenotypeAtAge(unexplained, { ageDays: 70, grayProgression: gray });
    expect(atAge.overlays.gray).toEqual(gray);
    expect(atAge.overlays.classicRoan.channel).toBe('hairDepigmentation');
    expect(atAge.overlays.leopardVarnish.channel).toBe('hairDepigmentation');
    expect(atAge.overlays.gray).not.toBe(atAge.overlays.classicRoan);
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

describe('molecular state plus saved local masks resolve eyes, skin, and each hoof', () => {
  it('stores each eye independently and layers a white sector over a tiger-eye iris', () => {
    const anatomy = resolveLocalPigmentAnatomy({
      molecular: molecular({ SLC24A5_TE1: 1, SLC24A5_TE2: 1, TRPM1_LP: 1 }),
      savedMaskAnatomy,
      ageDays: 14,
    });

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

  it('matures champagne eyes from blue-green to amber and keeps double-dilute eyes pale', () => {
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
    expect(champagneBirth.eyes.left.baseIris).toBe('blueGreen');
    expect(champagneMature.eyes.left.baseIris).toBe('amber');

    for (const dosages of [{ SLC45A2_Cr: 2 }, { SLC45A2_Cr: 1, SLC45A2_Prl: 1 }]) {
      const result = resolveLocalPigmentAnatomy({
        molecular: molecular(dosages),
        savedMaskAnatomy: champagneBirth.savedMasks,
        ageDays: 70,
      });
      expect(result.eyes.left.baseIris).toBe('paleBlueGreen');
      expect(result.eyes.right.baseIris).toBe('paleBlueGreen');
    }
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
