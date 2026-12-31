/**
 * appearanceMarkingModel.mjs
 *
 * Genetics Equoria-8xxnf.13 (master spec §§5.1, 6.1, 7.1-7.2): the arithmetic
 * of ordinary face and leg white. Dark until the cutover (q404, q440,
 * Q-GEN-CUTOVER): nothing on a live path reads it, and no response carries it.
 *
 *   - Five regional liabilities (face and each leg) on a standard-normal
 *     latent scale: liability = breedingValue + residual + patternShift. The
 *     region shows white when its liability is above 0 (threshold model), so
 *     a founder mean of inverse-normal(p) gives a share p of marked founders.
 *   - Breeding values are correlated across regions (spec §7.1) and are the
 *     only thing transmitted: a foal's breeding value is its parents' average
 *     plus Mendelian sampling, ½(1 - mean parental inbreeding) x the additive
 *     covariance. A parent's masks, residuals, pattern effects and words are
 *     never read, so a parent's exact star, blaze, sock or stocking is never
 *     copied as DNA.
 *   - Residuals are developmental and stay with the horse: the face has its
 *     own, and the legs share a whole-foal part plus an independent part per
 *     leg (spec §7.2 step 3).
 *   - Known white-pattern genes shift the regional liabilities of the horse
 *     that carries them (phenotype only, never a breeding value), each by an
 *     effect drawn once from its permanent developmental seed: variable
 *     expressivity, not fixed point bonuses (spec §7.1). Splash is multiplied
 *     by the strength of the horse's own variants (splashMarkingStrength.mjs).
 *   - Breed priors come from the breed's own marking data (markingBias: the
 *     share of unmarked faces, the chance a leg is marked), so a breed's
 *     founders look like its horses do today.
 *
 * Heritability, correlations, residual split and pattern effects are
 * implementation choices from the spec's qualitative columns ("high
 * resemblance", "tobiano stronger on legs than face", "frame and splash
 * commonly increase facial white"); none is a published constant. They are
 * configuration here and open owner questions (Equoria-8xxnf.13 report).
 * Appearance only (q410).
 *
 * Pure: no database access.
 */

import { inverseStandardNormal } from './appearanceTendencyModel.mjs';
import {
  choleskyLower,
  mendelianSamplingScale,
  standardNormalCdf,
} from './appearancePigmentModel.mjs';
import { faceMarkingDefaults, legMarkingDefaults } from './markingGenerationService.mjs';
import { dominantWhiteName, mildWhiteCopies, whiteEnhancerCopies } from './coatColorNaming.mjs';
import {
  legRegions,
  ordinaryWhiteRegions,
  seededDevelopmentRandom,
} from './appearanceMarkingGeometry.mjs';
import { round4 } from './appearanceRounding.mjs';

export const ordinaryWhiteModelVersion = 1;

const latentBound = 12;
const maxDrawAttempts = 10000;
const gibbsSweeps = 25;
const prevalenceFloor = 0.001;

/**
 * The regional traits (spec §5.1 ORDINARY_FACE_WHITE, ORDINARY_LEG_WHITE_*):
 * heritability estimated with genomic association; "high resemblance".
 */
export const ordinaryWhiteTraitDefinitions = Object.freeze(
  ordinaryWhiteRegions.map(region =>
    Object.freeze({
      region,
      inheritanceEvidence: 'heritabilityEstimated',
      strength: 'high',
      heritability: 0.6,
    }),
  ),
);

/** Additive genetic correlations between regions (unlisted pairs: 0). */
export const ordinaryWhiteGeneticCorrelations = Object.freeze({
  'frontLeft:frontRight': 0.85,
  'hindLeft:hindRight': 0.85,
  'frontLeft:hindLeft': 0.6,
  'frontRight:hindRight': 0.6,
  'frontLeft:hindRight': 0.55,
  'frontRight:hindLeft': 0.55,
  'face:frontLeft': 0.4,
  'face:frontRight': 0.4,
  'face:hindLeft': 0.4,
  'face:hindRight': 0.4,
});

/** The share of a leg's residual that is the whole-foal part all four legs share. */
export const legSharedResidualShare = 0.5;

/**
 * White-pattern genes and the liability shifts they give the carrier (latent
 * units; one effect drawn per region from the developmental seed). W20 counts
 * per copy (owner ruling Equoria-a5x2w: W20 adds face and leg white).
 */
