/**
 * appearanceTendencyModel.mjs
 *
 * The arithmetic of the four hidden inherited appearance tendencies (genetics
 * slice 4; owner rulings q417, q418, q439):
 *
 *   - Four independent tendencies per horse: bayBlackDistribution, sooty,
 *     pangare and flaxen. Integers 0-1000, fixed at birth for life; no age,
 *     season or care effect.
 *   - A foal's value is the average of its parents' plus a normal draw with
 *     standard deviation 100. A draw that lands outside the allowed range is
 *     drawn again (never clamped, so values do not pile up at 0 or 1000).
 *   - Legacy anchors for bayBlackDistribution: A+ 200, A 500, At 800, each
 *     drawn inside its own band so the variation cannot move a horse into
 *     another legacy band.
 *   - A foal's bayBlackDistribution also stays in the bands its breed has, and is
 *     only sometimes a wild bay or seal brown one when neither parent's is
 *     (drawInheritedBlackDistribution).
 *   - The draws use their own random source (`cryptoRandom`, or an injected
 *     one), never Math.random and never a caller's game rng, so adding them
 *     cannot change any existing roll.
 *
 * Pure: no database access, no imports from the live colour engine.
 */

import { createHash, randomBytes } from 'node:crypto';
import { roundWhole } from './appearanceRounding.mjs';

export const appearanceTendencyModelVersion = 1;

/** The four tendencies, in their stored order. */
export const appearanceTendencyTraits = Object.freeze([
  'bayBlackDistribution',
  'sooty',
  'pangare',
  'flaxen',
]);

export const tendencyMin = 0;
export const tendencyMax = 1000;
export const birthVariationSd = 100;

/**
 * Sooty, pangare and flaxen show at this value or more. A `derived` breed mean
 * puts the breed's share of horses that show the trait at or above it.
 */
export const tendencyExpressionScore = 500;

/** A breed mean's status: derived by the conversion rule, a sourced override, or unknown. */
export const breedTendencyMeanStatuses = Object.freeze(['derived', 'override', 'unknown']);

/** Legacy Agouti alleles, most dominant first, and the bayBlackDistribution anchor of each. */
const legacyAgoutiOrder = ['A+', 'A', 'At', 'a'];
export const legacyAgoutiAnchors = Object.freeze({ 'A+': 200, A: 500, At: 800 });

/** Each anchor's band: the midpoints between anchors split the range (q439). */
export const legacyAgoutiBands = Object.freeze({
  'A+': Object.freeze([0, 349]),
  A: Object.freeze([350, 650]),
  At: Object.freeze([651, 1000]),
});

const maxDrawAttempts = 10000;
const twoTo48 = 2 ** 48;

// Peter Acklam's rational approximation of the inverse standard normal CDF
// (relative error below 1.15e-9 over (0, 1)).
const acklamA = [
  -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2,
  -3.066479806614716e1, 2.506628277459239,
];
const acklamB = [
  -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771011e1,
  -1.328068155288572e1,
];
const acklamC = [
  -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734,
  4.374664141464968, 2.938163982698783,
];
const acklamD = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
const acklamLow = 0.02425;

function acklamTail(q) {
  const [c0, c1, c2, c3, c4, c5] = acklamC;
  const [d0, d1, d2, d3] = acklamD;
  return (
    (((((c0 * q + c1) * q + c2) * q + c3) * q + c4) * q + c5) /
    ((((d0 * q + d1) * q + d2) * q + d3) * q + 1)
  );
}

/**
 * The z with P(Z <= z) = p for a standard normal Z.
 *
 * @param {number} p
 * @returns {number} -Infinity for p <= 0, Infinity for p >= 1, NaN for a non-number
 */
