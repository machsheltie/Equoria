/**
 * appearanceHairModel.mjs
 *
 * Genetics Equoria-8xxnf.16 (master spec §§5.1, 5.2, 6.1, 7.4, 10): the hidden
 * quantitative hair block, kept in the horse's tendency record beside the
 * pigment block. Dark until the cutover (q404, q440, Q-GEN-CUTOVER) and private
 * for good (q274, Q-GEN-VET-DISPLAY: no exact value ever reaches a player).
 *
 * Owner ruling Q-DESK-643 A (2026-12-14): a horse's hair shows inherited looks
 * only. It is fixed at birth from the parents and never changes: there is no
 * winter coat, no season, no grooming, breakage, rubbing or clipping state.
 * So the block holds only what is drawn at birth, and the realized look is a
 * function of the block alone (no age, season or condition input). The spec's
 * winter-coat response and seasonal mustache rows are left out
 * (hairExcludedTraits).
 *
 *   {
 *     hairModelVersion: 1,
 *     status: 'current' | 'quarantined',
 *     breedingValues: { <hairTraits>: latent } | null,   // transmitted
 *     residuals: { <hairTraits>: latent } | null,        // stable, never transmitted
 *     development: { seed, whorls: [ { site, vertical, lateral, direction } ] } | null,
 *     provenance: { kind: 'breedSeed' | 'inherited',
 *                   axes: { <trait>: 'populationDefault' | 'breedEvidence' | 'inherited' } },
 *     problems: [ { code, ... } ]
 *   }
 *
 *   - Each trait is a latent score on a standard-normal scale, phenotype =
 *     breeding value + residual, with the same q439 naming scale as the
 *     pigment axes: score = 500 + 100 x latent / sqrt(1 - h²/2), so full
 *     siblings vary by SD 100.
 *   - Heritability follows the spec's evidence class (§5.2): estimated or
 *     genomic-association traits may be bred for (mane length 0.6, whorl
 *     position 0.4); population-aggregation traits shape founders without
 *     strong resemblance (0.25-0.3); suspected-heritable traits get a low
 *     strength (0.15-0.25). §5.1 says strength is an implementation choice.
 *   - Founders draw correlated breeding values around their breed's means. A
 *     breed mean other than the population default needs a sourced,
 *     pure-breed score in the breed profile's `hairPriorScores` (Q-760; an
 *     approved crossbreed may use its parent breeds, Q-813); otherwise 500.
 *   - A foal's breeding value is its parents' average plus Mendelian sampling
 *     (½(1 - mean parental inbreeding) x the additive covariance). Residuals
 *     and the exact whorl layout never enter it (§7.4: the tendency is
 *     inherited, the layout is not).
 *   - The whorl layout and the developmental seed are drawn once at birth and
 *     stored, so the same horse always renders the same whorls; the seed also
 *     fixes the BR1 stripe field (appearanceHairPhenotype.mjs).
 *   - Molecular hair genes (KRT25, SP6, BR1) are not here: they are DNA in the
 *     appearance genome and override the look in appearanceHairPhenotype.mjs.
 *     There are no generic curly, longhair, satin, mustache, mammoth,
 *     feathering or whorl alleles (spec §§4.7, 5).
 *   - Appearance only (q410): no health effect anywhere.
 *
 * Every builder never throws: a failure becomes a quarantined block. Pure: no
 * database access, no live colour engine import.
 */

import { createHash } from 'node:crypto';
import { birthVariationSd, inverseStandardNormal } from './appearanceTendencyModel.mjs';
import { choleskyLower, mendelianSamplingScale } from './appearancePigmentModel.mjs';
import { round4Within } from './appearanceRounding.mjs';
import { buildFailedProblem, lateBuild, onlyWaits } from './appearanceLateBuild.mjs';

export const hairModelVersion = 1;

/** The breed-prior status a sourced hair score must carry (as for pigment). */
export const hairPriorScoreStatus = 'gameplayEstimate';

const latentBound = 8;
const maxDrawAttempts = 10000;

const definition = (trait, inheritanceEvidence, strength, heritability, playerVisibility) =>
  Object.freeze({
    trait,
    inheritanceEvidence: Object.freeze(inheritanceEvidence),
    strength,
    heritability,
    playerVisibility,
  });

/**
 * The inherited hair traits (spec §5.1, camelCase). `playerVisibility` is the
 * spec's player-visibility column: an estimate is shown only after the horse's
 * paid Genetic Testing (q419, Q-GEN-VET-DISPLAY); the look is always visible.
 */