export const ordinaryWhitePatternCovariates = Object.freeze([
  Object.freeze({
    id: 'whiteEnhancerW20',
    fact: 'w20Copies',
    face: Object.freeze({ meanShift: 0.5, sd: 0.2 }),
    legs: Object.freeze({ meanShift: 0.5, sd: 0.2 }),
    enabledByDefault: true,
  }),
  Object.freeze({
    id: 'tobiano',
    fact: 'tobiano',
    face: Object.freeze({ meanShift: 0.2, sd: 0.2 }),
    legs: Object.freeze({ meanShift: 1, sd: 0.4 }),
    enabledByDefault: true,
  }),
  Object.freeze({
    id: 'frameOvero',
    fact: 'frameOvero',
    face: Object.freeze({ meanShift: 0.8, sd: 0.4 }),
    legs: Object.freeze({ meanShift: 0.1, sd: 0.2 }),
    enabledByDefault: true,
  }),
  Object.freeze({
    id: 'splashWhite',
    fact: 'splash',
    face: Object.freeze({ meanShift: 1, sd: 0.4 }),
    legs: Object.freeze({ meanShift: 0.6, sd: 0.3 }),
    enabledByDefault: true,
  }),
  Object.freeze({
    id: 'sabino1',
    fact: 'sabino1',
    face: Object.freeze({ meanShift: 0.9, sd: 0.4 }),
    legs: Object.freeze({ meanShift: 1, sd: 0.4 }),
    enabledByDefault: true,
  }),
  Object.freeze({
    id: 'dominantWhite',
    fact: 'dominantWhite',
    face: Object.freeze({ meanShift: 1.5, sd: 0.5 }),
    legs: Object.freeze({ meanShift: 1.5, sd: 0.5 }),
    enabledByDefault: true,
  }),
  // W34 and W35 (Equoria-lvdh1): as W20, one step of white for each copy (Q-DESK-1273 A). Last, and
  // drawn only for a horse with one, so that every other horse and gene keeps its draws.
  Object.freeze({
    id: 'mildWhite',
    fact: 'mildWhiteCopies',
    face: Object.freeze({ meanShift: 0.5, sd: 0.2 }),
    legs: Object.freeze({ meanShift: 0.5, sd: 0.2 }),
    enabledByDefault: true,
    drawnOnlyWhenCarried: true,
  }),
]);

// --- covariance ----------------------------------------------------------

/** The genetic correlation between two regions (1 on the diagonal). */
export function ordinaryWhiteGeneticCorrelation(a, b) {
  if (a === b) {
    return 1;
  }
  return (
    ordinaryWhiteGeneticCorrelations[`${a}:${b}`] ??
    ordinaryWhiteGeneticCorrelations[`${b}:${a}`] ??
    0
  );
}

const heritability = ordinaryWhiteTraitDefinitions.map(entry => entry.heritability);

/** The additive (breeding-value) covariance in region order; founder variance h². */
export function ordinaryWhiteAdditiveCovariance() {
  return ordinaryWhiteRegions.map((a, i) =>
    ordinaryWhiteRegions.map(
      (b, j) =>
        Math.sqrt(heritability[i] * heritability[j]) * ordinaryWhiteGeneticCorrelation(a, b),
    ),
  );
}

/** The residual covariance: 1 - h² per region, legs sharing the whole-foal part. */
export function ordinaryWhiteResidualCovariance() {
  const isLeg = region => legRegions.includes(region);
  return ordinaryWhiteRegions.map((a, i) =>
    ordinaryWhiteRegions.map((b, j) => {
      if (i === j) {
        return 1 - heritability[i];
      }
      return isLeg(a) && isLeg(b)
        ? legSharedResidualShare * Math.sqrt((1 - heritability[i]) * (1 - heritability[j]))
        : 0;
    }),
  );
}

const additiveCholesky = choleskyLower(ordinaryWhiteAdditiveCovariance());
const residualCholesky = choleskyLower(ordinaryWhiteResidualCovariance());

// --- draws ---------------------------------------------------------------

function standardNormalDraw(rng) {
  for (let attempt = 0; attempt < maxDrawAttempts; attempt++) {
    const u = rng();
    if (u > 0 && u < 1) {
      return inverseStandardNormal(u);
    }
  }
  throw new Error('ordinaryWhiteDrawExhausted');
}

function correlatedDraw(lower, scale, rng) {
  const z = ordinaryWhiteRegions.map(() => standardNormalDraw(rng));
  return lower.map(row => scale * row.reduce((sum, weight, k) => sum + weight * z[k], 0));
}

const byRegion = values =>
  Object.fromEntries(ordinaryWhiteRegions.map((region, i) => [region, round4(values[i])]));

