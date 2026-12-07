/**
 * appearanceGrayProgression.mjs
 *
 * Genetics slice 6 (Equoria-8xxnf.2): dark, pure appearance-only gray
 * progression and age-based graying state from a stored `current`
 * Horse.appearanceGenome record plus canonical Eastern horse age.
 *
 * Owner rulings and biological contract enforced:
 *   - q410: STRICTLY appearance-only — ZERO melanoma, tumor, or health-genetics
 *     logic, fields, tags, or risk calculations.
 *   - q404 / q411 / q440: DARK until explicit cutover — never imported by any
 *     live route, controller, horse creation, foaling, or horses barrel.
 *   - Rubin et al. 2024 (PMID 39209879; master spec §4.3 & §12.2):
 *       * G1/G1 (no STX17_G2, STX17_G3, or legacy gray sentinel) -> non-gray.
 *       * G2 (2 tandem copies) -> slower average graying trajectory.
 *       * G3 (3 tandem copies) -> faster average graying trajectory.
 *       * G2 never permanently stops at one visual stage; every gray genotype
 *         progresses monotonically with age toward mature white hair while
 *         retaining birth/base genetics and underlying skin pigment.
 *       * Individual rate/slope offsets produce realistic horse-to-horse
 *         variation rather than a rigid deterministic age table.
 *   - Canonical Eastern horse age (backend/utils/horseAge.mjs): 7 Eastern
 *     calendar days = 1 game-year. Never uses raw UTC millisecond deltas.
 *
 * Pure: no database access, never throws.
 */

import { createHash } from 'node:crypto';
import { getHorseAgeDays, getHorseAgeYears } from '../../../utils/horseAge.mjs';
import { readAppearanceGenomeRecord } from './appearanceGenomeRecord.mjs';

export const grayProgressionVersion = 1;

const daysPerGameYear = 7;

/** Ordered appearance-only visual graying stages (zero health/disease meaning). */
export const grayProgressionStages = Object.freeze([
  'nonGray',
  'birthCoat',
  'earlyGraying',
  'dappledGray',
  'lightGray',
  'matureWhiteGray',
]);

/**
 * Genotype-mean logistic parameters in game-years (midpoint = age at 50%
 * progressive hair depigmentation; slope = transition steepness).
 *
 * Biological ordering (Rubin et al. 2024):
 *   - G3/G3 fastest average graying
 *   - G2/G3 & G1/G3 faster average graying than G2-only
 *   - G2/G2 slightly faster than G1/G2, both slower than G3 carriers
 *   - legacyUnknownCopyNumber uses a neutral intermediate curve until copy
 *     number is resolved
 */
const trajectoryParamsByGenotype = Object.freeze({
  'G1/G1': null,
  'G1/G2': Object.freeze({ midpointYears: 9.0, slope: 0.48, speedClass: 'slow' }),
  'G2/G2': Object.freeze({ midpointYears: 7.5, slope: 0.54, speedClass: 'slow' }),
  'G1/G3': Object.freeze({ midpointYears: 5.2, slope: 0.72, speedClass: 'fast' }),
  'G2/G3': Object.freeze({ midpointYears: 4.8, slope: 0.76, speedClass: 'fast' }),
  'G3/G3': Object.freeze({ midpointYears: 3.8, slope: 0.85, speedClass: 'fast' }),
  legacyUnknown: Object.freeze({ midpointYears: 6.2, slope: 0.62, speedClass: 'unknownLegacy' }),
  mixedKnownAndLegacy: Object.freeze({
    midpointYears: 5.8,
    slope: 0.65,
    speedClass: 'unknownLegacy',
  }),
});

/** Bounded deterministic individual variation ranges (spec §12.2). */
const maxMidpointOffsetYears = 1.5;
const maxSlopeOffset = 0.12;
const minSlope = 0.2;
const minMidpointYears = 1.0;

const unreadableReasons = new Set(['malformedPair', 'unmappableWithoutGuessing']);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