export function inverseStandardNormal(p) {
  if (typeof p !== 'number' || Number.isNaN(p)) {
    return Number.NaN;
  }
  if (p <= 0) {
    return -Infinity;
  }
  if (p >= 1) {
    return Infinity;
  }
  if (p < acklamLow) {
    return acklamTail(Math.sqrt(-2 * Math.log(p)));
  }
  if (p > 1 - acklamLow) {
    return -acklamTail(Math.sqrt(-2 * Math.log(1 - p)));
  }
  const [a0, a1, a2, a3, a4, a5] = acklamA;
  const [b0, b1, b2, b3, b4] = acklamB;
  const q = p - 0.5;
  const r = q * q;
  return (
    ((((((a0 * r + a1) * r + a2) * r + a3) * r + a4) * r + a5) * q) /
    (((((b0 * r + b1) * r + b2) * r + b3) * r + b4) * r + 1)
  );
}

/**
 * The breed mean for an old presentation probability (conversion rule,
 * genetics-slice4-means): 500 + 100 x inverse-normal(p), 0 for p = 0, 1000 for p = 1.
 *
 * @param {number} p - a probability in [0, 1]
 * @returns {number|null} an integer 0-1000, or null when p is not a probability
 */
export function prevalenceToMean(p) {
  if (!Number.isFinite(p) || p < 0 || p > 1) {
    return null;
  }
  if (p === 0) {
    return tendencyMin;
  }
  if (p === 1) {
    return tendencyMax;
  }
  const raw = tendencyExpressionScore + birthVariationSd * inverseStandardNormal(p);
  return Math.round(Math.min(tendencyMax, Math.max(tendencyMin, raw)));
}

/** A uniform draw in (0, 1) from the operating system's random source. */
export function cryptoRandom() {
  return (randomBytes(6).readUIntBE(0, 6) + 0.5) / twoTo48;
}

/**
 * A deterministic uniform source for one horse and one tendency: successive
 * SHA-256 blocks of `horseId` as passed, the trait and the model version. A dry
 * run and an apply therefore compute the same values without storing a seed.
 *
 * @param {number|string} horseId
 * @param {string} trait
 * @param {number} [modelVersion]
 * @returns {() => number} draws in (0, 1)
 */
export function seededTendencyRandom(
  horseId,
  trait,
  modelVersion = appearanceTendencyModelVersion,
) {
  let counter = 0;
  return () => {
    const digest = createHash('sha256')
      .update(`appearanceTendency:${modelVersion}:${horseId}:${trait}:${counter}`)
      .digest();
    counter++;
    return (digest.readUIntBE(0, 6) + 0.5) / twoTo48;
  };
}

/**
 * An integer drawn from a normal distribution around `center`, redrawn until it
 * falls inside [low, high] (both inclusive). Throws only when `rng` gives no
 * usable draw within the attempt limit (callers quarantine on a throw).
 *
 * @param {number} center
 * @param {() => number} rng - uniform in (0, 1)
 * @param {{ low?: number, high?: number, sd?: number }} [bounds]
 * @returns {number}
 */
export function drawTendencyAround(
  center,
  rng,
  { low = tendencyMin, high = tendencyMax, sd = birthVariationSd } = {},
) {
  if (!Number.isFinite(center) || !Number.isInteger(low) || !Number.isInteger(high) || low > high) {
    throw new Error('tendencyDrawInvalidInput');
  }
  if (typeof rng !== 'function') {
    throw new Error('tendencyDrawNoRandomSource');
  }
  for (let attempt = 0; attempt < maxDrawAttempts; attempt++) {
    const u = rng();
    if (!(u > 0 && u < 1)) {
      continue;
    }
    const value = roundWhole(center + sd * inverseStandardNormal(u));
    if (value >= low && value <= high) {
      return value;
    }
  }
  throw new Error('tendencyDrawExhausted');
}

/** The average of two parent values (the foal's centre, before its own variation). */
export function parentAverage(sireValue, damValue) {
  return (sireValue + damValue) / 2;
}

/**
 * How often a foal keeps a wild bay (A+) or seal brown (At) value when neither
 * parent has one: Wild Bay foals of two ordinary bays are rare (owner
 * Q-DESK-1098, 2026-12-23), seal brown ones as common as in the live game.
 */
