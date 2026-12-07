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
    [{ g2: 1, g3: 0, legacy: 1 }, true, 'mixedKnownAndLegacy', 'G2/legacyUnknown'],
    [{ g2: 0, g3: 1, legacy: 1 }, true, 'mixedKnownAndLegacy', 'G3/legacyUnknown'],
  ])('classifies %j -> isGray=%s copyState=%s summary=%s', (counts, isGray, copyState, summary) => {
    expect(classifyStx17GrayGenotype(counts)).toMatchObject({
      isGray,
      copyState,
      haplotypeSummary: summary,
    });
  });

  it('surfaces unresolved state when unresolvedGrayChannel=true with zero detected gray alleles', () => {
    expect(classifyStx17GrayGenotype({ g2: 0, g3: 0, legacy: 0 }, { unresolvedGrayChannel: true })).toEqual({
      isGray: null,
      grayCopies: 0,
      copyState: 'unresolved',
      haplotypeSummary: 'unresolved',
    });
    // Dominant gray allele present alongside unresolved second allele still confirms gray.
    expect(classifyStx17GrayGenotype({ g2: 0, g3: 0, legacy: 1 }, { unresolvedGrayChannel: true })).toEqual({
      isGray: true,
      grayCopies: 1,
      copyState: 'legacyUnknownCopyNumber',
      haplotypeSummary: 'legacyUnknown',
    });
  });

  it('never throws on null/invalid counts and sanitizes negative, NaN, and string values', () => {
    expect(classifyStx17GrayGenotype(null)).toEqual({
      isGray: false,
      grayCopies: 0,
      copyState: 'nonGray',
      haplotypeSummary: 'G1/G1',
    });
    expect(classifyStx17GrayGenotype({ g2: -1, g3: 0, legacy: 0 }).isGray).toBe(false);
    expect(classifyStx17GrayGenotype({ g2: Number.NaN }).isGray).toBe(false);
    expect(classifyStx17GrayGenotype({ g2: '0' }).isGray).toBe(false);
    expect(classifyStx17GrayGenotype({ g2: -1, g3: 1 })).toEqual({
      isGray: true,
      grayCopies: 1,
      copyState: 'knownCopyNumber',
      haplotypeSummary: 'G1/G3',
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
    const g2Legacy = computeGrayTrajectory({ haplotypeSummary: 'G2/legacyUnknown', ageDays });
    const g1g3 = computeGrayTrajectory({ haplotypeSummary: 'G1/G3', ageDays });
    const g2g3 = computeGrayTrajectory({ haplotypeSummary: 'G2/G3', ageDays });
    const g3Legacy = computeGrayTrajectory({ haplotypeSummary: 'G3/legacyUnknown', ageDays });
    const g3g3 = computeGrayTrajectory({ haplotypeSummary: 'G3/G3', ageDays });

    expect(g1g2.speedClass).toBe('slow');
    expect(g2g2.speedClass).toBe('slow');
    expect(g2Legacy.speedClass).toBe('unknownLegacy');
    expect(g1g3.speedClass).toBe('fast');
    expect(g3Legacy.speedClass).toBe('fast');
    expect(g3g3.speedClass).toBe('fast');
    expect(g3g3.grayAmount).toBeGreaterThan(g3Legacy.grayAmount);
    expect(g3Legacy.grayAmount).toBeGreaterThan(g2g3.grayAmount);
    expect(g2g3.grayAmount).toBeGreaterThan(g1g3.grayAmount);
    expect(g1g3.grayAmount).toBeGreaterThan(g2Legacy.grayAmount);
    expect(g2Legacy.grayAmount).toBeGreaterThan(g2g2.grayAmount);
    expect(g2g2.grayAmount).toBeGreaterThan(g1g2.grayAmount);
  });

  it('never permanently halts G1/G2 even under maximum individual slowdown offsets', () => {
    const slowestSenior = computeGrayTrajectory({
      haplotypeSummary: 'G1/G2',
      ageDays: 21 * 7,
      midpointOffsetYears: 1.5,
      slopeOffset: -0.12,
    });
    expect(slowestSenior.stage).toBe('matureWhiteGray');
    expect(slowestSenior.grayAmount).toBeGreaterThan(0.95);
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

  it('normalizes reversed haplotype summaries and rejects prototype keys safely', () => {
    const ageDays = 6 * 7;
    expect(computeGrayTrajectory({ haplotypeSummary: 'G2/G1', ageDays })).toEqual(
      computeGrayTrajectory({ haplotypeSummary: 'G1/G2', ageDays }),
    );
    expect(computeGrayTrajectory({ haplotypeSummary: 'G3/G1', ageDays })).toEqual(
      computeGrayTrajectory({ haplotypeSummary: 'G1/G3', ageDays }),
    );
    expect(computeGrayTrajectory({ haplotypeSummary: 'G3/G2', ageDays })).toEqual(
      computeGrayTrajectory({ haplotypeSummary: 'G2/G3', ageDays }),
    );
    expect(computeGrayTrajectory({ haplotypeSummary: 'legacyUnknown/G3', ageDays })).toEqual(
      computeGrayTrajectory({ haplotypeSummary: 'G3/legacyUnknown', ageDays }),
    );
    for (const protoKey of ['__proto__', 'constructor', 'toString']) {
      const state = computeGrayTrajectory({ haplotypeSummary: protoKey, ageDays });
      expect(state.isGray).toBe(false);
      expect(state.haplotypeSummary).toBe('G1/G1');
    }
  });

  it('handles null-prototype seeds and negative/NaN/Infinity ageDays without throwing', () => {
    const nullProtoSeed = Object.create(null);
    const baseline = computeGrayTrajectory({ haplotypeSummary: 'G1/G3', ageDays: 35 });
    expect(
      computeGrayTrajectory({
        haplotypeSummary: 'G1/G3',
        ageDays: 35,
        individualSeed: nullProtoSeed,
      }),
    ).toEqual(baseline);

    for (const badAge of [-10, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const res = computeGrayTrajectory({ haplotypeSummary: 'G1/G3', ageDays: badAge });
      expect(res.ageDays).toBe(0);
      expect(res.grayAmount).toBe(0);
      expect(res.stage).toBe('birthCoat');
    }
  });

  it('maps boundary, null, and non-finite gray amounts cleanly in grayStageForAmount', () => {
    expect(grayStageForAmount(null, 0.5)).toBe('unresolved');
    expect(grayStageForAmount(false, 0.99)).toBe('nonGray');
    expect(grayStageForAmount(true, Number.NaN)).toBe('birthCoat');
    expect(grayStageForAmount(true, undefined)).toBe('birthCoat');
    expect(grayStageForAmount(true, -0.5)).toBe('birthCoat');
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

  it('handles legacy G/g, G/G, g/g, and unresolved G_Gray records faithfully', () => {
    const heteroColor = { E_Extension: 'E/e', A_Agouti: 'A/a', G_Gray: 'G/g' };
    const heteroRes = resolveGrayProgression(
      buildAppearanceGenomeRecord(heteroColor, 'Mare'),
      { colorGenotype: heteroColor, sex: 'Mare' },
      { ageDays: 8 * 7 },
    );
    expect(heteroRes.status).toBe('resolved');
    expect(heteroRes.grayProgression).toMatchObject({
      isGray: true,
      copyState: 'legacyUnknownCopyNumber',
      haplotypeSummary: 'legacyUnknown',
      legacyGrayCopies: 1,
      speedClass: 'unknownLegacy',
      unresolvedGrayChannel: false,
      ageYears: 8,
    });
    expect(heteroRes.grayProgression.grayAmount).toBeGreaterThan(0.5);

    const homoGrayColor = { E_Extension: 'E/e', A_Agouti: 'A/a', G_Gray: 'G/G' };
    const homoGrayRes = resolveGrayProgression(
      buildAppearanceGenomeRecord(homoGrayColor, 'Mare'),
      { colorGenotype: homoGrayColor, sex: 'Mare' },
      { ageDays: 8 * 7 },
    );
    expect(homoGrayRes.status).toBe('resolved');
    expect(homoGrayRes.grayProgression).toMatchObject({
      isGray: true,
      copyState: 'legacyUnknownCopyNumber',
      legacyGrayCopies: 2,
      unresolvedGrayChannel: false,
    });

    const nonGrayColor = { E_Extension: 'E/e', A_Agouti: 'A/a', G_Gray: 'g/g' };
    const nonGrayRes = resolveGrayProgression(
      buildAppearanceGenomeRecord(nonGrayColor, 'Mare'),
      { colorGenotype: nonGrayColor, sex: 'Mare' },
      { ageDays: 8 * 7 },
    );
    expect(nonGrayRes.status).toBe('resolved');
    expect(nonGrayRes.grayProgression).toMatchObject({
      isGray: false,
      copyState: 'nonGray',
      haplotypeSummary: 'G1/G1',
      grayAmount: 0,
      stage: 'nonGray',
      unresolvedGrayChannel: false,
    });

    // Unreadable legacy G_Gray must NEVER be silently misclassified as confirmed G1/G1 non-gray.
    for (const badGray of ['INVALID', 'X/g']) {
      const badColor = { E_Extension: 'E/e', A_Agouti: 'A/a', G_Gray: badGray };
      const badRes = resolveGrayProgression(
        buildAppearanceGenomeRecord(badColor, 'Mare'),
        { colorGenotype: badColor, sex: 'Mare' },
        { ageDays: 10 * 7 },
      );
      expect(badRes.status).toBe('resolved');
      expect(badRes.grayProgression).toMatchObject({
        isGray: null,
        copyState: 'unresolved',
        haplotypeSummary: 'unresolved',
        speedClass: 'unresolved',
        grayAmount: null,
        stage: 'unresolved',
        unresolvedGrayChannel: true,
      });
    }

    // Dominant G with unreadable second allele still confirms gray presence while flagging unresolved channel.
    const partialColor = { E_Extension: 'E/e', A_Agouti: 'A/a', G_Gray: 'G/X' };
    const partialRes = resolveGrayProgression(
      buildAppearanceGenomeRecord(partialColor, 'Mare'),
      { colorGenotype: partialColor, sex: 'Mare' },
      { ageDays: 8 * 7 },
    );
    expect(partialRes.status).toBe('resolved');
    expect(partialRes.grayProgression).toMatchObject({
      isGray: true,
      copyState: 'legacyUnknownCopyNumber',
      haplotypeSummary: 'legacyUnknown',
      legacyGrayCopies: 1,
      unresolvedGrayChannel: true,
    });
  });

  it('produces identical results for reversed copy order and unphased ECA25 calls', () => {
    const phasedA = buildGrayGenome(['STX17_G2'], []);
    const phasedB = buildGrayGenome([], ['STX17_G2']);
    const resA = resolveGrayProgression(phasedA.stored, phasedA.source, { ageDays: 56 });
    const resB = resolveGrayProgression(phasedB.stored, phasedB.source, { ageDays: 56 });
    expect(resA.grayProgression.grayAmount).toBe(resB.grayProgression.grayAmount);
    expect(resA.grayProgression.haplotypeSummary).toBe('G1/G2');
    expect(resB.grayProgression.haplotypeSummary).toBe('G1/G2');

    // Unphased diploid ECA25 call with STX17_G3 + stx17GrayUnknownCopyNumber -> G3/legacyUnknown (fast)
    const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
    genome.chromosomes.ECA25 = {
      copies: [
        { copyId: 'A', phasedVariants: [] },
        { copyId: 'B', phasedVariants: [] },
      ],
      unphasedCalls: [
        { variantId: 'STX17_G3', dosage: 1, ...registryCallRepresentation('STX17_G3') },
        {
          variantId: 'stx17GrayUnknownCopyNumber',
          dosage: 1,
          ...registryCallRepresentation('stx17GrayUnknownCopyNumber'),
        },
      ],
      phaseResolution: 'UNRESOLVED',
    };
    expect(validateAppearanceGenome(genome)).toEqual({ valid: true, errors: [] });
    const colorGenotype = { synthetic: 'unphased-g3-legacy' };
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
    const resUnphased = resolveGrayProgression(stored, { colorGenotype, sex: 'Mare' }, { ageDays: 35 });
    expect(resUnphased.status).toBe('resolved');
    expect(resUnphased.grayProgression).toMatchObject({
      isGray: true,
      copyState: 'mixedKnownAndLegacy',
      haplotypeSummary: 'G3/legacyUnknown',
      speedClass: 'fast',
      g3Copies: 1,
      legacyGrayCopies: 1,
    });
  });

  it('respects Eastern midnight/DST calendar days and safely clamps future or invalid dates to 0', () => {
    const { stored, source } = buildGrayGenome(['STX17_G3'], []);
    // Born 2026-03-07 (before US spring-forward DST on 2026-03-08); 7 Eastern calendar days later is 2026-03-14.
    const dob = new Date('2026-03-07T00:00:00.000Z');
    const beforeMidnightEt = new Date('2026-03-14T03:55:00.000Z'); // 23:55 EDT on Mar 13 -> 6 days
    const afterMidnightEt = new Date('2026-03-14T04:05:00.000Z'); // 00:05 EDT on Mar 14 -> 7 days (1 game-year)
    const rBefore = resolveGrayProgression(stored, source, { dateOfBirth: dob, now: beforeMidnightEt });
    const rAfter = resolveGrayProgression(stored, source, { dateOfBirth: dob, now: afterMidnightEt });
    expect(rBefore.grayProgression.ageDays).toBe(6);
    expect(rBefore.grayProgression.ageYears).toBe(0);
    expect(rAfter.grayProgression.ageDays).toBe(7);
    expect(rAfter.grayProgression.ageYears).toBe(1);

    const futureRes = resolveGrayProgression(stored, source, {
      dateOfBirth: new Date('2027-01-01T00:00:00.000Z'),
      now: new Date('2026-12-06T17:00:00.000Z'),
    });
    expect(futureRes.grayProgression.ageDays).toBe(0);
    expect(futureRes.grayProgression.stage).toBe('birthCoat');

    const invalidRes = resolveGrayProgression(stored, source, {
      dateOfBirth: 'not-a-real-date',
      now: new Date('2026-12-06T17:00:00.000Z'),
    });
    expect(invalidRes.grayProgression.ageDays).toBe(0);
    expect(invalidRes.grayProgression.stage).toBe('birthCoat');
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
