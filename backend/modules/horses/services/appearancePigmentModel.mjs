/**
 * appearancePigmentModel.mjs
 *
 * Genetics Equoria-8xxnf.9 (master spec §§5.1-6.3): the arithmetic of the
 * hidden quantitative pigment axes that sit beside the four slice 4
 * tendencies. Dark until the cutover (q404, q440, Q-GEN-CUTOVER): nothing on a
 * live colour path reads it, and no response carries it.
 *
 *   - Seven inherited axes: red-pigment depth and hue, black-pigment depth,
 *     pigment saturation, mane-tail contrast, sun-fade liability and rabicano
 *     liability. Each is a latent score on a standard-normal scale:
 *     phenotype = breedingValue + residual, with the founder phenotype
 *     N(breed mean, 1) and the heritability splitting that variance.
 *   - Founders draw correlated breeding values (spec §6.1 multivariate
 *     founder covariance) plus an independent, stable developmental residual.
 *   - A foal's breeding value is its parents' average plus Mendelian sampling
 *     with covariance ½(1 - mean parental inbreeding) x the additive
 *     covariance. Residuals, current appearance and names never enter it.
 *   - Variation follows the owner's ruling q439 (MEDIUM: SD 100 on the
 *     0-1000 scale, the same birth variation as the four slice 4 tendencies).
 *     A latent phenotype maps LINEARLY onto the naming scale,
 *         score = 500 + 100 x latent / siblingLatentSd(axis),
 *     where siblingLatentSd = sqrt(½h² + (1 - h²)) is the latent spread of
 *     full siblings of unrelated parents (Mendelian sampling ½h² plus the
 *     residual 1 - h²). So full siblings vary by SD 100 on every axis, exactly
 *     as a slice 4 foal varies around its parents' average; an inbred pair's
 *     foals vary a little less (½(1 - F) Mendelian sampling). A neutral
 *     founder population is then centred on 500 with SD 100/siblingLatentSd
 *     (104-129 by axis): shades near the breed average are common and the
 *     extremes are bred for, as with the slice 4 tendencies. Breed averages
 *     come from researched prevalence (q438, follow-up Equoria-8xxnf.23).
 *   - Heritability sets parent resemblance inside that fixed sibling spread:
 *     a foal's expected score is 500 + h² x (its parents' average score -
 *     500) for parents typical of their score. Spec §5.2 gives suspected-
 *     heritable axes "a low-strength liability and wide prediction
 *     intervals": under q439 the interval stays SD 100, so the low strength
 *     shows only as a stronger pull back to the breed average (h² 0.15-0.25).
 *     Red-pigment depth (genomic association, medium strength, the axis that
 *     names chestnut, bay, palomino and buckskin shades; §5.2 allows strong
 *     selective breeding for it) uses h² 0.8, close to the slice 4 rule that
 *     centres a foal on its parents' average: two typical Dark Chestnuts have
 *     a Red Chestnut or darker foal about 9 times in 10, rarely a lighter one.
 *     The other heritabilities and the correlations are implementation choices
 *     from the spec's qualitative strength column (§5.1 says strength is not
 *     a biological constant), kept modest and documented here.
 *   - Countershading, frosty roan and Gulastra plume are observation-only: no
 *     transmissible value. Genotype-conditioned priors (ASIP, MC1R, ECA22,
 *     SALL1 region) contribute zero until a calibrated, population-scoped
 *     entry is explicitly enabled (§§6.2.1, 6.3). No SALL1 intensity alleles.
 *   - Appearance only (q410): no health effect anywhere.
 *
 * Pure: no database access, no live colour engine import.
 */

import { createHash } from 'node:crypto';
import { birthVariationSd, inverseStandardNormal } from './appearanceTendencyModel.mjs';
import { modifierDefaults } from './markingGenerationService.mjs';

export const pigmentModelVersion = 1;

/** Naming-scale score at and above which a liability is expressed (sun fade, rabicano). */
export const pigmentExpressionScore = 500;

