/**
 * appearancePigmentRecord.mjs
 *
 * Genetics Equoria-8xxnf.9: the stored pigment block, kept inside the horse's
 * hidden tendency record next to the four slice 4 tendencies (which it never
 * changes). Dark until the cutover (q404, q440, Q-GEN-CUTOVER) and private
 * for good (q274, Q-GEN-VET-DISPLAY: no exact value ever reaches a player).
 *
 *   {
 *     pigmentModelVersion: 1,
 *     status: 'current' | 'quarantined',
 *     breedingValues: { <seven axes>: latent number } | null,   // transmitted
 *     residuals: { <seven axes>: latent number } | null,        // stable, never transmitted
 *     provenance: {
 *       kind: 'breedSeed' | 'inherited' | 'legacySeed',
 *       axes: { <axis>: 'populationDefault' | 'breedPrevalence' | 'breedEvidence' | 'inherited' | 'legacyInferred' },
 *       labelSource?: 'colorName' | 'phenotypeShade' | 'standaloneShade' | 'none'   // legacySeed only
 *     },
 *     problems: [ { code, ... } ]
 *   }
 *
 * Every builder here never throws: a failure becomes a quarantined block. A
 * foal whose parent has no current block waits (quarantined) and is finished
 * later by the backfill; it never falls back to a breed prior.
 *
 * Legacy seeding (spec §17) recovers only what an existing label states: a
 * shade name bounds the realized score of the axis the dark classifier reads
 * for that name, so the horse keeps its name, and that axis is marked
 * `legacyInferred`. Nothing becomes an allele or a DNA result. A new horse is
 * fitted to its own name the same way (Equoria-8xxnf.36, `breedSeed`), around
 * its breed's sourced averages.
 *
 * Pure: no database access.
 */

import { familyShadeNames } from './coatColorNaming.mjs';
import { drawBoundedFoundationPigment } from './appearancePigmentConditionedDraw.mjs';
import {
  drawFoundationPigment,
  drawInheritedPigment,
  isLatentPigmentValue,
  pigmentExpressionScore,
  pigmentModelVersion,
  pigmentPriorMeans,
  pigmentTraits,
  realizedPigmentScores,
  seededPigmentRandom,
} from './appearancePigmentModel.mjs';
import { buildFailedProblem, lateBuild, onlyWaits } from './appearanceLateBuild.mjs';

const statuses = new Set(['current', 'quarantined']);
const kinds = new Set(['breedSeed', 'inherited', 'legacySeed']);
const axisSources = new Set([
  'populationDefault',
  'breedPrevalence',
  'breedEvidence',
  'inherited',
  'legacyInferred',
]);
// 'standaloneShade' is no longer written (Equoria-u7xr5.3 retired that column), but a
// block stored before then keeps it as its provenance and stays readable.
const labelSources = new Set(['colorName', 'phenotypeShade', 'standaloneShade', 'none']);
const blockKeys = [
  'pigmentModelVersion',
  'status',
  'breedingValues',
  'residuals',
  'provenance',
  'problems',
];
const maxBoundedAttempts = 50;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * A block with no usable values.
 *
 * @param {'breedSeed'|'inherited'|'legacySeed'} kind
 * @param {object[]} problems
 */
export function quarantinedPigmentBlock(kind, problems) {
  return {
    pigmentModelVersion,
    status: 'quarantined',
    breedingValues: null,
    residuals: null,
    provenance: { kind, axes: {} },
    problems,
  };
}

function currentBlock(provenance, { breedingValues, residuals }) {
  return {
    pigmentModelVersion,
    status: 'current',
    breedingValues,
    residuals,
    provenance,
    problems: [],
  };
}

/**
 * A foundation horse (no parents): correlated draws around the founder means.
 *
 * @param {{ rabicanoPrevalence?: unknown, pigmentPriorScores?: unknown, rng: () => number }} input
 * @returns {object} the block; never throws
 */
