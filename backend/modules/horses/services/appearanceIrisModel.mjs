/**
 * appearanceIrisModel.mjs
 *
 * Equoria-yn6py, piece 2a (Q-DESK-1323): the ordinary eye color a horse is born
 * with, kept in its tendency record as `irisBackground`. Connected to nothing
 * yet. The eye rules decide color genes and blue from white markings above this
 * color; neither is limited here.
 *
 *   - One hue: an inherited value plus the horse's own variation. Only the
 *     inherited value passes to a foal. The scale is the eye rules' own, where
 *     0 is hazel, so the usual starting value is set in the brown range.
 *   - A horse without parents gets the limit its breed names: `green`, or
 *     `amber` for every other word and for none.
 *   - A foal gets its parents' average, the shared birth variation, and the
 *     higher of its parents' limits. Its own breed plays no part.
 *   - A value over the limit is held just under it, never drawn again, so a
 *     horse always takes the same number of draws.
 *   - These are game choices, never evidence, and looks only (q410).
 *
 * The caller always gives the random source: there is no default, and a missing
 * one counts as broken. No builder throws; a failure is a quarantined block.
 * Pure: no database access.
 */

import {
  irisBackgroundVersion,
  irisLimitCuts,
  readStoredIrisBlock,
} from './appearanceDetailReaders.mjs';
import { mendelianSamplingScale, seededPigmentRandom } from './appearancePigmentModel.mjs';
import { round4 } from './appearanceRounding.mjs';
import { inverseStandardNormal } from './appearanceTendencyModel.mjs';
import { readAppearanceTendencyRecord } from './appearanceTendencyRecordReader.mjs';

const founderMean = -2;
const founderSd = 1.5;
const heritability = 0.6;
const inheritedSd = founderSd * Math.sqrt(heritability);
const variationSd = founderSd * Math.sqrt(1 - heritability);

// The reader's own bound, and the smallest step a stored value can take.
const hueBound = 8;
const storedStep = 0.0001;
const maxDrawAttempts = 100;

function standardNormalDraw(rng) {
  for (let attempt = 0; attempt < maxDrawAttempts; attempt++) {
    const u = rng();
    if (typeof u === 'number' && u > 0 && u < 1) {
      return inverseStandardNormal(u);
    }
  }
  throw new Error('irisDrawExhausted');
}

const held = (highest, value) => round4(Math.min(hueBound, highest, Math.max(-hueBound, value)));

/** A finished block: the value around `mean`, then the horse's own variation. */
function drawnBlock({ mean, sd, limit, provenance, rng }) {
  const highest = irisLimitCuts[limit] - storedStep;
  const value = held(highest, mean + sd * standardNormalDraw(rng));
  const variation = held(highest - value, variationSd * standardNormalDraw(rng));
  return {
    irisBackgroundVersion,
    status: 'current',
    breedingValues: { hue: value },
    residuals: { hue: variation },
    limit,
    provenance,
    problems: [],
  };
}

const quarantinedIrisBlock = (kind, problems) => ({
  irisBackgroundVersion,
  status: 'quarantined',
  breedingValues: null,
  residuals: null,
  provenance: { kind, axes: {}, sources: {} },
  problems,
});

function problemFrom(error) {
  try {
    return { code: 'buildFailed', message: String(error?.message ?? error) };
  } catch {
    // What was thrown has no text of its own.
    return { code: 'buildFailed', message: 'unreadableError' };
  }
}

/**
 * A horse without parents. Only the word `legacySeed` gives the old horse's
 * label: a stored block with any other kind could not be read.
 *
 * @param {{ irisLimit?: unknown, kind?: 'breedSeed'|'legacySeed', rng: () => number }} input -
 *   `legacySeed` for a horse older than the hidden records
 * @returns {object} the block; never throws
 */
export function buildFoundationIrisBlock(input) {
  const { irisLimit, rng } = input ?? {};
  const kind = input?.kind === 'legacySeed' ? 'legacySeed' : 'breedSeed';
  try {
    return drawnBlock({
      mean: founderMean,
      sd: inheritedSd,
      limit: irisLimit === 'green' ? 'green' : 'amber',
      provenance: { kind, axes: { hue: 'gameDefault' }, sources: {} },
      rng,
    });
  } catch (error) {
    return quarantinedIrisBlock(kind, [problemFrom(error)]);
  }
}

/**
 * A foal. A parent without a usable block leaves it waiting for that parent:
 * never a guess, never its breed's limit.
 *
 * @param {{ sireIris: unknown, damIris: unknown, rng: () => number,
 *   relatedness?: { sireInbreeding?: number, damInbreeding?: number } | null }} input -
 *   `relatedness` null or left out counts as no inbreeding
 * @returns {object} the block; never throws
 */
