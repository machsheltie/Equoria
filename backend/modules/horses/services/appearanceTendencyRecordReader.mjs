/**
 * appearanceTendencyRecordReader.mjs
 *
 * The reading half of the stored appearance-tendency record (genetics slice 4;
 * split out of appearanceTendencyRecord.mjs by Equoria-8xxnf.16, which owns
 * the shape and the builders and re-exports everything here). It checks a
 * stored record before anyone uses it and never throws. The optional pigment
 * (Equoria-8xxnf.9), ordinary-white and development (Equoria-8xxnf.13) and
 * hair (Equoria-8xxnf.16) blocks are judged on their own: a block that fails
 * validation is treated as absent and never costs the record its four
 * tendencies.
 *
 * Pure: no database access.
 */

import {
  appearanceTendencyModelVersion,
  appearanceTendencyTraits,
  tendencyMax,
  tendencyMin,
} from './appearanceTendencyModel.mjs';
import logger from '../../../utils/logger.mjs';
import { readPigmentBlock } from './appearancePigmentRecord.mjs';
import { ordinaryWhitePairProblems } from './appearanceMarkingRecord.mjs';
import { validRegionalWhorls } from './appearanceRegionalWhorls.mjs';
import { readHairBlock } from './appearanceHairModel.mjs';
import {
  readCoatStructureBlock,
  readFacialFurnishingsBlock,
  readIrisBackgroundBlock,
  readLongHairDetailBlock,
} from './appearanceDetailReaders.mjs';

export const appearanceTendencyRecordVersion = 1;

const statuses = new Set(['current', 'quarantined']);
const provenanceKinds = new Set(['legacySeed', 'breedSeed', 'inherited']);
const recordKeys = [
  'recordVersion',
  'modelVersion',
  'status',
  'values',
  'provenance',
  'problems',
  'pigment',
  'ordinaryWhite',
  'development',
  'hair',
  'regionalWhorls',
  'irisBackground',
  'coatStructure',
  'facialFurnishings',
  'longHairDetail',
];

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const isTendencyValue = value =>
  Number.isInteger(value) && value >= tendencyMin && value <= tendencyMax;

function valuesProblems(values) {
  if (!isPlainObject(values)) {
    return [{ code: 'valuesNotAnObject' }];
  }
  const problems = [];
  if (Object.keys(values).length !== appearanceTendencyTraits.length) {
    problems.push({ code: 'wrongTraitCount' });
  }
  for (const trait of appearanceTendencyTraits) {
    if (!isTendencyValue(values[trait])) {
      problems.push({ code: 'invalidValue', trait });
    }
  }
  return problems;
}

/**
 * Every problem with a stored record's shape; empty when it is well formed.
 *
 * @param {unknown} stored
 * @returns {object[]}
 */