export function buildFoundationPigmentBlock({ rabicanoPrevalence, pigmentPriorScores, rng }) {
  try {
    const { means, sources } = pigmentPriorMeans({ rabicanoPrevalence, pigmentPriorScores });
    return currentBlock({ kind: 'breedSeed', axes: sources }, drawFoundationPigment(means, rng));
  } catch (error) {
    return quarantinedPigmentBlock('breedSeed', [buildFailedProblem(error)]);
  }
}

/**
 * A foal: the parents' average breeding values plus Mendelian sampling
 * (reduced for parental inbreeding) and its own residual. A parent without a
 * current block quarantines the foal's block.
 *
 * @param {{ sirePigment: unknown, damPigment: unknown, rng: () => number,
 *   relatedness?: { sireInbreeding?: number, damInbreeding?: number } }} input
 * @returns {object} the block; never throws
 */
export function buildInheritedPigmentBlock({ sirePigment, damPigment, rng, relatedness = {} }) {
  try {
    const sire = readPigmentBlock(sirePigment);
    const dam = readPigmentBlock(damPigment);
    const parentProblems = [
      ['sire', sire],
      ['dam', dam],
    ]
      .filter(([, read]) => read.state !== 'current')
      .map(([parent, read]) => ({ code: 'parentPigmentNotCurrent', parent, state: read.state }));
    if (parentProblems.length > 0) {
      return quarantinedPigmentBlock('inherited', parentProblems);
    }
    const drawn = drawInheritedPigment(
      sire.block.breedingValues,
      dam.block.breedingValues,
      rng,
      relatedness,
    );
    const axes = Object.fromEntries(pigmentTraits.map(trait => [trait, 'inherited']));
    return currentBlock({ kind: 'inherited', axes }, drawn);
  } catch (error) {
    return quarantinedPigmentBlock('inherited', [buildFailedProblem(error)]);
  }
}

/**
 * Whether a block is a foal's that only waits to be finished: for a parent to
 * have a current block, or for a late build to be given the horse's number.
 */
export function awaitsParentPigment(block) {
  const read = readPigmentBlock(block);
  return (
    read.state === 'quarantined' &&
    read.block.provenance.kind === 'inherited' &&
    onlyWaits(read.block.problems, 'parentPigmentNotCurrent')
  );
}

/**
 * Such a foal's block once both parents have current blocks (the backfill):
 * the birth rule with draws seeded from `horseId`, the text the caller passes
 * (the scripts make it from their seed and the foal's number).
 */
export function buildLateInheritedPigmentBlock({
  horseId,
  sirePigment,
  damPigment,
  relatedness = {},
}) {
  return lateBuild(horseId, {
    draws: () => seededPigmentRandom(horseId, 'lateInherited'),
    build: rng => buildInheritedPigmentBlock({ sirePigment, damPigment, rng, relatedness }),
    waits: awaitsParentPigment,
    quarantine: quarantinedPigmentBlock,
  });
}

// --- legacy labels -------------------------------------------------------

const band = (low, high) => Object.freeze([low, high]);

/**
 * What each legacy name states, as realized-score bounds on the axis the dark
 * classifier reads for that name (appearancePigmentRecord.test.mjs checks
 * every name against the classifier). Wild Bay states black distribution
 * only, which the slice 4 tendency already holds.
 */
