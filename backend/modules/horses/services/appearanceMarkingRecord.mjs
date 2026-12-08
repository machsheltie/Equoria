/**
 * appearanceMarkingRecord.mjs
 *
 * Genetics Equoria-8xxnf.13: the stored ordinary-white block and the
 * horse's permanent developmental identity, kept in the hidden tendency
 * record next to the four slice 4 tendencies and the pigment block (which
 * they never change). Dark until the cutover (q404, q440, Q-GEN-CUTOVER) and
 * private for good (q274, Q-GEN-VET-DISPLAY).
 *
 *   ordinaryWhite: {
 *     ordinaryWhiteModelVersion: 1,
 *     status: 'current' | 'quarantined',
 *     breedingValues: { face, frontLeft, frontRight, hindLeft, hindRight } | null,  // transmitted
 *     residuals: { ...five regions } | null,       // developmental, never transmitted
 *     patternShifts: { ...five regions } | null,   // white-pattern genes, never transmitted
 *     provenance: {
 *       kind: 'breedSeed' | 'inherited' | 'legacySeed',
 *       regions: { <region>: 'populationDefault' | 'breedPrior' | 'inherited' | 'legacyInferred' },
 *       conditionedOn: 'liveMarkings' | 'nothing'
 *     },
 *     problems: [ { code, ... } ]
 *   }
 *   development: {                  // only beside a current ordinaryWhite block
 *     developmentModelVersion: 1,
 *     seed: '<32 hex>',             // made once; every mask detail comes from it
 *     ordinaryWhiteMasks: { faceMarkingMask, legMarkingMasks: { <leg>: mask | null } }
 *   }
 *
 * Before the cutover a horse already shows live marking words, so its block
 * is drawn conditioned on them (conditionedOn 'liveMarkings'): the saved
 * masks read back as exactly the words it shows, and the cutover changes
 * nothing anyone can see. A legacy horse's regions are then
 * 'legacyInferred'. A foal's breeding values still come only from its
 * parents' breeding values; its own words condition its own draw, never a
 * parent's. With no words given (after the cutover) the draw is free.
 *
 * The masks are generated once and never redrawn: nothing here rewrites a
 * stored development block, and words are always read from it.
 *
 * Every builder never throws: a failure becomes a quarantined block with no
 * development block. A foal whose parent has no block yet, or one still
 * waiting for its own parents, waits (quarantined) and is finished by the
 * markings backfill. A parent whose block is quarantined for good (no
 * readable words, a failed build) is stood in for by a draw from the
 * population prior, as for an unknown parent, and the foal's block lists it
 * ('parentOrdinaryWhiteStoodIn'), so no line waits forever.
 *
 * With words, a seed whose intervals hold no probability (a word reached at a
 * single scan point) is a failed attempt and the next seed is tried; up to
 * 64 seeds are tried before 'liveMarkingsUnreachable'.
 *
 * Pure: no database access.
 */