export const hairTraitDefinitions = Object.freeze([
  definition(
    'maneLength',
    ['heritabilityEstimated', 'genomicAssociation'],
    'high',
    0.6,
    'estimateAndObservation',
  ),
  definition('tailLength', ['suspectedHeritable'], 'lowMedium', 0.25, 'estimateAndObservation'),
  definition('maneDensity', ['populationAggregation'], 'lowMedium', 0.25, 'estimateAndObservation'),
  definition('tailDensity', ['suspectedHeritable'], 'low', 0.15, 'observationAndCoarseEstimate'),
  definition(
    'forelockDensity',
    ['populationAggregation'],
    'lowMedium',
    0.25,
    'estimateAndObservation',
  ),
  definition('feathering', ['populationAggregation'], 'mediumLow', 0.3, 'estimateAndObservation'),
  definition('hairWave', ['suspectedHeritable'], 'low', 0.15, 'observationAndCoarseEstimate'),
  definition('hairSheen', ['populationAggregation'], 'low', 0.15, 'observationOnly'),
  definition(
    'uprightManeLiability',
    ['populationAggregation'],
    'mediumLow',
    0.3,
    'estimateAndObservation',
  ),
  definition('whorlPosition', ['heritabilityEstimated'], 'medium', 0.4, 'estimateAndObservation'),
  definition(
    'whorlCount',
    ['heritabilityEstimated'],
    'lowMedium',
    0.25,
    'observationAndCoarseEstimate',
  ),
]);

/** The inherited hair traits, in their stored order. */
export const hairTraits = Object.freeze(hairTraitDefinitions.map(entry => entry.trait));

/** Spec §5.1 rows that are seasonal, left out under Q-DESK-643 A and the no-seasons ruling. */
export const hairExcludedTraits = Object.freeze([
  Object.freeze({ trait: 'winterCoatResponse', ruling: 'qDesk643' }),
  Object.freeze({ trait: 'mustacheLiability', ruling: 'noSeasons' }),
]);

/**
 * Additive genetic correlations (implementation choices from the spec's
 * wording): tail length is "correlated with mane length", forelock density
 * "correlated with mane density"; upright manes are short. Unlisted pairs are 0.
 */
export const hairGeneticCorrelations = Object.freeze({
  'maneLength:tailLength': 0.5,
  'maneLength:maneDensity': 0.3,
  'maneDensity:forelockDensity': 0.5,
  'maneDensity:tailDensity': 0.4,
  'maneLength:uprightManeLiability': -0.3,
});

const heritabilityOf = Object.fromEntries(
  hairTraitDefinitions.map(entry => [entry.trait, entry.heritability]),
);

/** The genetic correlation between two hair traits (1 on the diagonal). */
export function hairGeneticCorrelation(a, b) {
  if (a === b) {
    return 1;
  }
  return hairGeneticCorrelations[`${a}:${b}`] ?? hairGeneticCorrelations[`${b}:${a}`] ?? 0;
}

/** The additive (breeding-value) covariance matrix in stored trait order. */
export function hairAdditiveCovariance() {
  const sd = hairTraitDefinitions.map(entry => Math.sqrt(entry.heritability));
  return hairTraits.map((a, i) =>
    hairTraits.map((b, j) => sd[i] * sd[j] * hairGeneticCorrelation(a, b)),
  );
}

const additiveCholesky = choleskyLower(hairAdditiveCovariance());
const residualSd = hairTraitDefinitions.map(entry => Math.sqrt(1 - entry.heritability));

// --- the naming scale (owner ruling q439) ---------------------------------

/** Naming-scale points per latent unit: 100 / sqrt(1 - h²/2). Null for an unknown trait. */
export function hairScorePerLatent(trait) {
  const h2 = heritabilityOf[trait];
  return h2 === undefined ? null : birthVariationSd / Math.sqrt(1 - h2 / 2);
}

/** A latent value as a 0-1000 integer (500 at the mean, linear, clamped). Null when unusable. */
export function hairScore(latent, trait) {
  const perLatent = hairScorePerLatent(trait);
  if (typeof latent !== 'number' || Number.isNaN(latent) || perLatent === null) {
    return null;
  }
  return Math.min(1000, Math.max(0, Math.round(500 + perLatent * latent)));
}

// --- random sources ------------------------------------------------------

/**
 * A deterministic uniform source (sfc32 seeded from SHA-256) for one horse and
 * one purpose, so a backfill dry run and its apply agree.
 *
 * @param {number|string} horseId
 * @param {string} purpose
 * @returns {() => number} draws in (0, 1)
 */