/** Naming-scale mane-tail contrast at and above which an enabled Gulastra plume shows. */
export const gulastraPlumeScore = 900;

/** The legacy engine's rabicano prevalence when a breed has none. */
export const defaultRabicanoPrevalence = modifierDefaults.rabicano;

const latentBound = 8;
const maxDrawAttempts = 10000;
const maxPedigreeDepth = 64;

const definition = (trait, inheritanceEvidence, strength, heritability) =>
  Object.freeze({ trait, inheritanceEvidence, strength, heritability });

/**
 * The inherited pigment axes (spec §5.1 trait registry, camelCase). Strength
 * words follow the spec; heritability is the implementation value for that
 * strength (the header explains why red-pigment depth uses 0.8).
 */
export const pigmentTraitDefinitions = Object.freeze([
  definition('pheomelaninDepth', 'genomicAssociation', 'medium', 0.8),
  definition('pheomelaninHue', 'suspectedHeritable', 'lowMedium', 0.25),
  definition('eumelaninDepth', 'heritabilityEstimated', 'lowMedium', 0.3),
  definition('pigmentSaturation', 'suspectedHeritable', 'low', 0.2),
  definition('maneTailContrast', 'pedigreeSegregation', 'mediumLow', 0.3),
  definition('sunFadeLiability', 'suspectedHeritable', 'low', 0.15),
  definition('rabicanoLiability', 'pedigreeSegregation', 'lowMedium', 0.25),
]);

/** The inherited axes, in their stored order. */
export const pigmentTraits = Object.freeze(pigmentTraitDefinitions.map(entry => entry.trait));

/**
 * Additive genetic correlations between breeding values (implementation
 * choices). Red and black pigment stay nearly independent so the two axes
 * remain separable; unlisted pairs are 0.
 */
export const pigmentGeneticCorrelations = Object.freeze({
  'pheomelaninDepth:pheomelaninHue': 0.4,
  'pheomelaninDepth:pigmentSaturation': 0.3,
  'pheomelaninHue:pigmentSaturation': 0.3,
  'pheomelaninDepth:eumelaninDepth': 0.2,
  'eumelaninDepth:sunFadeLiability': -0.3,
});

/** Spec §5.1 traits observed on a horse but never transmitted (no breeding value by default). */
export const pigmentObservationTraits = Object.freeze([
  Object.freeze({
    trait: 'countershading',
    inheritanceEvidence: 'inheritanceNotDemonstrated',
    transmissible: false,
  }),
  Object.freeze({
    trait: 'frostyRoan',
    inheritanceEvidence: 'inheritanceNotDemonstrated',
    transmissible: false,
  }),
  Object.freeze({
    trait: 'gulastraPlume',
    inheritanceEvidence: 'suspectedHeritable',
    transmissible: false,
    expressedThrough: 'maneTailContrast',
    enabledByDefault: false,
  }),
]);

/**
 * Genotype-conditioned phenotype priors and candidate-region effects (spec
 * §§6.1, 6.2.1, 6.3). None carries a calibrated shift, none is enabled, so
 * every one contributes zero. They act on the phenotype only, never on a
 * transmitted breeding value, and are never a DNA result.
 */
export const pigmentGenotypeConditionedPriors = Object.freeze([
  Object.freeze({
    id: 'asipHomozygousBayBlackDistribution',
    trait: 'bayBlackDistribution',
    genotypePredicate: Object.freeze({ agouti: 'A/A' }),
    populationScope: Object.freeze([]),
    enabledByDefault: false,
    inheritanceEvidence: 'genomicAssociation',
  }),
  Object.freeze({
    id: 'mc1rHeterozygousPheomelaninDepth',
    trait: 'pheomelaninDepth',
    genotypePredicate: Object.freeze({ extension: 'E/e' }),
    populationScope: Object.freeze([]),
    enabledByDefault: false,
    inheritanceEvidence: 'suspectedHeritable',
  }),
  Object.freeze({
    id: 'eca22AsipRalyBayBlackDistribution',
    trait: 'bayBlackDistribution',
    genotypePredicate: Object.freeze({ eca22AssociatedHaplotype: 'present' }),
    populationScope: Object.freeze([]),
    enabledByDefault: false,
    inheritanceEvidence: 'genomicAssociation',
  }),
  Object.freeze({
    id: 'sall1ChestnutShade',
    trait: 'pheomelaninDepth',
    genotypePredicate: Object.freeze({ sall1CandidateRegion: 'present' }),
    populationScope: Object.freeze([]),
    enabledByDefault: false,
    inheritanceEvidence: 'genomicAssociation',
  }),
]);

