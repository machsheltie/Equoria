/**
 * appearanceMarkingRecordReader.mjs
 *
 * The reading half of the stored ordinary-white block (Equoria-8xxnf.13), split out of
 * appearanceMarkingRecord.mjs by Equoria-iz9sf. That file owns the shape and the builders
 * and exports everything public here again. It checks a stored block and its development
 * block before anyone uses them and never throws.
 *
 * Pure: no database access.
 */

import {
  developmentBlockProblems,
  ordinaryWhiteLabels,
  ordinaryWhiteRegions,
} from './appearanceMarkingGeometry.mjs';
import {
  isLatentOrdinaryWhiteValue,
  ordinaryWhiteModelVersion,
} from './appearanceMarkingModel.mjs';
import { onlyWaits } from './appearanceLateBuild.mjs';

const statuses = new Set(['current', 'quarantined']);
const kinds = new Set(['breedSeed', 'inherited', 'legacySeed']);
const regionSources = new Set(['populationDefault', 'breedPrior', 'inherited', 'legacyInferred']);
const conditions = new Set(['liveMarkings', 'nothing']);
const blockKeys = [
  'ordinaryWhiteModelVersion',
  'status',
  'breedingValues',
  'residuals',
  'patternShifts',
  'provenance',
  'problems',
];

/** A plain object, so not null and not an array. */
export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** A block with no values (and so no development block). */
export function quarantinedOrdinaryWhiteBlock(kind, problems) {
  return {
    ordinaryWhiteModelVersion,
    status: 'quarantined',
    breedingValues: null,
    residuals: null,
    patternShifts: null,
    provenance: { kind, regions: {}, conditionedOn: 'nothing' },
    problems,
  };
}

function regionMapProblems(values, field) {
  if (!isPlainObject(values)) {
    return [{ code: 'notAnObject', field }];
  }
  const problems = [];
  if (Object.keys(values).length !== ordinaryWhiteRegions.length) {
    problems.push({ code: 'wrongRegionCount', field });
  }
  for (const region of ordinaryWhiteRegions) {
    if (!isLatentOrdinaryWhiteValue(values[region])) {
      problems.push({ code: 'invalidValue', field, region });
    }
  }
  return problems;
}

function provenanceProblems(provenance, status) {
  if (
    !isPlainObject(provenance) ||
    !kinds.has(provenance.kind) ||
    !isPlainObject(provenance.regions) ||
    !conditions.has(provenance.conditionedOn) ||
    Object.keys(provenance).length !== 3
  ) {
    return [{ code: 'invalidProvenance' }];
  }
  const entries = Object.entries(provenance.regions);
  const complete =
    entries.length === ordinaryWhiteRegions.length &&
    ordinaryWhiteRegions.every(region => regionSources.has(provenance.regions[region]));
  return (status === 'current' ? complete : entries.length === 0)
    ? []
    : [{ code: 'invalidRegionProvenance' }];
}

/** Every problem with a stored ordinary-white block's shape. */
export function ordinaryWhiteBlockProblems(block) {
  if (!isPlainObject(block)) {
    return [{ code: 'notAnObject' }];
  }
  const problems = [];
  if (Object.keys(block).some(key => !blockKeys.includes(key))) {
    problems.push({ code: 'unexpectedKey' });
  }
  if (block.ordinaryWhiteModelVersion !== ordinaryWhiteModelVersion) {
    problems.push({ code: 'wrongOrdinaryWhiteModelVersion' });
  }
  if (!statuses.has(block.status)) {
    problems.push({ code: 'unknownStatus' });
  }
  if (!Array.isArray(block.problems)) {
    problems.push({ code: 'notAList', field: 'problems' });
  }
  problems.push(...provenanceProblems(block.provenance, block.status));
  if (block.status === 'current') {
    for (const field of ['breedingValues', 'residuals', 'patternShifts']) {
      problems.push(...regionMapProblems(block[field], field));
    }
  } else if (
    block.breedingValues !== null ||
    block.residuals !== null ||
    block.patternShifts !== null
  ) {
    problems.push({ code: 'quarantinedWithValues' });
  }
  return problems;
}

/**
 * Check a stored ordinary-white block. Never throws.
 *
 * @returns {{ state: 'missing'|'unreadable'|'quarantined'|'current', block: object|null, problems: object[] }}
 */
export function readOrdinaryWhiteBlock(block) {
  if (block === null || block === undefined) {
    return { state: 'missing', block: null, problems: [] };
  }
  const problems = ordinaryWhiteBlockProblems(block);
  if (problems.length > 0) {
    return { state: 'unreadable', block: null, problems };
  }
  return { state: block.status, block, problems: [] };
}

/**
 * Why a record's ordinary-white and development blocks cannot be used
 * together: each must be well formed, and a development block sits beside a
 * current ordinary-white block and only there. Empty when usable or both
 * absent.
 *
 * @param {{ ordinaryWhite?: unknown, development?: unknown }} record
 * @returns {object[]}
 */
export function ordinaryWhitePairProblems(record) {
  const hasBlock = Object.hasOwn(record, 'ordinaryWhite');
  const hasDevelopment = Object.hasOwn(record, 'development');
  if (!hasBlock && !hasDevelopment) {
    return [];
  }
  const read = readOrdinaryWhiteBlock(hasBlock ? record.ordinaryWhite : null);
  if (read.state === 'missing' || read.state === 'unreadable') {
    return read.problems.length > 0 ? read.problems : [{ code: 'developmentWithoutOrdinaryWhite' }];
  }
  if (read.state === 'quarantined') {
    return hasDevelopment ? [{ code: 'developmentOnQuarantinedOrdinaryWhite' }] : [];
  }
  return hasDevelopment
    ? developmentBlockProblems(record.development)
    : [{ code: 'currentOrdinaryWhiteWithoutDevelopment' }];
}

/**
 * The words a stored development block's masks read as, or null when there
 * is no readable block.
 *
 * @param {unknown} development
 */
export function ordinaryWhiteLabelsOf(development) {
  if (developmentBlockProblems(development).length > 0) {
    return null;
  }
  return ordinaryWhiteLabels(development.ordinaryWhiteMasks);
}

/**
 * Whether a block is a foal's that only waits to be finished: for a parent to
 * have a current block, or for a late build to be given the horse's number.
 */
export function awaitsParentOrdinaryWhite(block) {
  const read = readOrdinaryWhiteBlock(block);
  return (
    read.state === 'quarantined' &&
    read.block.provenance.kind === 'inherited' &&
    onlyWaits(read.block.problems, 'parentOrdinaryWhiteNotCurrent')
  );
}