export function seededHairRandom(horseId, purpose) {
  const digest = createHash('sha256')
    .update(`appearanceHair:${hairModelVersion}:${purpose}:${horseId}`)
    .digest();
  let a = digest.readUInt32BE(0);
  let b = digest.readUInt32BE(4);
  let c = digest.readUInt32BE(8);
  let d = digest.readUInt32BE(12);
  return () => {
    let t = (a + b) | 0;
    d = (d + 1) | 0;
    t = (t + d) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return ((t >>> 0) + 0.5) / 4294967296;
  };
}

function uniformDraw(rng) {
  for (let attempt = 0; attempt < maxDrawAttempts; attempt++) {
    const u = rng();
    if (u > 0 && u < 1) {
      return u;
    }
  }
  throw new Error('hairDrawExhausted');
}

const standardNormalDraw = rng => inverseStandardNormal(uniformDraw(rng));
function correlatedDraw(scale, rng) {
  const z = hairTraits.map(() => standardNormalDraw(rng));
  return additiveCholesky.map(
    row => scale * row.reduce((sum, weight, k) => sum + weight * z[k], 0),
  );
}

function residualDraw(rng) {
  return Object.fromEntries(
    hairTraits.map((trait, i) => [
      trait,
      round4Within(latentBound, residualSd[i] * standardNormalDraw(rng)),
    ]),
  );
}

// --- breed priors ----------------------------------------------------------

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Whether a breed-profile hair score is usable evidence: 0-1000, sourced, gameplay estimate. */
export function isSourcedHairPriorScore(entry) {
  return (
    isPlainObject(entry) &&
    Number.isFinite(entry.value) &&
    entry.value >= 0 &&
    entry.value <= 1000 &&
    entry.status === hairPriorScoreStatus &&
    typeof entry.source === 'string' &&
    entry.source.trim() !== ''
  );
}

/**
 * Founder means (latent) and their sources. Only a sourced score on a hair
 * trait moves a mean off the population default; anything else is ignored.
 *
 * @param {{ hairPriorScores?: unknown }} [input]
 * @returns {{ means: Object<string, number>, sources: Object<string, string> }}
 */
export function hairPriorMeans({ hairPriorScores } = {}) {
  const scores = isPlainObject(hairPriorScores) ? hairPriorScores : {};
  const means = {};
  const sources = {};
  for (const trait of hairTraits) {
    const entry = Object.hasOwn(scores, trait) ? scores[trait] : null;
    const evidence = isSourcedHairPriorScore(entry);
    means[trait] = evidence ? (entry.value - 500) / hairScorePerLatent(trait) : 0;
    sources[trait] = evidence ? 'breedEvidence' : 'populationDefault';
  }
  return { means, sources };
}

// --- realized scores and the permanent layout ------------------------------

/**
 * The realized 0-1000 score per trait: breeding value + residual. The block is
 * the only input (Q-DESK-643: nothing about hair changes after birth).
 */
export function realizedHairScores(block) {
  return Object.fromEntries(
    hairTraits.map(trait => [
      trait,
      hairScore(block.breedingValues[trait] + block.residuals[trait], trait),
    ]),
  );
}

/** Facial/neck whorl count from the realized count score (one at least). */
const whorlCountFor = score => 1 + (score >= 620 ? 1 : 0) + (score >= 800 ? 1 : 0);
const clampInt = (value, low, high) => Math.max(low, Math.min(high, Math.round(value))) + 0;
const directionFrom = u => (u < 0.5 ? 'clockwise' : 'counterclockwise');

/**
 * The exact whorl layout, drawn once at birth (§7.4). The main whorl sits on
 * the forehead at a height set by the realized position score (0 is between
 * the eyes, + is higher); extra whorls are a second forehead whorl or one on
 * the crest (vertical = place along the crest, 0-100).
 */
function drawWhorlLayout(scores, rng) {
  const count = whorlCountFor(scores.whorlCount);
  const main = {
    site: 'forehead',
    vertical: clampInt((scores.whorlPosition - 500) / 6, -50, 50),
    lateral: clampInt((uniformDraw(rng) - 0.5) * 40, -20, 20),
    direction: directionFrom(uniformDraw(rng)),
  };
  const whorls = [main];
  for (let i = 1; i < count; i++) {
    const onForehead = uniformDraw(rng) < 0.5;
    whorls.push({
      site: onForehead ? 'forehead' : 'crest',
      vertical: onForehead
        ? clampInt(main.vertical + 8 + uniformDraw(rng) * 12, -50, 70)
        : clampInt(uniformDraw(rng) * 100, 0, 100),
      lateral: clampInt((uniformDraw(rng) - 0.5) * 40, -20, 20),
      direction: directionFrom(uniformDraw(rng)),
    });
  }
  return whorls;
}