// --- normal distribution -------------------------------------------------

/** Complementary error function (Numerical Recipes erfcc, fractional error < 1.2e-7). */
function erfc(x) {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const poly =
    -1.26551223 +
    t *
      (1.00002368 +
        t *
          (0.37409196 +
            t *
              (0.09678418 +
                t *
                  (-0.18628806 +
                    t *
                      (0.27886807 +
                        t *
                          (-1.13520398 +
                            t * (1.48851587 + t * (-0.82215223 + t * 0.17087277))))))));
  const value = t * Math.exp(-z * z + poly);
  return x >= 0 ? value : 2 - value;
}

/** P(Z <= z) for a standard normal Z; NaN for a non-number. */
export function standardNormalCdf(z) {
  if (typeof z !== 'number' || Number.isNaN(z)) {
    return Number.NaN;
  }
  return 0.5 * erfc(-z / Math.SQRT2);
}

// --- the naming scale (owner ruling q439) ---------------------------------

/** Full-sibling spread on the 0-1000 naming scale for unrelated parents (q439 MEDIUM). */
export const pigmentSiblingScoreSd = birthVariationSd;

const heritabilityOf = Object.fromEntries(
  pigmentTraitDefinitions.map(entry => [entry.trait, entry.heritability]),
);

/**
 * Naming-scale points per latent unit for an axis: 100 / sqrt(½h² + 1 - h²),
 * so full siblings of unrelated parents vary by SD 100 (q439). Null for an
 * unknown axis.
 *
 * @param {string} trait
 * @returns {number|null}
 */
export function pigmentScorePerLatent(trait) {
  const h2 = heritabilityOf[trait];
  return h2 === undefined ? null : pigmentSiblingScoreSd / Math.sqrt(1 - h2 / 2);
}

/**
 * A latent phenotype as a 0-1000 naming-scale integer: 500 at the latent
 * mean, linear (q439), clamped at the ends. Null for a non-number or an
 * unknown axis.
 *
 * @param {number} latent
 * @param {string} trait
 * @returns {number|null}
 */
export function pigmentScore(latent, trait) {
  const perLatent = pigmentScorePerLatent(trait);
  if (typeof latent !== 'number' || Number.isNaN(latent) || perLatent === null) {
    return null;
  }
  return Math.min(1000, Math.max(0, Math.round(500 + perLatent * latent)));
}

/**
 * The latent interval whose realized score falls inside [low, high] (both
 * inclusive), for an axis: the inverse of pigmentScore's rounding and clamp.
 *
 * @returns {[number, number]}
 */
export function pigmentLatentInterval(trait, low, high) {
  const perLatent = pigmentScorePerLatent(trait);
  return [
    low <= 0 ? -Infinity : (low - 0.5 - 500) / perLatent,
    high >= 1000 ? Infinity : (high + 0.5 - 500) / perLatent,
  ];
}

// --- covariance ----------------------------------------------------------

/**
 * Lower-triangular L with L Lᵀ = matrix. Throws when the matrix is not
 * symmetric positive definite.
 *
 * @param {number[][]} matrix
 * @returns {number[][]}
 */
export function choleskyLower(matrix) {
  const n = matrix.length;
  const lower = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      if (Math.abs(matrix[i][j] - matrix[j][i]) > 1e-12) {
        throw new Error('pigmentCovarianceNotSymmetric');
      }
      let sum = matrix[i][j];
      for (let k = 0; k < j; k++) {
        sum -= lower[i][k] * lower[j][k];
      }
      if (i === j) {
        if (!(sum > 0)) {
          throw new Error('pigmentCovarianceNotPositiveDefinite');
        }
        lower[i][i] = Math.sqrt(sum);
      } else {
        lower[i][j] = sum / lower[j][j];
      }
    }
  }
  return lower;
}

