/**
 * Equoria-8xxnf.44. Hidden calibration for the combined body–neck region.
 * Pure Spanish Horse (Andalusian in backend/data/breeds/Andalusian.txt).
 * https://doi.org/10.3390/ani13182943 Tables 2 and 4, 43,398 PRE registrations.
 * Counts are horses, not individual whorls. No inference about prominence,
 * exact sites, raised ridges, or how many are on the neck alone. Never add
 * these flags to the existing head/neck count. No API or birth writes yet.
 */
import { createHash } from 'node:crypto';
import { mendelianSamplingScale } from './appearancePigmentModel.mjs';
import { inverseStandardNormal } from './appearanceTendencyModel.mjs';

const sample = 43398;
const version = 1;

// Table 2 symmetry counts horses positive on both sides. Condition the
// second side on the first to preserve overlap. The center split within
// lateral-positive horses is pooled because no three-way table is given.
function thresholds({ right, center, left, both, absent }) {
  const lateral = right + left - both;
  const centerOnly = sample - lateral - absent;
  return {
    right: inverseStandardNormal(1 - right / sample),
    leftWithRight: inverseStandardNormal(1 - both / right),
    leftAlone: inverseStandardNormal(1 - (left - both) / (sample - right)),
    centerWithSide: inverseStandardNormal(1 - (center - centerOnly) / lateral),
    centerAlone: inverseStandardNormal(1 - centerOnly / (sample - lateral)),
  };
}

const cutoffs = {
  circular: thresholds({ right: 38712, center: 37335, left: 38757, both: 38252, absent: 2019 }),
  linear: thresholds({ right: 18910, center: 24325, left: 18906, both: 18571, absent: 16671 }),
};

// Table 4 marginal estimates are starting variance weights only. Applying
// them to conditional scores is a modeling approximation: a 60,000-family
// check realizes twice the parent-to-foal correlations on the underlying
// (tetrachoric) scale as .88/.81/.78 for circular right / center / left and
// .64/.53/.60 for linear right / center / left, rather than reproducing Table 4
// exactly. Tables 6 and 7 also report genetic correlations that this
// independent-axis v1 does not model. Preserve the Table 2 frequency fit first;
// do not enable a writer until those differences are accepted or a joint model
// is calibrated.
const weights = {
  circularRight: 0.89,
  circularLeft: 0.832,
  circularCenter: 0.88,
  linearRight: 0.636,
  linearLeft: 0.442,
  linearCenter: 0.636,
};
const keys = Object.keys(weights);

// This stream belongs to the regional-whorl block version. It must not move
// when the separate hair model changes version.
export function seededRegionalWhorlRandom(horseId, purpose) {
  const digest = createHash('sha256')
    .update(`appearanceRegionalWhorls:${version}:${purpose}:${horseId}`)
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

const validMap = map =>
  map &&
  Object.keys(map).length === keys.length &&
  keys.every(
    key => Object.hasOwn(map, key) && Number.isFinite(map[key]) && Math.abs(map[key]) < 100,
  );
export const validRegionalWhorls = block =>
  block?.version === version &&
  Object.keys(block).length === 4 &&
  block.cohort === 'PRE' &&
  validMap(block.breedingValues) &&
  validMap(block.residuals);

function draw(id, parents) {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new RangeError('Expected a positive horse id');
  }
  const breedingValues = {};
  const residuals = {};
  for (const key of keys) {
    const rng = seededRegionalWhorlRandom(id, key);
    const h2 = weights[key];
    const mean = parents ? (parents.sire[key] + parents.dam[key]) / 2 : 0;
    breedingValues[key] =
      mean + (parents?.scale ?? 1) * Math.sqrt(h2) * inverseStandardNormal(rng());
    residuals[key] = Math.sqrt(1 - h2) * inverseStandardNormal(rng());
  }
  return { version, cohort: 'PRE', breedingValues, residuals };
}

export function founderRegionalWhorls(breed, id) {
  return breed === 'Andalusian' ? draw(id) : null;
}

export function inheritRegionalWhorls(id, sire, dam, relatedness = {}) {
  if (!validRegionalWhorls(sire) || !validRegionalWhorls(dam)) {
    return null;
  }
  return draw(id, {
    sire: sire.breedingValues,
    dam: dam.breedingValues,
    scale: mendelianSamplingScale(relatedness.sireInbreeding, relatedness.damInbreeding),
  });
}

export function observeRegionalWhorls(block) {
  if (!validRegionalWhorls(block)) {
    return null;
  }
  const score = key => block.breedingValues[key] + block.residuals[key];
  function presence(kind) {
    const t = cutoffs[kind];
    const right = score(`${kind}Right`) > t.right;
    const left = score(`${kind}Left`) > (right ? t.leftWithRight : t.leftAlone);
    const center = score(`${kind}Center`) > (right || left ? t.centerWithSide : t.centerAlone);
    return { right, center, left };
  }
  return { circular: presence('circular'), linear: presence('linear') };
}