const seedWord = rng =>
  Math.floor(uniformDraw(rng) * 4294967296)
    .toString(16)
    .padStart(8, '0');

function development(values, rng) {
  const seed = `${seedWord(rng)}${seedWord(rng)}`;
  return { seed, whorls: drawWhorlLayout(realizedHairScores(values), rng) };
}

// --- blocks ----------------------------------------------------------------

const statuses = new Set(['current', 'quarantined']);
const kinds = new Set(['breedSeed', 'inherited']);
const axisSources = new Set(['populationDefault', 'breedEvidence', 'inherited']);
const blockKeys = [
  'hairModelVersion',
  'status',
  'breedingValues',
  'residuals',
  'development',
  'provenance',
  'problems',
];
const provenanceKeys = ['kind', 'axes'];
const whorlKeys = ['site', 'vertical', 'lateral', 'direction'];
const whorlSites = new Set(['forehead', 'crest']);
const whorlDirections = new Set(['clockwise', 'counterclockwise']);

/** A block with no usable values. */
export function quarantinedHairBlock(kind, problems) {
  return {
    hairModelVersion,
    status: 'quarantined',
    breedingValues: null,
    residuals: null,
    development: null,
    provenance: { kind, axes: {} },
    problems,
  };
}

function currentBlock(provenance, values, rng) {
  return {
    hairModelVersion,
    status: 'current',
    breedingValues: values.breedingValues,
    residuals: values.residuals,
    development: development(values, rng),
    provenance,
    problems: [],
  };
}

/**
 * A foundation horse: correlated breeding values around its breed means, its
 * own residuals, then its permanent developmental seed and whorl layout.
 *
 * @param {{ hairPriorScores?: unknown, rng: () => number }} input
 * @returns {object} the block; never throws
 */
export function buildFoundationHairBlock({ hairPriorScores, rng }) {
  try {
    const { means, sources } = hairPriorMeans({ hairPriorScores });
    const deviation = correlatedDraw(1, rng);
    const breedingValues = Object.fromEntries(
      hairTraits.map((trait, i) => [trait, round4Within(latentBound, means[trait] + deviation[i])]),
    );
    const values = { breedingValues, residuals: residualDraw(rng) };
    return currentBlock({ kind: 'breedSeed', axes: sources }, values, rng);
  } catch (error) {
    return quarantinedHairBlock('breedSeed', [buildFailedProblem(error)]);
  }
}

/**
 * A foal: its parents' average breeding values plus correlated Mendelian
 * sampling (reduced for parental inbreeding), its own residuals and its own
 * whorl layout. Only the parents' breeding values are read. A parent without
 * a current block quarantines the foal's block.
 *
 * @param {{ sireHair: unknown, damHair: unknown, rng: () => number,
 *   relatedness?: { sireInbreeding?: number, damInbreeding?: number } }} input
 * @returns {object} the block; never throws
 */
export function buildInheritedHairBlock({ sireHair, damHair, rng, relatedness = {} }) {
  try {
    const sire = readHairBlock(sireHair);
    const dam = readHairBlock(damHair);
    const parentProblems = [
      ['sire', sire],
      ['dam', dam],
    ]
      .filter(([, read]) => read.state !== 'current')
      .map(([parent, read]) => ({ code: 'parentHairNotCurrent', parent, state: read.state }));
    if (parentProblems.length > 0) {
      return quarantinedHairBlock('inherited', parentProblems);
    }
    const sampling = correlatedDraw(
      mendelianSamplingScale(relatedness.sireInbreeding, relatedness.damInbreeding),
      rng,
    );
    const breedingValues = Object.fromEntries(
      hairTraits.map((trait, i) => [
        trait,
        round4Within(
          latentBound,
          (sire.block.breedingValues[trait] + dam.block.breedingValues[trait]) / 2 + sampling[i],
        ),
      ]),
    );
    const values = { breedingValues, residuals: residualDraw(rng) };
    const axes = Object.fromEntries(hairTraits.map(trait => [trait, 'inherited']));
    return currentBlock({ kind: 'inherited', axes }, values, rng);
  } catch (error) {
    return quarantinedHairBlock('inherited', [buildFailedProblem(error)]);
  }
}

/**
 * Whether a block is a foal's that only waits to be finished: for a parent to
 * have a current block, or for a late build to be given the horse's number.
 */
export function awaitsParentHair(block) {
  const read = readHairBlock(block);
  return (
    read.state === 'quarantined' &&
    read.block.provenance.kind === 'inherited' &&
    onlyWaits(read.block.problems, 'parentHairNotCurrent')
  );
}