/** The genetic correlation between two inherited axes (1 on the diagonal). */
export function pigmentGeneticCorrelation(a, b) {
  if (a === b) {
    return 1;
  }
  return pigmentGeneticCorrelations[`${a}:${b}`] ?? pigmentGeneticCorrelations[`${b}:${a}`] ?? 0;
}

/** The additive (breeding-value) covariance matrix in stored trait order. */
export function pigmentAdditiveCovariance() {
  const sd = pigmentTraitDefinitions.map(entry => Math.sqrt(entry.heritability));
  return pigmentTraits.map((a, i) =>
    pigmentTraits.map((b, j) => sd[i] * sd[j] * pigmentGeneticCorrelation(a, b)),
  );
}

const additiveCholesky = choleskyLower(pigmentAdditiveCovariance());
const residualSd = pigmentTraitDefinitions.map(entry => Math.sqrt(1 - entry.heritability));

// --- random sources ------------------------------------------------------

/**
 * A fast deterministic uniform source (sfc32 seeded from SHA-256) for one
 * horse and one purpose, so a backfill dry run and apply agree.
 *
 * @param {number|string} horseId
 * @param {string} purpose
 * @returns {() => number} draws in (0, 1)
 */
export function seededPigmentRandom(horseId, purpose) {
  const digest = createHash('sha256')
    .update(`appearancePigment:${pigmentModelVersion}:${purpose}:${horseId}`)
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

function standardNormalDraw(rng) {
  for (let attempt = 0; attempt < maxDrawAttempts; attempt++) {
    const u = rng();
    if (u > 0 && u < 1) {
      return inverseStandardNormal(u);
    }
  }
  throw new Error('pigmentDrawExhausted');
}

function correlatedDraw(scale, rng) {
  const z = pigmentTraits.map(() => standardNormalDraw(rng));
  return additiveCholesky.map(
    row => scale * row.reduce((sum, weight, k) => sum + weight * z[k], 0),
  );
}

const round4 = value => Math.round(value * 10000) / 10000;

function residualDraw(rng) {
  return Object.fromEntries(
    pigmentTraits.map((trait, i) => [trait, round4(residualSd[i] * standardNormalDraw(rng))]),
  );
}

// --- priors, founders, foals ---------------------------------------------

/**
 * The founder mean (latent scale) for a rabicano prevalence: the threshold
 * model puts that share of founders at or above the expression score.
 *
 * @param {unknown} prevalence
 * @returns {number|null}
 */
export function rabicanoPriorMean(prevalence) {
  if (
    typeof prevalence !== 'number' ||
    !Number.isFinite(prevalence) ||
    prevalence < 0 ||
    prevalence > 1
  ) {
    return null;
  }
  return inverseStandardNormal(Math.min(0.999, Math.max(0.001, prevalence)));
}

/**
 * Founder means and their sources. No breed has documented quantitative
 * evidence for the pigment axes, so they use the neutral population default;
 * rabicano uses the breed's legacy rabicano prevalence where it has one.
 *
 * @param {{ rabicanoPrevalence?: unknown }} [input]
 * @returns {{ means: Object<string, number>, sources: Object<string, string> }}
 */
export function pigmentPriorMeans({ rabicanoPrevalence } = {}) {
  const means = {};
  const sources = {};
  for (const trait of pigmentTraits) {
    means[trait] = 0;
    sources[trait] = 'populationDefault';
  }
  const breedMean = rabicanoPriorMean(rabicanoPrevalence);
  means.rabicanoLiability = breedMean ?? rabicanoPriorMean(defaultRabicanoPrevalence);
  sources.rabicanoLiability = breedMean === null ? 'populationDefault' : 'breedPrevalence';
  return { means, sources };
}

/**
 * A foundation horse: correlated breeding values around the founder means,
 * then an independent stable residual per axis.
 *
 * @param {Object<string, number>} means
 * @param {() => number} rng
 * @returns {{ breedingValues: Object<string, number>, residuals: Object<string, number> }}
 */
export function drawFoundationPigment(means, rng) {
  const deviation = correlatedDraw(1, rng);
  const breedingValues = Object.fromEntries(
    pigmentTraits.map((trait, i) => [trait, round4(means[trait] + deviation[i])]),
  );
  return { breedingValues, residuals: residualDraw(rng) };
}

/** Solve L Lᵀ x = b for x, given the lower Cholesky factor L. */
function choleskySolve(lower, b) {
  const n = b.length;
  const y = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    let sum = b[i];
    for (let k = 0; k < i; k++) {
      sum -= lower[i][k] * y[k];
    }
    y[i] = sum / lower[i][i];
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = y[i];
    for (let k = i + 1; k < n; k++) {
      sum -= lower[k][i] * x[k];
    }
    x[i] = sum / lower[i][i];
  }
  return x;
}