/**
 * The values of a free draw as they are saved. One past the limit of a saved value is held
 * at it, so a parent at the limit never has a foal whose record cannot be read
 * (Equoria-nh9na). Held rather than drawn again: the random numbers used stay the same and
 * every value inside the limit stays exactly as drawn. The masks are made from the held
 * values. A fit to words is not held, which could change its words: it is tried again.
 */
const freeByRegion = values =>
  byRegion(values.map(value => Math.min(latentBound, Math.max(-latentBound, value))));

/**
 * The founder mean of each region on the liability scale, and its source:
 * a breed's share of marked faces and its per-leg marking chance where its
 * marking data has them, else the live engine's defaults.
 *
 * @param {{ markingBias?: unknown }} [input]
 * @returns {{ means: Object<string, number>, sources: Object<string, string> }}
 */
export function ordinaryWhitePriorMeans({ markingBias } = {}) {
  const bias = markingBias !== null && typeof markingBias === 'object' ? markingBias : {};
  const prevalence = p => Math.min(1 - prevalenceFloor, Math.max(prevalenceFloor, p));
  const face = readFaceMarkedShare(bias.face);
  const legs = readProbability(bias.legsGeneralProbability);
  const faceShare = face ?? readFaceMarkedShare(faceMarkingDefaults);
  const legShare = legs ?? legMarkingDefaults.legsGeneralProbability;
  const means = { face: inverseStandardNormal(prevalence(faceShare)) };
  const sources = { face: face === null ? 'populationDefault' : 'breedPrior' };
  for (const leg of legRegions) {
    means[leg] = inverseStandardNormal(prevalence(legShare));
    sources[leg] = legs === null ? 'populationDefault' : 'breedPrior';
  }
  return { means, sources };
}

function readProbability(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
    ? value
    : null;
}

/** The marked share of a face weight map (the live roll normalises its weights). */
function readFaceMarkedShare(weights) {
  if (weights === null || typeof weights !== 'object' || Array.isArray(weights)) {
    return null;
  }
  const entries = Object.entries(weights).filter(
    ([, weight]) => typeof weight === 'number' && Number.isFinite(weight) && weight > 0,
  );
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  if (!(total > 0)) {
    return null;
  }
  return 1 - (weights.none > 0 ? weights.none : 0) / total;
}

/**
 * A foundation horse's breeding values (around the founder means) and its
 * residuals.
 */
export function drawFoundationOrdinaryWhite(means, rng) {
  const deviation = correlatedDraw(additiveCholesky, 1, rng);
  const breedingValues = ordinaryWhiteRegions.map((region, i) => means[region] + deviation[i]);
  return {
    breedingValues: freeByRegion(breedingValues),
    residuals: freeByRegion(correlatedDraw(residualCholesky, 1, rng)),
  };
}

/**
 * A foal's breeding values (parents' average plus Mendelian sampling) and
 * its own residuals. Only the parents' breeding values are read.
 */
export function drawInheritedOrdinaryWhite(sireValues, damValues, rng, relatedness = {}) {
  const sampling = correlatedDraw(
    additiveCholesky,
    mendelianSamplingScale(relatedness.sireInbreeding, relatedness.damInbreeding),
    rng,
  );
  const breedingValues = ordinaryWhiteRegions.map(
    (region, i) => (sireValues[region] + damValues[region]) / 2 + sampling[i],
  );
  return {
    breedingValues: freeByRegion(breedingValues),
    residuals: freeByRegion(correlatedDraw(residualCholesky, 1, rng)),
  };
}

/** The average of two parents' breeding values (a foal's prior centre). */
export function parentAverageOrdinaryWhite(sireValues, damValues) {
  return Object.fromEntries(
    ordinaryWhiteRegions.map(region => [region, (sireValues[region] + damValues[region]) / 2]),
  );
}

// --- conditioning on the words a horse already shows ----------------------