/**
 * Such a foal's block once both parents have current blocks (a backfill): the
 * birth rule on a stream seeded by `horseId`, the text the caller passes (the
 * scripts make it from their seed and the foal's number), so a rebuild agrees.
 */
export function buildLateInheritedHairBlock({ horseId, sireHair, damHair, relatedness = {} }) {
  return lateBuild(horseId, {
    draws: () => seededHairRandom(horseId, 'inherited'),
    build: rng => buildInheritedHairBlock({ sireHair, damHair, rng, relatedness }),
    waits: awaitsParentHair,
    quarantine: quarantinedHairBlock,
  });
}

// --- reading ---------------------------------------------------------------

const isLatent = value =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= latentBound;

function traitMapProblems(map, field) {
  if (!isPlainObject(map)) {
    return [{ code: 'notAnObject', field }];
  }
  const keys = Object.keys(map);
  if (keys.length !== hairTraits.length || !hairTraits.every(trait => isLatent(map[trait]))) {
    return [{ code: 'invalidTraitMap', field }];
  }
  return [];
}

function isWhorl(whorl) {
  return (
    isPlainObject(whorl) &&
    Object.keys(whorl).length === whorlKeys.length &&
    whorlKeys.every(key => Object.hasOwn(whorl, key)) &&
    whorlSites.has(whorl.site) &&
    Number.isInteger(whorl.vertical) &&
    Number.isInteger(whorl.lateral) &&
    whorlDirections.has(whorl.direction)
  );
}

function developmentProblems(dev) {
  if (
    !isPlainObject(dev) ||
    Object.keys(dev).length !== 2 ||
    typeof dev.seed !== 'string' ||
    !/^[0-9a-f]{16}$/.test(dev.seed) ||
    !Array.isArray(dev.whorls) ||
    dev.whorls.length < 1 ||
    dev.whorls.length > 3 ||
    !dev.whorls.every(isWhorl)
  ) {
    return [{ code: 'invalidDevelopment' }];
  }
  return [];
}

/**
 * Provenance is a closed shape like the block itself: exactly `kind` and
 * `axes`, so no nested field (a season, a clip) can ride along in it.
 */
function provenanceProblems(provenance, status) {
  if (
    !isPlainObject(provenance) ||
    Object.keys(provenance).length !== provenanceKeys.length ||
    !provenanceKeys.every(key => Object.hasOwn(provenance, key)) ||
    !kinds.has(provenance.kind) ||
    !isPlainObject(provenance.axes)
  ) {
    return [{ code: 'invalidProvenance' }];
  }
  const axes = Object.entries(provenance.axes);
  const valid =
    status === 'current'
      ? axes.length === hairTraits.length &&
        hairTraits.every(trait => axisSources.has(provenance.axes[trait]))
      : axes.length === 0;
  return valid ? [] : [{ code: 'invalidProvenance' }];
}

/**
 * Every problem with a stored block's shape; empty when it is well formed.
 * The key set is closed: a block carrying any other state (a season, a cut,
 * a clip, damage) is malformed.
 */
export function hairBlockProblems(block) {
  if (!isPlainObject(block)) {
    return [{ code: 'notAnObject' }];
  }
  const problems = [];
  if (Object.keys(block).some(key => !blockKeys.includes(key))) {
    problems.push({ code: 'unexpectedKey' });
  }
  if (block.hairModelVersion !== hairModelVersion) {
    problems.push({ code: 'wrongHairModelVersion' });
  }
  if (!statuses.has(block.status)) {
    problems.push({ code: 'unknownStatus' });
  }
  if (!Array.isArray(block.problems)) {
    problems.push({ code: 'notAList', field: 'problems' });
  }
  problems.push(...provenanceProblems(block.provenance, block.status));
  if (block.status === 'current') {
    problems.push(...traitMapProblems(block.breedingValues, 'breedingValues'));
    problems.push(...traitMapProblems(block.residuals, 'residuals'));
    problems.push(...developmentProblems(block.development));
  } else if (
    block.breedingValues !== null ||
    block.residuals !== null ||
    block.development !== null
  ) {
    problems.push({ code: 'quarantinedWithValues' });
  }
  return problems;
}

/**
 * Check a stored block before anyone uses it. Never throws.
 *
 * @returns {{ state: 'missing'|'unreadable'|'quarantined'|'current', block: object|null, problems: object[] }}
 */
export function readHairBlock(block) {
  if (block === null || block === undefined) {
    return { state: 'missing', block: null, problems: [] };
  }
  const problems = hairBlockProblems(block);
  if (problems.length > 0) {
    return { state: 'unreadable', block: null, problems };
  }
  return { state: block.status, block, problems: [] };
}