/** A draw from N(mean, sd²) restricted to [low, high] by inverse CDF. */
function truncatedNormalDraw(mean, sd, low, high, rng) {
  let a = (low - mean) / sd;
  let b = (high - mean) / sd;
  // Work in the lower half of the distribution, where the CDF is precise.
  const flip = a > 0;
  if (flip) {
    [a, b] = [-b, -a];
  }
  const pa = standardNormalCdf(a);
  const pb = standardNormalCdf(b);
  if (!(pb > pa)) {
    throw new Error('pigmentBoundsUnreachable');
  }
  let u = Number.NaN;
  for (let attempt = 0; attempt < maxDrawAttempts && !(u > 0 && u < 1); attempt++) {
    u = pa + rng() * (pb - pa);
  }
  if (!(u > 0 && u < 1)) {
    throw new Error('pigmentDrawExhausted');
  }
  const z = Math.min(b, Math.max(a, inverseStandardNormal(u)));
  return mean + sd * (flip ? -z : z);
}

const gibbsSweeps = 25;

/**
 * A foundation horse whose realized scores fall inside the given bounds
 * (legacy seeding, spec §17): the bounded axes' phenotypes are drawn from
 * the founder distribution restricted to their bands (exactly for one axis;
 * by Gibbs sweeps for several, whose phenotypic correlations are at most
 * about 0.12), then breeding values and residuals are drawn conditional on
 * those phenotypes (an unconditional founder draw corrected by the
 * covariance). So each bounded phenotype splits into a breeding value and a
 * residual by its heritability, and the axis correlations hold. Throws when
 * a band cannot be reached.
 *
 * @param {Object<string, number>} means
 * @param {Object<string, [number, number]>} scoreBounds - axis to [low, high] realized score
 * @param {() => number} rng
 * @returns {{ breedingValues: Object<string, number>, residuals: Object<string, number> }}
 */