const legacyNameBounds = Object.freeze({
  'Light Chestnut': { pheomelaninDepth: band(0, 199) },
  'Golden Chestnut': { pheomelaninDepth: band(200, 399) },
  'Standard Chestnut': { pheomelaninDepth: band(400, 599) },
  'Red Chestnut': { pheomelaninDepth: band(600, 749) },
  'Dark Chestnut': { pheomelaninDepth: band(750, 899) },
  'Liver Chestnut': { pheomelaninDepth: band(900, 1000) },
  'Isabella Palomino': { pheomelaninDepth: band(0, 199) },
  'Light Palomino': { pheomelaninDepth: band(200, 399) },
  'Classic Palomino': { pheomelaninDepth: band(400, 599) },
  'Golden Palomino': { pheomelaninDepth: band(600, 749) },
  'Dark Palomino': { pheomelaninDepth: band(750, 899) },
  'Chocolate Palomino': { pheomelaninDepth: band(900, 1000) },
  'Buttermilk Buckskin': { pheomelaninDepth: band(0, 199) },
  'Classic Buckskin': { pheomelaninDepth: band(200, 499) },
  'Golden Buckskin': { pheomelaninDepth: band(500, 749) },
  'Copper Buckskin': { pheomelaninDepth: band(750, 1000) },
  'Honey Bay': { pheomelaninDepth: band(0, 199) },
  'Golden Bay': { pheomelaninDepth: band(200, 399) },
  'Standard Bay': { pheomelaninDepth: band(400, 599), pigmentSaturation: band(0, 699) },
  'Blood Bay': { pheomelaninDepth: band(400, 599), pigmentSaturation: band(700, 1000) },
  'Copper Bay': { pheomelaninDepth: band(600, 799) },
  'Mahogany Bay': { pheomelaninDepth: band(800, 1000) },
  // Equoria-yi7o2: six Seal Brown shades; saturation and black-pigment depth
  // split the red-copper and mahogany bands, as the dark bay classifier does.
  'Light Seal Brown': { pheomelaninDepth: band(0, 399) },
  'Standard Seal Brown': { pheomelaninDepth: band(400, 799), pigmentSaturation: band(300, 1000) },
  'Chocolate Seal Brown': { pheomelaninDepth: band(400, 799), pigmentSaturation: band(0, 299) },
  'Dark Seal Brown': {
    pheomelaninDepth: band(800, 1000),
    pigmentSaturation: band(0, 699),
    eumelaninDepth: band(0, 699),
  },
  'Mahogany Seal Brown': {
    pheomelaninDepth: band(800, 1000),
    pigmentSaturation: band(700, 1000),
    eumelaninDepth: band(0, 699),
  },
  'Black Seal Brown': { pheomelaninDepth: band(800, 1000), eumelaninDepth: band(700, 1000) },
  'Fading Black': { sunFadeLiability: band(pigmentExpressionScore, 1000) },
  'Nonfading Black': {
    sunFadeLiability: band(0, pigmentExpressionScore - 1),
    eumelaninDepth: band(300, 1000),
  },
});

function unionBounds(list) {
  const out = {};
  for (const bounds of list) {
    for (const [trait, [low, high]] of Object.entries(bounds)) {
      out[trait] = out[trait]
        ? [Math.min(out[trait][0], low), Math.max(out[trait][1], high)]
        : [low, high];
    }
  }
  return out;
}

const copyBounds = bounds =>
  Object.fromEntries(Object.entries(bounds).map(([trait, [low, high]]) => [trait, [low, high]]));
const usableShade = shade => typeof shade === 'string' && shade.length > 0 && shade !== 'standard';
const noEvidence = () => ({ bounds: {}, labelSource: 'none', label: null });

/**
 * The pigment evidence in an existing horse's labels. `Horse.phenotype.shade`
 * is the only stored shade (Q-3C; Equoria-u7xr5.3 dropped the standalone
 * column after moving any shade found only there into the phenotype). A bare
 * 'standard' (the engine's default) states nothing.
 *
 * @param {{ phenotype: unknown }} input
 * @returns {{ bounds: Object<string, number[]>, labelSource: string, label: string|null }}
 */
export function legacyPigmentEvidence({ phenotype }) {
  if (!isPlainObject(phenotype) || typeof phenotype.colorName !== 'string') {
    return noEvidence();
  }
  const { colorName } = phenotype;
  if (Object.hasOwn(legacyNameBounds, colorName)) {
    return {
      bounds: copyBounds(legacyNameBounds[colorName]),
      labelSource: 'colorName',
      label: colorName,
    };
  }
  const shade = typeof phenotype.shade === 'string' ? phenotype.shade : null;
  const labelSource = 'phenotypeShade';
  if (!usableShade(shade)) {
    return noEvidence();
  }
  if (
    Object.hasOwn(familyShadeNames, colorName) &&
    Object.hasOwn(familyShadeNames[colorName], shade)
  ) {
    const named = familyShadeNames[colorName][shade];
    const names = (Array.isArray(named) ? named : [named]).filter(name =>
      Object.hasOwn(legacyNameBounds, name),
    );
    if (names.length === 0) {
      return noEvidence();
    }
    return {
      bounds: unionBounds(names.map(name => legacyNameBounds[name])),
      labelSource,
      label: names.join(' / '),
    };
  }
  return noEvidence();
}

