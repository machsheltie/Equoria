/**
 * appearancePigmentConditionedDraw.mjs
 *
 * Genetics Equoria-8xxnf.9: a foundation pigment draw conditioned on
 * realized-score bands, for legacy seeding (spec §17) and, since
 * Equoria-8xxnf.36, for a new horse without parents. The shade name a horse
 * shows states a band on one or two axes; its pigment block is drawn
 * from the founder distribution restricted to those bands, so it keeps its
 * name, and the rest of the block follows from the covariance. Under q439's
 * spread a stated extreme (a Liver Chestnut with rabicano, say) is rare
 * enough that redrawing whole founders until one fits would often fail, so
 * the bands are sampled directly.
 *
 * New horses store the result, but nothing reads it until the cutover (q404,
 * q440): only appearancePigmentRecord.mjs imports it. Pure: no database access.
 */

import { inverseStandardNormal } from './appearanceTendencyModel.mjs';
import {
  choleskyLower,
  drawFoundationPigment,
  latentBound,
  pigmentAdditiveCovariance,
  pigmentLatentInterval,
  pigmentTraits,
  standardNormalCdf,
} from './appearancePigmentModel.mjs';
import { round4, round4PairWithin } from './appearanceRounding.mjs';

const maxDrawAttempts = 10000;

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
 * Only the finished values are held at the stored limit (Equoria-6f3re), never
 * the free draw they start from. What an axis cannot store as breeding value
 * goes to its residual, or the other way round, so its score is not changed.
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
  // Condition an unconditional founder draw, not held yet, on the target phenotypes.
  const free = drawFoundationPigment(means, rng, Infinity);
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
  for (const trait of pigmentTraits) {
    [breedingValues[trait], residuals[trait]] = round4PairWithin(
      latentBound,
      breedingValues[trait],
      residuals[trait],
    );
  }
  return { breedingValues, residuals };
}