/**
 * Derive bounded deterministic individual midpoint & slope offsets from a
 * stable horse seed (e.g. horseId or sourceFingerprint) via SHA-256.
 * Returns { midpointOffsetYears: 0, slopeOffset: 0 } when no seed is supplied.
 */
function deterministicOffsetsForSeed(individualSeed) {
  if (individualSeed === null || individualSeed === undefined || individualSeed === '') {
    return { midpointOffsetYears: 0, slopeOffset: 0 };
  }
  const digest = createHash('sha256')
    .update(`equoria:grayProgression:v${grayProgressionVersion}:${String(individualSeed)}`)
    .digest();
  // Two independent uniform draws in [-1, 1] from separate 32-bit slices.
  const u1 = (digest.readUInt32BE(0) / 0xffffffff) * 2 - 1;
  const u2 = (digest.readUInt32BE(4) / 0xffffffff) * 2 - 1;
  return {
    midpointOffsetYears: round4(u1 * maxMidpointOffsetYears),
    slopeOffset: round4(u2 * maxSlopeOffset),
  };
}

/** Collect STX17 variant dosages across phased, unphased, and unplaced calls. */
function collectStx17Dosages(genome) {
  let g2 = 0;
  let g3 = 0;
  let legacy = 0;
  const add = (variantId, n) => {
    if (variantId === 'STX17_G2') {
      g2 += n;
    } else if (variantId === 'STX17_G3') {
      g3 += n;
    } else if (variantId === 'stx17GrayUnknownCopyNumber') {
      legacy += n;
    }
  };
  for (const chromosome of Object.values(genome.chromosomes)) {
    for (const copy of chromosome.copies) {
      for (const call of copy.phasedVariants) {
        add(call.variantId, 1);
      }
    }
    for (const call of chromosome.unphasedCalls) {
      add(call.variantId, call.dosage);
    }
  }
  for (const call of genome.unplacedCalls) {
    add(call.variantId, call.dosage);
  }
  return { g2, g3, legacy };
}

function hasUnresolvedGrayLegacy(genome) {
  for (const { legacyLocus, reason } of genome.legacyRawValues) {
    if (legacyLocus === 'G_Gray' && unreadableReasons.has(reason)) {
      return true;
    }
  }
  for (const { legacyLocus, reason } of genome.legacyObservations) {
    if (legacyLocus === 'G_Gray' && unreadableReasons.has(reason)) {
      return true;
    }
  }
  return false;
}

/**
 * Summarize the diploid STX17 gray genotype from allele copy counts.
 *
 * @param {{ g2: number, g3: number, legacy: number }} counts
 * @returns {{
 *   isGray: boolean,
 *   grayCopies: number,
 *   copyState: 'nonGray' | 'knownCopyNumber' | 'legacyUnknownCopyNumber' | 'mixedKnownAndLegacy',
 *   haplotypeSummary: string,
 * }}
 */
export function classifyStx17GrayGenotype({ g2 = 0, g3 = 0, legacy = 0 } = {}) {
  const known = g2 + g3;
  const grayCopies = known + legacy;
  if (grayCopies === 0) {
    return { isGray: false, grayCopies: 0, copyState: 'nonGray', haplotypeSummary: 'G1/G1' };
  }
  if (known > 0 && legacy > 0) {
    return {
      isGray: true,
      grayCopies,
      copyState: 'mixedKnownAndLegacy',
      haplotypeSummary: 'mixedKnownAndLegacy',
    };
  }
  if (legacy > 0) {
    return {
      isGray: true,
      grayCopies,
      copyState: 'legacyUnknownCopyNumber',
      haplotypeSummary: 'legacyUnknown',
    };
  }
  // Known molecular copy numbers on diploid ECA25.
  let haplotypeSummary;
  if (g3 >= 2) {
    haplotypeSummary = 'G3/G3';
  } else if (g3 === 1 && g2 >= 1) {
    haplotypeSummary = 'G2/G3';
  } else if (g3 === 1) {
    haplotypeSummary = 'G1/G3';
  } else if (g2 >= 2) {
    haplotypeSummary = 'G2/G2';
  } else {
    haplotypeSummary = 'G1/G2';
  }

  return {
    isGray: true,
    grayCopies,
    copyState: 'knownCopyNumber',
    haplotypeSummary,
  };
}