/** The legacy rabicano flag as bounds (the legacy engine rolled it on every coat). */
function rabicanoBounds(phenotype) {
  const flag =
    isPlainObject(phenotype) && isPlainObject(phenotype.modifiers)
      ? phenotype.modifiers.isRabicano
      : undefined;
  if (flag === true) {
    return { rabicanoLiability: [pigmentExpressionScore, 1000] };
  }
  if (flag === false) {
    return { rabicanoLiability: [0, pigmentExpressionScore - 1] };
  }
  return {};
}

function withinBounds(scores, bounds) {
  return Object.entries(bounds).every(
    ([trait, [low, high]]) => scores[trait] >= low && scores[trait] <= high,
  );
}

/**
 * A founder draw conditioned on everything the horse's coat states
 * (drawBoundedFoundationPigment), which keeps the axis correlations and
 * splits each bounded phenotype into a breeding value and a residual by its
 * heritability; a draw that rounds onto a band edge is drawn again. `drawn` is
 * null when no attempt fits.
 */
function drawFittingPigment({ phenotype, rabicanoPrevalence, pigmentPriorScores, rng }) {
  const evidence = legacyPigmentEvidence({ phenotype });
  const bounds = { ...evidence.bounds, ...rabicanoBounds(phenotype) };
  const { means, sources } = pigmentPriorMeans({ rabicanoPrevalence, pigmentPriorScores });
  const axes = { ...sources };
  for (const trait of Object.keys(bounds)) {
    axes[trait] = 'legacyInferred';
  }
  for (let attempt = 0; attempt < maxBoundedAttempts; attempt++) {
    const drawn = drawBoundedFoundationPigment(means, bounds, rng);
    if (withinBounds(realizedPigmentScores(drawn), bounds)) {
      return { drawn, axes, labelSource: evidence.labelSource };
    }
  }
  return { drawn: null, axes, labelSource: evidence.labelSource };
}

/**
 * A foundation horse with a color name (Equoria-8xxnf.36): drawn around its
 * breed's averages, inside what its name and rabicano flag state, so the hidden
 * shade is the shade it shows. When those bounds cannot be reached the horse
 * gets the free draw, never a quarantined block, which it could not pass on;
 * only a failing random source quarantines.
 *
 * @param {{ phenotype: unknown, rabicanoPrevalence?: unknown, pigmentPriorScores?: unknown,
 *   rng: () => number }} input
 * @returns {object} the block; never throws
 */
export function buildNamedPigmentBlock({ phenotype, rabicanoPrevalence, pigmentPriorScores, rng }) {
  try {
    const { drawn, axes } = drawFittingPigment({
      phenotype,
      rabicanoPrevalence,
      pigmentPriorScores,
      rng,
    });
    if (drawn) {
      return currentBlock({ kind: 'breedSeed', axes }, drawn);
    }
  } catch (error) {
    if (error?.message !== 'pigmentBoundsUnreachable') {
      return quarantinedPigmentBlock('breedSeed', [buildFailedProblem(error)]);
    }
  }
  return buildFoundationPigmentBlock({ rabicanoPrevalence, pigmentPriorScores, rng });
}

/**
 * A horse that existed before this slice (the backfill). Deterministic per
 * `horseId` (see above); drawn like a new horse's block, but around the
 * population averages.
 *
 * @param {{ horseId: number, phenotype: unknown, rabicanoPrevalence?: unknown }} input
 * @returns {object} the block; never throws
 */
