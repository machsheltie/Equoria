/**
 * appearanceGrayProgression.test.mjs
 *
 * Genetics slice 6 (Equoria-8xxnf.2): dark appearance-only gray progression
 * from STX17 G1/G2/G3 + Eastern horse age, with ZERO melanoma or health
 * genetics (q410) and strictly dark until cutover (q404/q440).
 * Pure; no database.
 */

import { describe, it, expect } from '@jest/globals';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import {
  appearanceGenomeRecordVersion,
  buildAppearanceGenomeRecord,
  legacyGenotypeFingerprint,
  sexChromosomesFor,
} from '../services/appearanceGenomeRecord.mjs';
import { createEmptyAppearanceGenome, validateAppearanceGenome } from '../services/appearanceGenome.mjs';
import { registryCallRepresentation } from '../services/appearanceCallRecord.mjs';
import { variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import {
  classifyStx17GrayGenotype,
  computeGrayTrajectory,
  grayProgressionStages,
  grayProgressionVersion,
  grayStageForAmount,
  resolveGrayProgression,
} from '../services/appearanceGrayProgression.mjs';

function buildGrayGenome(copyA = [], copyB = []) {
  const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
  if (copyA.length > 0 || copyB.length > 0) {
    genome.chromosomes.ECA25 = {
      copies: [
        {
          copyId: 'A',
          phasedVariants: copyA.map(variantId => ({
            variantId,
            phaseQuality: 'DIRECT',
            ...registryCallRepresentation(variantId),
          })),
        },
        {
          copyId: 'B',
          phasedVariants: copyB.map(variantId => ({
            variantId,
            phaseQuality: 'DIRECT',
            ...registryCallRepresentation(variantId),
          })),
        },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
  }
  expect(validateAppearanceGenome(genome)).toEqual({ valid: true, errors: [] });
  const colorGenotype = { synthetic: JSON.stringify(genome) };
  return {
    stored: {
      recordVersion: appearanceGenomeRecordVersion,
      status: 'converted',
      sourceFingerprint: legacyGenotypeFingerprint(colorGenotype),
      sexChromosomes: sexChromosomesFor('Mare'),
      genome,
      unresolved: [],
      reconciliations: [],
      problems: [],
    },
    source: { colorGenotype, sex: 'Mare' },
  };
}

describe('classifyStx17GrayGenotype (Rubin 2024 G1/G2/G3 + legacy)', () => {
  it.each([
    [{ g2: 0, g3: 0, legacy: 0 }, false, 'nonGray', 'G1/G1'],
    [{ g2: 1, g3: 0, legacy: 0 }, true, 'knownCopyNumber', 'G1/G2'],
    [{ g2: 2, g3: 0, legacy: 0 }, true, 'knownCopyNumber', 'G2/G2'],
    [{ g2: 0, g3: 1, legacy: 0 }, true, 'knownCopyNumber', 'G1/G3'],
    [{ g2: 1, g3: 1, legacy: 0 }, true, 'knownCopyNumber', 'G2/G3'],
    [{ g2: 0, g3: 2, legacy: 0 }, true, 'knownCopyNumber', 'G3/G3'],
    [{ g2: 0, g3: 0, legacy: 1 }, true, 'legacyUnknownCopyNumber', 'legacyUnknown'],
    [{ g2: 1, g3: 0, legacy: 1 }, true, 'mixedKnownAndLegacy', 'mixedKnownAndLegacy'],
  ])('classifies %j -> isGray=%s copyState=%s summary=%s', (counts, isGray, copyState, summary) => {
    expect(classifyStx17GrayGenotype(counts)).toMatchObject({
      isGray,
      copyState,
      haplotypeSummary: summary,
    });
  });
});

describe('computeGrayTrajectory — monotonic appearance-only progression', () => {
  it('keeps non-gray G1/G1 at grayAmount=0 and stage=nonGray across all ages', () => {
    for (const years of [0, 3, 10, 21]) {
      const state = computeGrayTrajectory({ haplotypeSummary: 'G1/G1', ageDays: years * 7 });
      expect(state).toMatchObject({
        isGray: false,
        speedClass: 'none',
        grayAmount: 0,
        stage: 'nonGray',
        birthBaseRetained: true,
        skinPigmentPreserved: true,
      });
    }
  });

  it('progresses monotonically from birthCoat (day 0) toward matureWhiteGray for both G2 and G3', () => {
    for (const genotype of ['G1/G2', 'G2/G2', 'G1/G3', 'G2/G3', 'G3/G3', 'legacyUnknown']) {
      let prevAmount = -1;
      let prevStageIdx = -1;
      for (let year = 0; year <= 22; year += 1) {
        const state = computeGrayTrajectory({ haplotypeSummary: genotype, ageDays: year * 7 });
        expect(state.grayAmount).toBeGreaterThanOrEqual(prevAmount);
        const stageIdx = grayProgressionStages.indexOf(state.stage);
        expect(stageIdx).toBeGreaterThanOrEqual(prevStageIdx);
        prevAmount = state.grayAmount;
        prevStageIdx = stageIdx;
      }
      // Every gray genotype (including G2) reaches matureWhiteGray at old age — never permanently halted.
      const senior = computeGrayTrajectory({ haplotypeSummary: genotype, ageDays: 22 * 7 });
      expect(senior.stage).toBe('matureWhiteGray');
      expect(senior.grayAmount).toBeGreaterThan(0.95);
    }
  });

  it('grays G3 carriers faster on average than G2 carriers at the same age (Rubin 2024)', () => {
    const ageDays = 6 * 7; // 6 game-years
    const g1g2 = computeGrayTrajectory({ haplotypeSummary: 'G1/G2', ageDays });
    const g2g2 = computeGrayTrajectory({ haplotypeSummary: 'G2/G2', ageDays });
    const g1g3 = computeGrayTrajectory({ haplotypeSummary: 'G1/G3', ageDays });
    const g2g3 = computeGrayTrajectory({ haplotypeSummary: 'G2/G3', ageDays });
    const g3g3 = computeGrayTrajectory({ haplotypeSummary: 'G3/G3', ageDays });

    expect(g1g2.speedClass).toBe('slow');
    expect(g2g2.speedClass).toBe('slow');
    expect(g1g3.speedClass).toBe('fast');
    expect(g3g3.speedClass).toBe('fast');
    expect(g3g3.grayAmount).toBeGreaterThan(g2g3.grayAmount);
    expect(g2g3.grayAmount).toBeGreaterThan(g1g3.grayAmount);
    expect(g1g3.grayAmount).toBeGreaterThan(g2g2.grayAmount);
    expect(g2g2.grayAmount).toBeGreaterThan(g1g2.grayAmount);
  });

  it('produces deterministic horse-to-horse variation from individualSeed without Math.random', () => {
    const ageDays = 6 * 7;
    const horseA1 = computeGrayTrajectory({
      haplotypeSummary: 'G1/G3',
      ageDays,
      individualSeed: 'horse-101',
    });
    const horseA2 = computeGrayTrajectory({
      haplotypeSummary: 'G1/G3',
      ageDays,
      individualSeed: 'horse-101',
    });
    const horseB = computeGrayTrajectory({
      haplotypeSummary: 'G1/G3',
      ageDays,
      individualSeed: 'horse-202',
    });
    expect(horseA1).toEqual(horseA2);
    expect(horseA1.midpointYears).not.toBe(horseB.midpointYears);
  });

  it('maps boundary gray amounts cleanly in grayStageForAmount', () => {
    expect(grayStageForAmount(false, 0.99)).toBe('nonGray');
    expect(grayStageForAmount(true, 0)).toBe('birthCoat');
    expect(grayStageForAmount(true, 0.2)).toBe('earlyGraying');
    expect(grayStageForAmount(true, 0.5)).toBe('dappledGray');
    expect(grayStageForAmount(true, 0.75)).toBe('lightGray');
    expect(grayStageForAmount(true, 0.92)).toBe('matureWhiteGray');
  });
});

describe('resolveGrayProgression over stored Horse.appearanceGenome + Eastern horse age', () => {
  it('computes age-based graying stages from Eastern dateOfBirth via horseAge.mjs', () => {
    const now = new Date('2026-12-06T17:00:00.000Z'); // noon Eastern
    const dobYear6 = birthDateForAge(6, now);
    const { stored, source } = buildGrayGenome(['STX17_G3'], []);

    const res = resolveGrayProgression(stored, source, {
      dateOfBirth: dobYear6,
      now,
      individualSeed: 'horse-42',
    });
    expect(res.status).toBe('resolved');
    expect(res.grayProgression).toMatchObject({
      resolverVersion: grayProgressionVersion,
      isGray: true,
      copyState: 'knownCopyNumber',
      haplotypeSummary: 'G1/G3',
      g2Copies: 0,
      g3Copies: 1,
      legacyGrayCopies: 0,
      speedClass: 'fast',
      ageDays: 42,
      ageYears: 6,
      unresolvedGrayChannel: false,
      birthBaseRetained: true,
      skinPigmentPreserved: true,
    });
    expect(res.grayProgression.grayAmount).toBeGreaterThan(0.3);
  });

  it('handles legacy G/g converted records via stx17GrayUnknownCopyNumber', () => {
    const colorGenotype = { E_Extension: 'E/e', A_Agouti: 'A/a', G_Gray: 'G/g' };
    const stored = buildAppearanceGenomeRecord(colorGenotype, 'Mare');
    const res = resolveGrayProgression(stored, { colorGenotype, sex: 'Mare' }, { ageDays: 8 * 7 });
    expect(res.status).toBe('resolved');
    expect(res.grayProgression).toMatchObject({
      isGray: true,
      copyState: 'legacyUnknownCopyNumber',
      haplotypeSummary: 'legacyUnknown',
      legacyGrayCopies: 1,
      speedClass: 'unknownLegacy',
      ageYears: 8,
    });
    expect(res.grayProgression.grayAmount).toBeGreaterThan(0.5);
  });

  it('rejects missing/stale records cleanly and never throws when options is null', () => {
    const missing = resolveGrayProgression(null, { colorGenotype: {}, sex: 'Mare' }, null);
    expect(missing.status).toBe('rejected');

    const { stored, source } = buildGrayGenome(['STX17_G2'], []);
    const nullOpts = resolveGrayProgression(stored, source, null);
    expect(nullOpts.status).toBe('resolved');
    expect(nullOpts.grayProgression.ageDays).toBe(0);
    expect(nullOpts.grayProgression.stage).toBe('birthCoat');

    const stale = resolveGrayProgression(stored, { colorGenotype: { changed: true }, sex: 'Mare' });
    expect(stale.status).toBe('rejected');
    expect(stale.reason).toBe('stale');
  });

  it('strictly omits all melanoma, tumor, disease, or health-genetics fields (q410)', () => {
    expect(variantRegistry.STX17_G3).toBeDefined();
    const { stored, source } = buildGrayGenome(['STX17_G3'], ['STX17_G3']);
    const res = resolveGrayProgression(stored, source, { ageDays: 15 * 7 });
    expect(res.status).toBe('resolved');
    const serialized = JSON.stringify(res.grayProgression);
    expect(serialized).not.toMatch(/melanoma|tumor|cancer|health|disease|risk|morbidity|lesion/i);
  });
});