export function drawBoundedFoundationPigment(means, scoreBounds, rng) {
  const bounded = pigmentTraits
    .map((trait, index) => ({ trait, index }))
    .filter(({ trait }) => Object.hasOwn(scoreBounds, trait));
  if (bounded.length === 0) {
    return drawFoundationPigment(means, rng);
  }
  const additive = pigmentAdditiveCovariance();
  // Phenotypic covariance of the bounded axes: additive plus the residual (1 - h²) diagonal.
  const phenotypic = bounded.map(({ index: i }) =>
    bounded.map(({ index: j }) => additive[i][j] + (i === j ? 1 - additive[i][i] : 0)),
  );
  const lower = choleskyLower(phenotypic);
  const precision = bounded.map((_, j) =>
    choleskySolve(
      lower,
      bounded.map((__, k) => (k === j ? 1 : 0)),
    ),
  );
  const intervals = bounded.map(({ trait }) =>
    pigmentLatentInterval(trait, scoreBounds[trait][0], scoreBounds[trait][1]),
  );
  const mu = bounded.map(({ trait }) => means[trait]);
  const targets = bounded.map((_, j) =>
    truncatedNormalDraw(mu[j], Math.sqrt(phenotypic[j][j]), ...intervals[j], rng),
  );
  for (let sweep = 0; bounded.length > 1 && sweep < gibbsSweeps; sweep++) {
    for (let j = 0; j < bounded.length; j++) {
      let shift = 0;
      for (let k = 0; k < bounded.length; k++) {
        if (k !== j) {
          shift += precision[j][k] * (targets[k] - mu[k]);
        }
      }
      const conditionalMean = mu[j] - shift / precision[j][j];
      const conditionalSd = Math.sqrt(1 / precision[j][j]);
      targets[j] = truncatedNormalDraw(conditionalMean, conditionalSd, ...intervals[j], rng);
    }
  }
  // Condition an unconditional founder draw on the target phenotypes.
  const free = drawFoundationPigment(means, rng);
  const gap = bounded.map(
    ({ trait }, j) => targets[j] - (free.breedingValues[trait] + free.residuals[trait]),
  );
  const weights = choleskySolve(lower, gap);
  const breedingValues = Object.fromEntries(
    pigmentTraits.map((trait, i) => [
      trait,
      round4(
        free.breedingValues[trait] +
          bounded.reduce((sum, { index: j }, k) => sum + additive[i][j] * weights[k], 0),
      ),
    ]),
  );
  const residuals = { ...free.residuals };
  bounded.forEach(({ trait, index }, k) => {
    residuals[trait] = round4(residuals[trait] + (1 - additive[index][index]) * weights[k]);
  });
  return { breedingValues, residuals };
}

/** The Mendelian-sampling scale: sqrt(½(1 - mean parental inbreeding)). */
export function mendelianSamplingScale(sireInbreeding = 0, damInbreeding = 0) {
  const clean = value => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);
  return Math.sqrt(0.5 * (1 - (clean(sireInbreeding) + clean(damInbreeding)) / 2));
}

/**
 * A foal: the parents' average breeding value plus correlated Mendelian
 * sampling, then its own stable residual. Only breeding values are read from
 * the parents.
 *
 * @param {Object<string, number>} sireValues
 * @param {Object<string, number>} damValues
 * @param {() => number} rng
 * @param {{ sireInbreeding?: number, damInbreeding?: number }} [relatedness]
 */
export function drawInheritedPigment(sireValues, damValues, rng, relatedness = {}) {
  const sampling = correlatedDraw(
    mendelianSamplingScale(relatedness.sireInbreeding, relatedness.damInbreeding),
    rng,
  );
  const breedingValues = Object.fromEntries(
    pigmentTraits.map((trait, i) => [
      trait,
      round4((sireValues[trait] + damValues[trait]) / 2 + sampling[i]),
    ]),
  );
  return { breedingValues, residuals: residualDraw(rng) };
}

/** Whether a stored latent value is usable. */
export const isLatentPigmentValue = value =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= latentBound;

/**
 * The realized 0-1000 score per axis: breeding value + residual + any
 * genotype-conditioned shift.
 *
 * @param {{ breedingValues: object, residuals: object }} pigment
 * @param {Object<string, number>} [shifts]
 * @returns {Object<string, number>}
 */
export function realizedPigmentScores({ breedingValues, residuals }, shifts = {}) {
  return Object.fromEntries(
    pigmentTraits.map(trait => {
      const shift = Number.isFinite(shifts?.[trait]) ? shifts[trait] : 0;
      return [trait, pigmentScore(breedingValues[trait] + residuals[trait] + shift, trait)];
    }),
  );
}

/**
 * Observed pigment phenomena from realized scores. Rabicano is masked by
 * dominant white and gray; an optional Gulastra plume shows only when
 * enabled, on red or bay coats, through high mane-tail contrast.
 */