import {
  developOrdinaryWhiteMasks,
  faceGeometryKeys,
  legGeometryKeys,
  developmentModelVersion,
  isDevelopmentSeed,
  legRegions,
  liabilityIntervalsForLiveWord,
  liveFaceWords,
  liveLegWords,
  maskIdFor,
  newDevelopmentSeed,
  ordinaryWhiteLabels,
  ordinaryWhiteRegions,
  seededDevelopmentRandom,
} from './appearanceMarkingGeometry.mjs';
import {
  drawConditionedOrdinaryWhite,
  drawFoundationOrdinaryWhite,
  drawInheritedOrdinaryWhite,
  isLatentOrdinaryWhiteValue,
  ordinaryWhiteModelVersion,
  ordinaryWhitePatternFacts,
  ordinaryWhitePatternShifts,
  ordinaryWhitePriorMeans,
  parentAverageOrdinaryWhite,
  realizedOrdinaryWhiteLiabilities,
} from './appearanceMarkingModel.mjs';
import { mendelianSamplingScale } from './appearancePigmentModel.mjs';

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
const developmentKeys = ['developmentModelVersion', 'seed', 'ordinaryWhiteMasks'];
const faceMaskKeys = ['maskId', ...faceGeometryKeys];
const legMaskKeys = ['maskId', ...legGeometryKeys];
const maxSeedAttempts = 64;
const maxConditionedAttempts = 8;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function problemFrom(error) {
  return { code: 'buildFailed', message: String(error?.message ?? error) };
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

const quarantined = (kind, problems) => ({
  ordinaryWhite: quarantinedOrdinaryWhiteBlock(kind, problems),
  development: null,
});

/**
 * The live marking words of a phenotype, checked against the live
 * vocabulary.
 *
 * @param {unknown} liveMarkings - a phenotype (faceMarking, legMarkings)
 * @returns {{ words: Object<string, string>|null, problems: object[] }}
 */
export function liveMarkingWords(liveMarkings) {
  if (!isPlainObject(liveMarkings) || !isPlainObject(liveMarkings.legMarkings)) {
    return { words: null, problems: [{ code: 'liveMarkingsMissing' }] };
  }
  const words = { face: liveMarkings.faceMarking };
  for (const leg of legRegions) {
    words[leg] = liveMarkings.legMarkings[leg];
  }
  const problems = ordinaryWhiteRegions
    .filter(region => !(region === 'face' ? liveFaceWords : liveLegWords).includes(words[region]))
    .map(region => ({ code: 'liveMarkingUnknown', region }));
  return problems.length > 0 ? { words: null, problems } : { words, problems };
}

function readsAs(masks, words) {
  const labels = ordinaryWhiteLabels(masks);
  return (
    labels.face.legacyTerm === words.face &&
    legRegions.every(leg => labels.legs[leg].legacyTerm === words[leg])
  );
}

/** The draw failures that mean "these intervals cannot be drawn on", not a bug. */
const unreachableDrawErrors = new Set([
  'ordinaryWhiteIntervalUnreachable',
  'ordinaryWhiteDrawExhausted',
]);

/**
 * A conditioned draw, or null when the intervals hold no probability for it
 * (for example a word that holds at a single scan point: a zero-width
 * interval). Any other error is a bug and still throws.
 */
function conditionedDrawOrNull(input) {
  try {
    return drawConditionedOrdinaryWhite(input);
  } catch (error) {
    if (unreachableDrawErrors.has(error?.message)) {
      return null;
    }
    throw error;
  }
}

/**
 * The block and development for a prior. With words, each seed is tried until
 * every word is reachable, and the draw is conditioned on the words; without,
 * the first seed and a free draw are used.
 */
function realize({ prior, words, facts, nextSeed, rng, provenance }) {
  const attempts = words === null ? 1 : maxSeedAttempts;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const seed = nextSeed();
    const patternShifts = ordinaryWhitePatternShifts({ seed, facts });
    if (words === null) {
      const drawn = prior.freeDraw();
      return finish(seed, { ...drawn, patternShifts }, provenance);
    }
    const intervals = {};
    for (const region of ordinaryWhiteRegions) {
      intervals[region] = liabilityIntervalsForLiveWord({
        seed,
        region,
        liveWord: words[region],
      }).map(([low, high]) => [low - patternShifts[region], high - patternShifts[region]]);
    }
    if (ordinaryWhiteRegions.some(region => intervals[region].length === 0)) {
      continue;
    }
    for (let draw = 0; draw < maxConditionedAttempts; draw++) {
      const drawn = conditionedDrawOrNull({
        centre: prior.centre,
        scale: prior.scale,
        intervals,
        rng,
      });
      if (drawn === null) {
        // This seed's intervals hold no probability (a word reached at a
        // single scan point): a failed attempt, so the next seed is tried.
        break;
      }
      const result = finish(seed, { ...drawn, patternShifts }, provenance);
      if (readsAs(result.development.ordinaryWhiteMasks, words)) {
        return result;
      }
    }
  }
  return quarantined(provenance.kind, [{ code: 'liveMarkingsUnreachable' }]);
}