function solveLower(lower, b) {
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

/**
 * A draw from N(mean, sd²) restricted to a union of intervals, by inverse
 * CDF. An interval above the mean is worked in the mirrored lower half, where
 * the CDF keeps its precision far into the tail.
 */
export function truncatedNormalOnIntervals(mean, sd, intervals, rng) {
  const pieces = intervals
    .map(([low, high]) => {
      let a = (low - mean) / sd;
      let b = (high - mean) / sd;
      const flip = a > 0;
      if (flip) {
        [a, b] = [-b, -a];
      }
      const pa = standardNormalCdf(a);
      const pb = standardNormalCdf(b);
      return { low, high, a, b, pa, mass: pb - pa, flip };
    })
    .filter(piece => piece.mass > 0);
  const total = pieces.reduce((sum, piece) => sum + piece.mass, 0);
  if (!(total > 0)) {
    throw new Error('ordinaryWhiteIntervalUnreachable');
  }
  let pick = rng() * total;
  const piece = pieces.find(candidate => (pick -= candidate.mass) < 0) ?? pieces.at(-1);
  for (let attempt = 0; attempt < maxDrawAttempts; attempt++) {
    const u = piece.pa + rng() * piece.mass;
    if (u > 0 && u < 1) {
      const z = Math.min(piece.b, Math.max(piece.a, inverseStandardNormal(u)));
      const value = mean + sd * (piece.flip ? -z : z);
      return Math.min(piece.high, Math.max(piece.low, value));
    }
  }
  throw new Error('ordinaryWhiteDrawExhausted');
}

/**
 * Breeding values and residuals whose sum, region by region, falls inside
 * the given intervals: the prior (breeding values N(centre, scale² x
 * additive), residuals N(0, residual)) conditioned on those sums. The sums
 * are drawn by Gibbs sweeps over their truncated joint normal, then an
 * unconditional draw is corrected by the covariance, so each sum splits into
 * a breeding value and a residual by its heritability and every correlation
 * holds. Throws when an interval cannot be reached.
 *
 * @param {{ centre: Object<string, number>, scale?: number,
 *   intervals: Object<string, Array<[number, number]>>, rng: () => number }} input
 */
export function drawConditionedOrdinaryWhite({ centre, scale = 1, intervals, rng }) {
  const additive = ordinaryWhiteAdditiveCovariance().map(row => row.map(v => v * scale * scale));
  const residual = ordinaryWhiteResidualCovariance();
  const total = additive.map((row, i) => row.map((v, j) => v + residual[i][j]));
  const lower = choleskyLower(total);
  const precision = ordinaryWhiteRegions.map((_, j) =>
    solveLower(
      lower,
      ordinaryWhiteRegions.map((__, k) => (k === j ? 1 : 0)),
    ),
  );
  const mu = ordinaryWhiteRegions.map(region => centre[region]);
  const sums = ordinaryWhiteRegions.map((region, j) =>
    truncatedNormalOnIntervals(mu[j], Math.sqrt(total[j][j]), intervals[region], rng),
  );
  for (let sweep = 0; sweep < gibbsSweeps; sweep++) {
    for (let j = 0; j < sums.length; j++) {
      let shift = 0;
      for (let k = 0; k < sums.length; k++) {
        if (k !== j) {
          shift += precision[j][k] * (sums[k] - mu[k]);
        }
      }
      sums[j] = truncatedNormalOnIntervals(
        mu[j] - shift / precision[j][j],
        Math.sqrt(1 / precision[j][j]),
        intervals[ordinaryWhiteRegions[j]],
        rng,
      );
    }
  }
  const freeBreeding = correlatedDraw(additiveCholesky, scale, rng).map((v, i) => mu[i] + v);
  const freeResidual = correlatedDraw(residualCholesky, 1, rng);
  const weights = solveLower(
    lower,
    sums.map((sum, i) => sum - (freeBreeding[i] + freeResidual[i])),
  );
  const correct = (free, covariance) =>
    free.map((v, i) => v + covariance[i].reduce((acc, c, k) => acc + c * weights[k], 0));
  return {
    breedingValues: byRegion(correct(freeBreeding, additive)),
    residuals: byRegion(correct(freeResidual, residual)),
  };
}

// --- white-pattern genes -------------------------------------------------

function carries(pair, allele) {
  return typeof pair === 'string' && pair.split('/').includes(allele);
}

/**
 * The white-pattern facts of a colour genotype the covariates read.
 *
 * @param {unknown} colorGenotype
 */
export function ordinaryWhitePatternFacts(colorGenotype) {
  const genotype =
    colorGenotype !== null && typeof colorGenotype === 'object' && !Array.isArray(colorGenotype)
      ? colorGenotype
      : {};
  const wPair = typeof genotype.W_DominantWhite === 'string' ? genotype.W_DominantWhite : undefined;
  const splash = genotype.SW_SplashWhite;
  return {
    w20Copies: whiteEnhancerCopies(wPair),
    mildWhiteCopies: mildWhiteCopies(wPair),
    dominantWhite: dominantWhiteName(wPair) !== null,
    tobiano: carries(genotype.TO_Tobiano, 'TO'),
    frameOvero: carries(genotype.O_FrameOvero, 'O'),
    sabino1: carries(genotype.SB1_Sabino1, 'SB1'),
    splash: typeof splash === 'string' && splash.split('/').some(allele => allele !== 'n'),
  };
}

/**
 * The white each of the horse's white-pattern genes gives each region: every
 * effect is drawn from the developmental seed whether or not the gene is
 * carried, so the draws never shift with the genotype. Only the last one, the mild
 * white, is drawn for its carriers alone (nothing is drawn after it). Draw once for a seed and
 * add up as often as needed (sumPatternEffects).
 *
 * `splashStrength` multiplies the drawn splash effect (Equoria-nh9na).
 *
 * @param {{ seed: string, facts: object, splashStrength?: { face: number, legs: number },
 *   covariates?: object[] }} input
 * @returns {Array<{ id: string, byRegion: number[] }>} the genes that count, in region order
 */
export function drawPatternEffects({
  seed,
  facts,
  splashStrength = { face: 1, legs: 1 },
  covariates = ordinaryWhitePatternCovariates,
}) {
  const rng = seededDevelopmentRandom(seed, 'patternExpressivity');
  const doseOf = covariate => {
    const fact = facts?.[covariate.fact];
    return typeof fact === 'number' ? fact : fact === true ? 1 : 0;
  };
  const drawnHere = covariates.filter(one => !one.drawnOnlyWhenCarried || doseOf(one) > 0);
  const drawn = drawnHere.map(covariate => {
    const dose = doseOf(covariate);
    const effects = ordinaryWhiteRegions.map(region => {
      const part = region === 'face' ? 'face' : 'legs';
      const { meanShift, sd } = covariate[part];
      const strength = covariate.id === 'splashWhite' ? splashStrength[part] : 1;
      return dose * strength * Math.max(0, meanShift + sd * standardNormalDraw(rng));
    });
    return { id: covariate.id, counts: covariate.enabledByDefault === true && dose > 0, effects };
  });
  return drawn.filter(({ counts }) => counts).map(({ id, effects }) => ({ id, byRegion: effects }));
}

/**
 * The liability shift of each region: the drawn effects added up, without the
 * genes named in `leftOut`. The sum is cut at the limit of a saved value; such a
 * region is white either way.
 *
 * @param {Array<{ id: string, byRegion: number[] }>} effects - from drawPatternEffects
 * @param {string[]} [leftOut] - covariate ids
 * @returns {Object<string, number>}
 */
export function sumPatternEffects(effects, leftOut = []) {
  const counted = effects.filter(({ id }) => !leftOut.includes(id));
  return byRegion(
    ordinaryWhiteRegions.map((_, i) =>
      Math.min(
        latentBound,
        counted.reduce((sum, effect) => sum + effect.byRegion[i], 0),
      ),
    ),
  );
}

/** The shifts of every white-pattern gene the horse carries (input: see drawPatternEffects). */
export const ordinaryWhitePatternShifts = input => sumPatternEffects(drawPatternEffects(input));

/**
 * What a horse fitted to its marks saves when some of its white genes were left
 * out of the fit, because the marks were rolled without them (Equoria-nh9na):
 * their white comes off its own part (never inherited), so its breeding values
 * stay those of a twin without the genes. No more comes off than keeps the own
 * part inside the limit, and what stays on is not saved as gene white either,
 * so the parts still add up to the fit's sum. Draw the masks from the fit
 * itself: added up again, the saved parts can differ in the last digit.
 *
 * @param {{ breedingValues: object, residuals: object, patternShifts: object }} fitted
 * @param {Object<string, number>} wholePatternShifts - the shifts of every gene it carries
 * @returns {{ breedingValues: object, residuals: object, patternShifts: object }}
 */
export function saveWhiteLeftOutOfFit(
  { breedingValues, residuals, patternShifts },
  wholePatternShifts,
) {
  const moved = ordinaryWhiteRegions.map(region =>
    Math.max(
      0,
      Math.min(wholePatternShifts[region] - patternShifts[region], residuals[region] + latentBound),
    ),
  );
  return {
    breedingValues,
    residuals: byRegion(ordinaryWhiteRegions.map((region, i) => residuals[region] - moved[i])),
    patternShifts: byRegion(
      ordinaryWhiteRegions.map((region, i) => patternShifts[region] + moved[i]),
    ),
  };
}

/** Whether a stored latent value is usable. */
export const isLatentOrdinaryWhiteValue = value =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= latentBound;

/** The realized liability of each region. */
export function realizedOrdinaryWhiteLiabilities({ breedingValues, residuals, patternShifts }) {
  return Object.fromEntries(
    ordinaryWhiteRegions.map(region => [
      region,
      breedingValues[region] + residuals[region] + patternShifts[region],
    ]),
  );
}