export function pigmentObservations(scores, context = {}) {
  if (scores === null || typeof scores !== 'object') {
    return null;
  }
  const masked = context.isWhite === true || context.isGrey === true;
  const plumeFamily = context.baseFamily === 'red' || context.baseFamily === 'bay';
  const plumeEnabled = context.gulastraPlumeEnabled === true;
  return {
    sunFaded: scores.sunFadeLiability >= pigmentExpressionScore,
    rabicano: !masked && scores.rabicanoLiability >= pigmentExpressionScore,
    gulastraPlume: plumeEnabled
      ? !masked && plumeFamily && scores.maneTailContrast >= gulastraPlumeScore
      : null,
  };
}

function predicateMatches(predicate, facts) {
  if (
    predicate === null ||
    typeof predicate !== 'object' ||
    facts === null ||
    typeof facts !== 'object'
  ) {
    return false;
  }
  const entries = Object.entries(predicate);
  return entries.length > 0 && entries.every(([key, value]) => facts[key] === value);
}

/**
 * The summed genotype-conditioned shift for one trait. An entry counts only
 * when enabled (by default or by id), calibrated (finite shift and
 * uncertainty), scoped to the horse's population and matched by its
 * genotype; otherwise it contributes zero.
 *
 * @returns {{ meanShift: number, uncertaintySd: number, appliedPriorIds: string[] }}
 */
export function genotypeConditionedPigmentShift({
  trait,
  genotypeFacts,
  population,
  priors = pigmentGenotypeConditionedPriors,
  enabledPriorIds = [],
} = {}) {
  let meanShift = 0;
  let variance = 0;
  const appliedPriorIds = [];
  for (const prior of Array.isArray(priors) ? priors : []) {
    const enabled = prior?.enabledByDefault === true || enabledPriorIds.includes(prior?.id);
    const calibrated =
      Number.isFinite(prior?.meanShift) &&
      Number.isFinite(prior?.uncertaintySd) &&
      prior.uncertaintySd >= 0;
    if (
      prior?.trait !== trait ||
      !enabled ||
      !calibrated ||
      !Array.isArray(prior.populationScope) ||
      !prior.populationScope.includes(population) ||
      !predicateMatches(prior.genotypePredicate, genotypeFacts)
    ) {
      continue;
    }
    meanShift += prior.meanShift;
    variance += prior.uncertaintySd ** 2;
    appliedPriorIds.push(prior.id);
  }
  return { meanShift, uncertaintySd: Math.sqrt(variance), appliedPriorIds };
}

// --- pedigree relatedness ------------------------------------------------

function coancestry(graph, a, b, memo, depth) {
  if (!a || !b || depth > maxPedigreeDepth) {
    return 0;
  }
  if (a === b) {
    const node = graph.get(a);
    const own =
      node?.sireId && node?.damId ? coancestry(graph, node.sireId, node.damId, memo, depth + 1) : 0;
    return 0.5 * (1 + own);
  }
  // A foal is always created after its parents, so the larger id is never an
  // ancestor of the smaller one: recurse through the larger id's parents.
  const older = Math.min(a, b);
  const younger = Math.max(a, b);
  const key = `${older}:${younger}`;
  if (memo.has(key)) {
    return memo.get(key);
  }
  const node = graph.get(younger);
  const value = node
    ? 0.5 *
      (coancestry(graph, older, node.sireId, memo, depth + 1) +
        coancestry(graph, older, node.damId, memo, depth + 1))
    : 0;
  memo.set(key, value);
  return value;
}

/**
 * Wright's inbreeding coefficient of a horse from a fetched pedigree graph
 * (`Map<id, { sireId, damId }>`). Ancestors outside the graph count as
 * unrelated founders, so a shallow graph can only under-estimate it.
 *
 * @param {Map<number, { sireId: number|null, damId: number|null }>} graph
 * @param {number} horseId
 * @returns {number}
 */
export function pedigreeInbreeding(graph, horseId) {
  if (!(graph instanceof Map)) {
    return 0;
  }
  const node = graph.get(horseId);
  if (!node?.sireId || !node?.damId) {
    return 0;
  }
  return coancestry(graph, node.sireId, node.damId, new Map(), 0);
}