export function buildInheritedIrisBlock(input) {
  const { sireIris, damIris, rng, relatedness } = input ?? {};
  try {
    const sire = readStoredIrisBlock(sireIris);
    const dam = readStoredIrisBlock(damIris);
    const parentProblems = [
      ['sire', sire],
      ['dam', dam],
    ]
      .filter(([, read]) => read.state !== 'current')
      .map(([parent, read]) => ({ code: 'parentIrisNotCurrent', parent, state: read.state }));
    if (parentProblems.length > 0) {
      return quarantinedIrisBlock('inherited', parentProblems);
    }
    return drawnBlock({
      mean: (sire.block.breedingValues.hue + dam.block.breedingValues.hue) / 2,
      sd:
        inheritedSd *
        mendelianSamplingScale(relatedness?.sireInbreeding, relatedness?.damInbreeding),
      limit: [sire, dam].some(read => read.block.limit === 'green') ? 'green' : 'amber',
      provenance: { kind: 'inherited', axes: { hue: 'inherited' }, sources: {} },
      rng,
    });
  } catch (error) {
    return quarantinedIrisBlock('inherited', [problemFrom(error)]);
  }
}

// Why a foal's block may still be finished later.
const waitingCodes = ['parentIrisNotCurrent', 'lateSeedMissing'];

/**
 * Whether a block is a foal's that only waits to be finished: for a parent to
 * have a usable block, or for a late build to be given the horse's number.
 */
export function awaitsParentIris(block) {
  const read = readStoredIrisBlock(block);
  return (
    read.state === 'quarantined' &&
    read.block.provenance.kind === 'inherited' &&
    read.block.problems.length > 0 &&
    read.block.problems.every(problem => waitingCodes.includes(problem?.code))
  );
}

/**
 * A repeatable source for one horse and one purpose, so a script's dry run and
 * its apply agree. `horseId` is the text the caller makes from its own seed and
 * the horse's number.
 */
export const seededIrisRandom = (horseId, purpose) =>
  seededPigmentRandom(horseId, `irisBackground:${purpose}`);

// The caller's text ends with the horse's number, so one that ends in nothing,
// `undefined` or `null` has none.
const numberLeftOut = /(^|:)(undefined|null)?$/;
const namesAHorse = horseId =>
  Number.isSafeInteger(horseId) || (typeof horseId === 'string' && !numberLeftOut.test(horseId));

/**
 * Such a foal's block once both parents have usable ones: the birth rule,
 * seeded. Without the horse's number nothing is drawn and the foal goes on
 * waiting: every such foal would otherwise get the same draws for good.
 */
export function buildLateInheritedIrisBlock(input) {
  const { horseId, sireIris, damIris, relatedness } = input ?? {};
  const seeded = namesAHorse(horseId);
  const rng = seeded ? seededIrisRandom(horseId, 'inherited') : undefined;
  const block = buildInheritedIrisBlock({ sireIris, damIris, rng, relatedness });
  // A foal that waits for a parent says so first: nothing would be drawn anyway.
  if (seeded || awaitsParentIris(block)) {
    return block;
  }
  return quarantinedIrisBlock('inherited', [{ code: 'lateSeedMissing' }]);
}

// The stored block itself, so a waiting foal says why its parent's cannot be used.
const irisOf = stored =>
  readAppearanceTendencyRecord(stored).state === 'current' ? stored.irisBackground : undefined;

/**
 * A finished tendency record with its eye color added, as the last step of a
 * birth. The record's own label says whether the horse is a foal. A record that
 * is not current, or already has an eye block, comes back as it was.
 *
 * @param {unknown} record - never changed
 * @param {{ irisLimit?: unknown, sireTendencies?: unknown, damTendencies?: unknown,
 *   relatedness?: { sireInbreeding?: number, damInbreeding?: number } | null,
 *   rng: () => number }} input -
 *   `irisLimit` is the breed's word and counts only for a horse without parents
 * @returns {unknown} the record; never throws
 */
export function addIrisBackground(record, input) {
  const { irisLimit, sireTendencies, damTendencies, relatedness, rng } = input ?? {};
  if (
    readAppearanceTendencyRecord(record).state !== 'current' ||
    Object.hasOwn(record, 'irisBackground')
  ) {
    return record;
  }
  const { kind } = record.provenance;
  const irisBackground =
    kind === 'inherited'
      ? buildInheritedIrisBlock({
          sireIris: irisOf(sireTendencies),
          damIris: irisOf(damTendencies),
          rng,
          relatedness,
        })
      : buildFoundationIrisBlock({ irisLimit, kind, rng });
  return { ...record, irisBackground };
}