/**
 * Map a normalized gray depigmentation amount in [0, 1] to an ordered
 * appearance-only visual stage.
 *
 * @param {boolean} isGray
 * @param {number} grayAmount
 * @returns {string}
 */
export function grayStageForAmount(isGray, grayAmount) {
  if (!isGray) {
    return 'nonGray';
  }
  if (grayAmount < 0.12) {
    return 'birthCoat';
  }
  if (grayAmount < 0.35) {
    return 'earlyGraying';
  }
  if (grayAmount < 0.68) {
    return 'dappledGray';
  }
  if (grayAmount < 0.88) {
    return 'lightGray';
  }
  return 'matureWhiteGray';
}

/**
 * Compute monotonic, appearance-only gray progression for a given STX17
 * haplotype summary and non-negative Eastern age in days (7 days = 1 game-year).
 *
 * Normalized logistic curve:
 *   raw(t) = 1 / (1 + exp(-slope * (t - midpoint)))
 *   grayAmount(t) = (raw(t) - raw(0)) / (1 - raw(0))
 *
 * Normalizing by raw(0) guarantees:
 *   - grayAmount(0) === 0 (birth coat at day 0)
 *   - strictly monotonic increase for all t >= 0
 *   - smooth asymptotic approach to 1 for all gray genotypes (G2 never stops
 *     permanently at one stage)
 *
 * @param {{
 *   haplotypeSummary: string,
 *   ageDays?: number,
 *   individualSeed?: string | number | null,
 *   midpointOffsetYears?: number,
 *   slopeOffset?: number,
 * }} params
 */
export function computeGrayTrajectory(params = {}) {
  const safeParams = params ?? {};
  const haplotypeSummary =
    typeof safeParams.haplotypeSummary === 'string' &&
    Object.hasOwn(trajectoryParamsByGenotype, safeParams.haplotypeSummary)
      ? safeParams.haplotypeSummary
      : 'G1/G1';
  const baseParams = trajectoryParamsByGenotype[haplotypeSummary];
  const rawAgeDays =
    typeof safeParams.ageDays === 'number' &&
    Number.isFinite(safeParams.ageDays) &&
    safeParams.ageDays > 0
      ? Math.floor(safeParams.ageDays)
      : 0;
  const ageYears = Math.floor(rawAgeDays / daysPerGameYear);
  const ageYearsExact = round4(rawAgeDays / daysPerGameYear);

  if (!baseParams) {
    return {
      isGray: false,
      haplotypeSummary: 'G1/G1',
      speedClass: 'none',
      ageDays: rawAgeDays,
      ageYears,
      ageYearsExact,
      grayAmount: 0,
      stage: 'nonGray',
      midpointYears: null,
      slope: null,
      birthBaseRetained: true,
      skinPigmentPreserved: true,
    };
  }

  const seeded = deterministicOffsetsForSeed(safeParams.individualSeed);
  const midpointOffset =
    typeof safeParams.midpointOffsetYears === 'number' &&
    Number.isFinite(safeParams.midpointOffsetYears)
      ? clamp(safeParams.midpointOffsetYears, -maxMidpointOffsetYears, maxMidpointOffsetYears)
      : seeded.midpointOffsetYears;
  const slopeOffset =
    typeof safeParams.slopeOffset === 'number' && Number.isFinite(safeParams.slopeOffset)
      ? clamp(safeParams.slopeOffset, -maxSlopeOffset, maxSlopeOffset)
      : seeded.slopeOffset;

  const midpointYears = round4(
    Math.max(minMidpointYears, baseParams.midpointYears + midpointOffset),
  );
  const slope = round4(Math.max(minSlope, baseParams.slope + slopeOffset));

  const logistic = t => 1 / (1 + Math.exp(-slope * (t - midpointYears)));
  const atBirth = logistic(0);
  const raw = logistic(rawAgeDays / daysPerGameYear);
  const normalized = rawAgeDays === 0 ? 0 : clamp((raw - atBirth) / (1 - atBirth), 0, 1);
  const grayAmount = round4(normalized);

  return {
    isGray: true,
    haplotypeSummary,
    speedClass: baseParams.speedClass,
    ageDays: rawAgeDays,
    ageYears,
    ageYearsExact,
    grayAmount,
    stage: grayStageForAmount(true, grayAmount),
    midpointYears,
    slope,
    birthBaseRetained: true,
    skinPigmentPreserved: true,
  };
}