const unparentedBandKeep = Object.freeze({ 'A+': 1 / 8, At: 2 / 5 });

const bandNames = Object.freeze(Object.keys(legacyAgoutiBands));

/** The band a bayBlackDistribution value lies in, or null for anything else. */
export function agoutiBandOf(value) {
  if (!Number.isFinite(value)) {
    return null;
  }
  return (
    bandNames.find(band => {
      const [low, high] = legacyAgoutiBands[band];
      return value >= low && value <= high;
    }) ?? null
  );
}

/** The bands a breed's allowed Agouti pairs can show; every band when they name none. */
function allowedAgoutiBands(allowedAgoutiPairs) {
  const shown = (Array.isArray(allowedAgoutiPairs) ? allowedAgoutiPairs : []).map(pair =>
    legacyAgoutiAnchorAllele({ A_Agouti: pair }),
  );
  const allowed = bandNames.filter(band => shown.includes(band));
  return allowed.length > 0 ? allowed : bandNames;
}

function nearestBand(value, bands) {
  const distance = band => {
    const [low, high] = legacyAgoutiBands[band];
    return Math.max(low - value, value - high);
  };
  return bands.reduce((best, band) => (distance(band) < distance(best) ? band : best));
}

/**
 * A value inside one band: around the parents' average, else around the band's
 * own anchor, else the anchor itself. A band draw that runs out of attempts
 * therefore never leaves a foal without a value.
 */
function drawInsideBand(center, band, rng) {
  const [low, high] = legacyAgoutiBands[band];
  for (const from of [center, legacyAgoutiAnchors[band]]) {
    try {
      return drawTendencyAround(from, rng, { low, high });
    } catch (error) {
      if (error?.message !== 'tendencyDrawExhausted') {
        throw error;
      }
    }
  }
  return legacyAgoutiAnchors[band];
}

/**
 * A foal's bayBlackDistribution: the parents' average plus the birth variation,
 * moved into the nearest band its breed has when it falls outside them. A wild
 * bay or seal brown value that neither parent has is kept only sometimes; the
 * rest are drawn again among the ordinary bays, when the breed has those.
 *
 * @param {{ sireValue: number, damValue: number, rng: () => number,
 *   allowedAgoutiPairs?: string[] }} input - the foal breed's allowedAlleles.A_Agouti
 * @returns {number}
 */
export function drawInheritedBlackDistribution({ sireValue, damValue, rng, allowedAgoutiPairs }) {
  const center = parentAverage(sireValue, damValue);
  const value = drawTendencyAround(center, rng);
  const band = agoutiBandOf(value);
  const bands = allowedAgoutiBands(allowedAgoutiPairs);
  if (!bands.includes(band)) {
    return drawInsideBand(center, nearestBand(value, bands), rng);
  }
  const fromParent = [sireValue, damValue].some(parent => agoutiBandOf(parent) === band);
  if (band === 'A' || fromParent || !bands.includes('A') || rng() < unparentedBandKeep[band]) {
    return value;
  }
  return drawInsideBand(center, 'A', rng);
}

/**
 * The most dominant legacy Agouti allele of a genotype, or null when the horse
 * is a/a or its A_Agouti pair cannot be read.
 *
 * @param {unknown} colorGenotype - Horse.colorGenotype
 * @returns {'A+'|'A'|'At'|null}
 */
export function legacyAgoutiAnchorAllele(colorGenotype) {
  if (colorGenotype === null || typeof colorGenotype !== 'object' || Array.isArray(colorGenotype)) {
    return null;
  }
  const pair = colorGenotype.A_Agouti;
  if (typeof pair !== 'string') {
    return null;
  }
  const alleles = pair.split('/');
  if (alleles.length !== 2 || !alleles.every(allele => legacyAgoutiOrder.includes(allele))) {
    return null;
  }
  const dominant = legacyAgoutiOrder.find(allele => alleles.includes(allele));
  return dominant === 'a' ? null : dominant;
}