function finish(seed, values, provenance) {
  return {
    ordinaryWhite: {
      ordinaryWhiteModelVersion,
      status: 'current',
      breedingValues: values.breedingValues,
      residuals: values.residuals,
      patternShifts: values.patternShifts,
      provenance,
      problems: [],
    },
    development: {
      developmentModelVersion,
      seed,
      ordinaryWhiteMasks: developOrdinaryWhiteMasks({
        seed,
        liabilities: realizedOrdinaryWhiteLiabilities(values),
      }),
    },
  };
}

/** The words to condition on, or null for a free draw; problems when unreadable. */
function wordsFor(liveMarkings) {
  return liveMarkings === undefined
    ? { words: null, problems: [] }
    : liveMarkingWords(liveMarkings);
}

/**
 * A foundation horse: breed priors from its breed's marking data, its own
 * developmental seed, and (before the cutover) its live words.
 *
 * @param {{ markingBias?: unknown, colorGenotype?: unknown, liveMarkings?: unknown, rng: () => number }} input
 * @returns {{ ordinaryWhite: object, development: object|null }} never throws
 */
export function buildFoundationOrdinaryWhite({ markingBias, colorGenotype, liveMarkings, rng }) {
  try {
    const read = wordsFor(liveMarkings);
    if (read.problems.length > 0) {
      return quarantined('breedSeed', read.problems);
    }
    const { means, sources } = ordinaryWhitePriorMeans({ markingBias });
    return realize({
      prior: { centre: means, scale: 1, freeDraw: () => drawFoundationOrdinaryWhite(means, rng) },
      words: read.words,
      facts: ordinaryWhitePatternFacts(colorGenotype),
      nextSeed: () => newDevelopmentSeed(rng),
      rng,
      provenance: {
        kind: 'breedSeed',
        regions: sources,
        conditionedOn: read.words ? 'liveMarkings' : 'nothing',
      },
    });
  } catch (error) {
    return quarantined('breedSeed', [problemFrom(error)]);
  }
}

function inherited({
  sireBlock,
  damBlock,
  colorGenotype,
  liveMarkings,
  rng,
  relatedness,
  nextSeed,
}) {
  try {
    const parents = [
      ['sire', readOrdinaryWhiteBlock(sireBlock)],
      ['dam', readOrdinaryWhiteBlock(damBlock)],
    ];
    const parentProblems = parents
      .filter(([, parentRead]) => parentRead.state !== 'current' && !neverCurrent(parentRead))
      .map(([parent, parentRead]) => ({
        code: 'parentOrdinaryWhiteNotCurrent',
        parent,
        state: parentRead.state,
      }));
    if (parentProblems.length > 0) {
      return quarantined('inherited', parentProblems);
    }
    const read = wordsFor(liveMarkings);
    if (read.problems.length > 0) {
      return quarantined('inherited', read.problems);
    }
    // A parent whose block can never become current is stood in for by a
    // draw from the population prior, as for an unknown parent, so its line
    // is never left waiting. The foal's block says so.
    const standInMeans = ordinaryWhitePriorMeans().means;
    const stoodIn = [];
    const valuesOf = (parent, parentRead) => {
      if (parentRead.state === 'current') {
        return parentRead.block.breedingValues;
      }
      stoodIn.push({
        code: 'parentOrdinaryWhiteStoodIn',
        parent,
        reasons: parentRead.block.problems.map(problem => problem?.code),
      });
      return drawFoundationOrdinaryWhite(standInMeans, rng).breedingValues;
    };
    const sireValues = valuesOf(...parents[0]);
    const damValues = valuesOf(...parents[1]);
    const built = realize({
      prior: {
        centre: parentAverageOrdinaryWhite(sireValues, damValues),
        scale: mendelianSamplingScale(relatedness.sireInbreeding, relatedness.damInbreeding),
        freeDraw: () => drawInheritedOrdinaryWhite(sireValues, damValues, rng, relatedness),
      },
      words: read.words,
      facts: ordinaryWhitePatternFacts(colorGenotype),
      nextSeed,
      rng,
      provenance: {
        kind: 'inherited',
        regions: Object.fromEntries(ordinaryWhiteRegions.map(region => [region, 'inherited'])),
        conditionedOn: read.words ? 'liveMarkings' : 'nothing',
      },
    });
    if (stoodIn.length > 0 && built.ordinaryWhite.status === 'current') {
      built.ordinaryWhite.problems = stoodIn;
    }
    return built;
  } catch (error) {
    return quarantined('inherited', [problemFrom(error)]);
  }
}