export function appearanceTendencyRecordProblems(stored) {
  if (!isPlainObject(stored)) {
    return [{ code: 'notAnObject' }];
  }
  const problems = [];
  if (Object.keys(stored).some(key => !recordKeys.includes(key))) {
    problems.push({ code: 'unexpectedKey' });
  }
  if (stored.recordVersion !== appearanceTendencyRecordVersion) {
    problems.push({ code: 'wrongRecordVersion' });
  }
  // A record from another model version may use another scale or inheritance
  // rule, so only the current version is readable.
  if (stored.modelVersion !== appearanceTendencyModelVersion) {
    problems.push({ code: 'wrongModelVersion' });
  }
  if (!statuses.has(stored.status)) {
    problems.push({ code: 'unknownStatus' });
  }
  if (!isPlainObject(stored.provenance) || !provenanceKinds.has(stored.provenance.kind)) {
    problems.push({ code: 'invalidProvenance' });
  }
  if (!Array.isArray(stored.problems)) {
    problems.push({ code: 'notAList', field: 'problems' });
  }
  if (stored.status === 'quarantined' && stored.values !== null) {
    problems.push({ code: 'quarantinedWithValues' });
  }
  if (stored.status === 'current') {
    problems.push(...valuesProblems(stored.values));
  }
  // Only a current record carries a pigment block. Whether that block is
  // readable is judged on its own (pigmentBlockIgnoredProblems): it never
  // costs the record its four tendencies.
  if (Object.hasOwn(stored, 'pigment') && stored.status !== 'current') {
    problems.push({ code: 'pigmentOnQuarantinedRecord' });
  }
  // The same for the ordinary-white and development blocks (Equoria-8xxnf.13).
  if (
    (Object.hasOwn(stored, 'ordinaryWhite') || Object.hasOwn(stored, 'development')) &&
    stored.status !== 'current'
  ) {
    problems.push({ code: 'ordinaryWhiteOnQuarantinedRecord' });
  }
  // The same for the hair block (Equoria-8xxnf.16).
  if (Object.hasOwn(stored, 'hair') && stored.status !== 'current') {
    problems.push({ code: 'hairOnQuarantinedRecord' });
  }
  if (Object.hasOwn(stored, 'irisBackground') && stored.status !== 'current') {
    problems.push({ code: 'irisBackgroundOnQuarantinedRecord' });
  }
  if (Object.hasOwn(stored, 'coatStructure') && stored.status !== 'current') {
    problems.push({ code: 'coatStructureOnQuarantinedRecord' });
  }
  if (Object.hasOwn(stored, 'facialFurnishings') && stored.status !== 'current') {
    problems.push({ code: 'facialFurnishingsOnQuarantinedRecord' });
  }
  if (Object.hasOwn(stored, 'longHairDetail') && stored.status !== 'current') {
    problems.push({ code: 'longHairDetailOnQuarantinedRecord' });
  }
  return problems;
}

/**
 * Why a current record's pigment block cannot be used (malformed, or written
 * by another pigment model version); empty when it is usable or absent.
 *
 * @param {object} stored - a record with no problems of its own
 * @returns {object[]}
 */
function pigmentBlockIgnoredProblems(stored) {
  if (stored.status !== 'current' || !Object.hasOwn(stored, 'pigment')) {
    return [];
  }
  const read = readPigmentBlock(stored.pigment);
  if (read.state === 'current' || read.state === 'quarantined') {
    return [];
  }
  return read.problems.length > 0 ? read.problems : [{ code: 'notAnObject' }];
}

/**
 * Why a current record's hair block cannot be used (malformed, or written by
 * another hair model version); empty when it is usable or absent.
 *
 * @param {object} stored - a record with no problems of its own
 * @returns {object[]}
 */
function hairBlockIgnoredProblems(stored) {
  if (stored.status !== 'current' || !Object.hasOwn(stored, 'hair')) {
    return [];
  }
  const read = readHairBlock(stored.hair);
  if (read.state === 'current' || read.state === 'quarantined') {
    return [];
  }
  return read.problems.length > 0 ? read.problems : [{ code: 'notAnObject' }];
}

function optionalBlockIgnoredProblems(stored, key, reader) {
  if (stored.status !== 'current' || !Object.hasOwn(stored, key)) {
    return [];
  }
  const read = reader(stored[key]);
  if (read.state === 'current' || read.state === 'quarantined') {
    return [];
  }
  return read.problems.length > 0 ? read.problems : [{ code: 'notAnObject' }];
}

/**
 * Check a stored record before anyone uses it. Never throws.
 *
 * The four tendencies and the pigment block are read independently
 * (Equoria-8xxnf.9 review): a pigment block that fails validation, including
 * one from an unknown pigment model version, is treated as absent. The
 * record stays readable without it, `ignoredPigment` lists why, and a
 * warning is logged (problem codes only, never a value). A caller that
 * writes the record back must keep the stored block (the pigment backfill
 * reports such horses and leaves them alone).
 *
 * The ordinary-white and development blocks (Equoria-8xxnf.13) are read the
 * same way, as a pair: when either fails validation, or they do not belong
 * together, both are treated as absent and `ignoredOrdinaryWhite` lists why.
 *
 * @param {unknown} stored - the horse's stored tendency record
 * @returns {{ state: 'missing'|'unreadable'|'quarantined'|'current', record: object|null,
 *   problems: object[], ignoredPigment?: object[], ignoredOrdinaryWhite?: object[],
 *   ignoredHair?: object[], ignoredRegionalWhorls?: object[],
 *   ignoredIrisBackground?: object[], ignoredCoatStructure?: object[],
 *   ignoredFacialFurnishings?: object[], ignoredLongHairDetail?: object[] }}
 */