/**
 * Resolve dark, appearance-only gray progression from a stored
 * Horse.appearanceGenome record plus Eastern horse age.
 *
 * Rejects any record that is not `current` (`missing`, `stale`, `invalid`).
 * Never throws; never touches live colorGenotype or phenotype.
 *
 * @param {unknown} stored - Horse.appearanceGenome
 * @param {{ colorGenotype: unknown, sex: unknown }} source
 * @param {{
 *   dateOfBirth?: Date | string | null,
 *   now?: Date | string,
 *   ageDays?: number,
 *   individualSeed?: string | number | null,
 *   midpointOffsetYears?: number,
 *   slopeOffset?: number,
 * } | null} [options]
 * @returns {{ status: 'resolved', grayProgression: object, record: object }
 *   | { status: 'rejected', reason: string, problems: object[] }}
 */
export function resolveGrayProgression(stored, source, options = {}) {
  try {
    const safeOptions = options ?? {};
    const read = readAppearanceGenomeRecord(stored, source ?? {});
    if (read.state !== 'current') {
      return { status: 'rejected', reason: read.state, problems: read.problems };
    }

    const { genome } = read.record;
    const counts = collectStx17Dosages(genome);
    const unresolvedGrayChannel = hasUnresolvedGrayLegacy(genome);
    const classified = classifyStx17GrayGenotype(counts);

    let ageDays = 0;
    let ageYears = 0;
    if (
      typeof safeOptions.ageDays === 'number' &&
      Number.isFinite(safeOptions.ageDays) &&
      safeOptions.ageDays >= 0
    ) {
      ageDays = Math.floor(safeOptions.ageDays);
      ageYears = Math.floor(ageDays / daysPerGameYear);
    } else if (safeOptions.dateOfBirth !== undefined && safeOptions.dateOfBirth !== null) {
      const refNow = safeOptions.now ?? new Date();
      ageDays = getHorseAgeDays(safeOptions.dateOfBirth, refNow);
      ageYears = getHorseAgeYears(safeOptions.dateOfBirth, refNow);
    }

    const trajectory = computeGrayTrajectory({
      haplotypeSummary: classified.haplotypeSummary,
      ageDays,
      individualSeed: safeOptions.individualSeed,
      midpointOffsetYears: safeOptions.midpointOffsetYears,
      slopeOffset: safeOptions.slopeOffset,
    });

    return {
      status: 'resolved',
      grayProgression: {
        resolverVersion: grayProgressionVersion,
        recordVersion: read.record.recordVersion,
        sourceFingerprint: read.record.sourceFingerprint,
        ...classified,
        g2Copies: counts.g2,
        g3Copies: counts.g3,
        legacyGrayCopies: counts.legacy,
        unresolvedGrayChannel,
        ...trajectory,
        ageYears,
      },
      record: read.record,
    };
  } catch (error) {
    return {
      status: 'rejected',
      reason: 'grayProgressionFailed',
      problems: [{ code: 'grayProgressionFailed', message: String(error?.message ?? error) }],
    };
  }
}