/**
 * Whether a parent's block is quarantined for good: quarantined for any
 * reason other than waiting for its own parents (no readable words, words no
 * seed could reach, a failed build). Nothing would ever finish it, so its
 * foals must not wait for it.
 */
function neverCurrent(parentRead) {
  return parentRead.state === 'quarantined' && !awaitsParentOrdinaryWhite(parentRead.block);
}

/**
 * A foal: its parents' breeding values only (never their masks, residuals or
 * words), Mendelian sampling reduced for inbred parents, its own seed and
 * (before the cutover) its own live words.
 *
 * @param {{ sireBlock: unknown, damBlock: unknown, colorGenotype?: unknown, liveMarkings?: unknown,
 *   rng: () => number, relatedness?: { sireInbreeding?: number, damInbreeding?: number } }} input
 * @returns {{ ordinaryWhite: object, development: object|null }} never throws
 */
export function buildInheritedOrdinaryWhite({ relatedness = {}, rng, ...input }) {
  return inherited({ ...input, rng, relatedness, nextSeed: () => newDevelopmentSeed(rng) });
}

/** Whether a block is a foal's, quarantined only because a parent had no current block. */
export function awaitsParentOrdinaryWhite(block) {
  const read = readOrdinaryWhiteBlock(block);
  return (
    read.state === 'quarantined' &&
    read.block.provenance.kind === 'inherited' &&
    read.block.problems.length > 0 &&
    read.block.problems.every(problem => problem?.code === 'parentOrdinaryWhiteNotCurrent')
  );
}

/** A deterministic draw source and seed source for one horse and purpose (backfills). */
function horseSources(horseId, purpose) {
  const seedRng = seededDevelopmentRandom(`horse:${horseId}`, `${purpose}Seed`);
  return {
    rng: seededDevelopmentRandom(`horse:${horseId}`, purpose),
    nextSeed: () => newDevelopmentSeed(seedRng),
  };
}

/**
 * A waiting foal once both parents have current blocks (the backfill): the
 * birth rule with draws seeded from the foal's id, so a dry run and an apply
 * agree.
 */
export function buildLateInheritedOrdinaryWhite({ horseId, relatedness = {}, ...input }) {
  return inherited({ ...input, relatedness, ...horseSources(horseId, 'lateInherited') });
}

/**
 * A horse that existed before this slice (the backfill): breed priors,
 * conditioned on the words it shows, every region 'legacyInferred'.
 * Deterministic per horse id. A horse with no readable words is quarantined
 * (nothing is guessed).
 *
 * @param {{ horseId: number, markingBias?: unknown, colorGenotype?: unknown, phenotype: unknown }} input
 * @returns {{ ordinaryWhite: object, development: object|null }} never throws
 */