export function readAppearanceTendencyRecord(stored) {
  if (stored === null || stored === undefined) {
    return { state: 'missing', record: null, problems: [] };
  }
  const problems = appearanceTendencyRecordProblems(stored);
  if (problems.length > 0) {
    return { state: 'unreadable', record: null, problems };
  }
  const ignoredPigment = pigmentBlockIgnoredProblems(stored);
  const ignoredOrdinaryWhite = stored.status === 'current' ? ordinaryWhitePairProblems(stored) : [];
  const ignoredHair = hairBlockIgnoredProblems(stored);
  const ignoredIrisBackground = optionalBlockIgnoredProblems(
    stored,
    'irisBackground',
    readIrisBackgroundBlock,
  );
  const ignoredCoatStructure = optionalBlockIgnoredProblems(
    stored,
    'coatStructure',
    readCoatStructureBlock,
  );
  const ignoredFacialFurnishings = optionalBlockIgnoredProblems(
    stored,
    'facialFurnishings',
    readFacialFurnishingsBlock,
  );
  const ignoredLongHairDetail = optionalBlockIgnoredProblems(
    stored,
    'longHairDetail',
    readLongHairDetailBlock,
  );
  const ignoredRegionalWhorls =
    Object.hasOwn(stored, 'regionalWhorls') &&
    (stored.status !== 'current' || !validRegionalWhorls(stored.regionalWhorls))
      ? [{ code: 'invalidRegionalWhorls' }]
      : [];
  if (
    ignoredPigment.length === 0 &&
    ignoredOrdinaryWhite.length === 0 &&
    ignoredHair.length === 0 &&
    ignoredRegionalWhorls.length === 0 &&
    ignoredIrisBackground.length === 0 &&
    ignoredCoatStructure.length === 0 &&
    ignoredFacialFurnishings.length === 0 &&
    ignoredLongHairDetail.length === 0
  ) {
    return { state: stored.status, record: stored, problems: [] };
  }
  const record = { ...stored };
  const read = { state: stored.status, record, problems: [] };
  for (const [label, ignored, keys, field] of [
    ['pigment block', ignoredPigment, ['pigment'], 'ignoredPigment'],
    [
      'ordinary-white blocks',
      ignoredOrdinaryWhite,
      ['ordinaryWhite', 'development'],
      'ignoredOrdinaryWhite',
    ],
    ['regional whorls', ignoredRegionalWhorls, ['regionalWhorls'], 'ignoredRegionalWhorls'],
    ['iris background', ignoredIrisBackground, ['irisBackground'], 'ignoredIrisBackground'],
    ['coat structure', ignoredCoatStructure, ['coatStructure'], 'ignoredCoatStructure'],
    [
      'facial furnishings',
      ignoredFacialFurnishings,
      ['facialFurnishings'],
      'ignoredFacialFurnishings',
    ],
    ['long-hair detail', ignoredLongHairDetail, ['longHairDetail'], 'ignoredLongHairDetail'],
    ['hair block', ignoredHair, ['hair'], 'ignoredHair'],
  ]) {
    if (ignored.length === 0) {
      continue;
    }
    logger.warn(
      `[appearanceTendencyRecord] ${label} ignored as absent: ${[
        ...new Set(ignored.map(problem => problem.code)),
      ].join(', ')}`,
    );
    for (const key of keys) {
      delete record[key];
    }
    read[field] = ignored;
  }
  return read;
}