export function buildLegacySeedPigmentBlock({ horseId, phenotype, rabicanoPrevalence }) {
  try {
    const { drawn, axes, labelSource } = drawFittingPigment({
      phenotype,
      rabicanoPrevalence,
      rng: seededPigmentRandom(horseId, 'legacySeed'),
    });
    if (drawn) {
      return currentBlock({ kind: 'legacySeed', axes, labelSource }, drawn);
    }
    return quarantinedPigmentBlock('legacySeed', [{ code: 'legacyBoundsUnreachable' }]);
  } catch (error) {
    return quarantinedPigmentBlock('legacySeed', [buildFailedProblem(error)]);
  }
}

// --- reading -------------------------------------------------------------

function axisMapProblems(values, field) {
  if (!isPlainObject(values)) {
    return [{ code: 'notAnObject', field }];
  }
  const problems = [];
  if (Object.keys(values).length !== pigmentTraits.length) {
    problems.push({ code: 'wrongAxisCount', field });
  }
  for (const trait of pigmentTraits) {
    if (!isLatentPigmentValue(values[trait])) {
      problems.push({ code: 'invalidValue', field, trait });
    }
  }
  return problems;
}

function provenanceProblems(provenance, status) {
  if (
    !isPlainObject(provenance) ||
    !kinds.has(provenance.kind) ||
    !isPlainObject(provenance.axes)
  ) {
    return [{ code: 'invalidProvenance' }];
  }
  const allowed = new Set(
    provenance.kind === 'legacySeed' ? ['kind', 'axes', 'labelSource'] : ['kind', 'axes'],
  );
  const problems = [];
  if (Object.keys(provenance).some(key => !allowed.has(key))) {
    problems.push({ code: 'invalidProvenance' });
  }
  if (provenance.labelSource !== undefined && !labelSources.has(provenance.labelSource)) {
    problems.push({ code: 'invalidLabelSource' });
  }
  const entries = Object.entries(provenance.axes);
  const complete =
    entries.length === pigmentTraits.length &&
    pigmentTraits.every(t => axisSources.has(provenance.axes[t]));
  if (status === 'current' ? !complete : entries.length > 0) {
    problems.push({ code: 'invalidAxisProvenance' });
  }
  return problems;
}

/**
 * Every problem with a stored block's shape; empty when it is well formed.
 *
 * @param {unknown} block
 * @returns {object[]}
 */
export function pigmentBlockProblems(block) {
  if (!isPlainObject(block)) {
    return [{ code: 'notAnObject' }];
  }
  const problems = [];
  if (Object.keys(block).some(key => !blockKeys.includes(key))) {
    problems.push({ code: 'unexpectedKey' });
  }
  if (block.pigmentModelVersion !== pigmentModelVersion) {
    problems.push({ code: 'wrongPigmentModelVersion' });
  }
  if (!statuses.has(block.status)) {
    problems.push({ code: 'unknownStatus' });
  }
  if (!Array.isArray(block.problems)) {
    problems.push({ code: 'notAList', field: 'problems' });
  }
  problems.push(...provenanceProblems(block.provenance, block.status));
  if (block.status === 'current') {
    problems.push(...axisMapProblems(block.breedingValues, 'breedingValues'));
    problems.push(...axisMapProblems(block.residuals, 'residuals'));
  } else if (block.breedingValues !== null || block.residuals !== null) {
    problems.push({ code: 'quarantinedWithValues' });
  }
  return problems;
}

/**
 * Check a stored block before anyone uses it. Never throws.
 *
 * @param {unknown} block
 * @returns {{ state: 'missing'|'unreadable'|'quarantined'|'current', block: object|null, problems: object[] }}
 */
export function readPigmentBlock(block) {
  if (block === null || block === undefined) {
    return { state: 'missing', block: null, problems: [] };
  }
  const problems = pigmentBlockProblems(block);
  if (problems.length > 0) {
    return { state: 'unreadable', block: null, problems };
  }
  return { state: block.status, block, problems: [] };
}

/** The realized 0-1000 scores of a current block, else null. */
export function realizedPigmentScoresOf(block) {
  const read = readPigmentBlock(block);
  return read.state === 'current' ? realizedPigmentScores(read.block) : null;
}