export function buildLegacySeedOrdinaryWhite({ horseId, markingBias, colorGenotype, phenotype }) {
  try {
    const read = liveMarkingWords(phenotype);
    if (read.problems.length > 0) {
      return quarantined('legacySeed', read.problems);
    }
    const { means } = ordinaryWhitePriorMeans({ markingBias });
    const { rng, nextSeed } = horseSources(horseId, 'legacySeed');
    return realize({
      prior: { centre: means, scale: 1, freeDraw: () => drawFoundationOrdinaryWhite(means, rng) },
      words: read.words,
      facts: ordinaryWhitePatternFacts(colorGenotype),
      nextSeed,
      rng,
      provenance: {
        kind: 'legacySeed',
        regions: Object.fromEntries(ordinaryWhiteRegions.map(region => [region, 'legacyInferred'])),
        conditionedOn: 'liveMarkings',
      },
    });
  } catch (error) {
    return quarantined('legacySeed', [problemFrom(error)]);
  }
}

// --- reading -------------------------------------------------------------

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

const isPermille = value => Number.isInteger(value) && value >= 0 && value <= 1000;
const isUnit = value => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1;

function maskProblems(seed, region, mask) {
  if (mask === null) {
    return [];
  }
  const keys = region === 'face' ? faceMaskKeys : legMaskKeys;
  if (
    !isPlainObject(mask) ||
    Object.keys(mask).length !== keys.length ||
    keys.some(key => !Object.hasOwn(mask, key))
  ) {
    return [{ code: 'invalidMask', region }];
  }
  const { maskId, ...geometry } = mask;
  const shapeOk =
    region === 'face'
      ? ['forehead', 'nasalBridge', 'muzzle', 'bridgeWidth', 'edgeIrregularity'].every(key =>
          isPermille(geometry[key]),
        ) &&
        typeof geometry.connectedForeheadBridge === 'boolean' &&
        typeof geometry.connectedBridgeMuzzle === 'boolean' &&
        isUnit(geometry.sideBias) &&
        geometry.forehead + geometry.nasalBridge + geometry.muzzle > 0
      : isPermille(geometry.height) &&
        geometry.height > 0 &&
        isPermille(geometry.boundaryIrregularity) &&
        isUnit(geometry.medialLateralSkew) &&
        Number.isInteger(geometry.ermineSpots) &&
        geometry.ermineSpots >= 0;
  if (!shapeOk) {
    return [{ code: 'invalidMask', region }];
  }
  return maskId === maskIdFor(seed, region, geometry) ? [] : [{ code: 'maskIdMismatch', region }];
}

/** Every problem with a stored development block's shape. */
export function developmentBlockProblems(development) {
  if (!isPlainObject(development)) {
    return [{ code: 'notAnObject' }];
  }
  const problems = [];
  if (
    Object.keys(development).length !== developmentKeys.length ||
    developmentKeys.some(key => !Object.hasOwn(development, key))
  ) {
    problems.push({ code: 'unexpectedKey' });
  }
  if (development.developmentModelVersion !== developmentModelVersion) {
    problems.push({ code: 'wrongDevelopmentModelVersion' });
  }
  if (!isDevelopmentSeed(development.seed)) {
    return [...problems, { code: 'invalidSeed' }];
  }
  const masks = development.ordinaryWhiteMasks;
  if (
    !isPlainObject(masks) ||
    Object.keys(masks).length !== 2 ||
    !Object.hasOwn(masks, 'faceMarkingMask') ||
    !isPlainObject(masks.legMarkingMasks) ||
    Object.keys(masks.legMarkingMasks).length !== legRegions.length ||
    legRegions.some(leg => !Object.hasOwn(masks.legMarkingMasks, leg))
  ) {
    return [...problems, { code: 'invalidMasks' }];
  }
  problems.push(...maskProblems(development.seed, 'face', masks.faceMarkingMask));
  for (const leg of legRegions) {
    problems.push(...maskProblems(development.seed, leg, masks.legMarkingMasks[leg]));
  }
  return problems;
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
