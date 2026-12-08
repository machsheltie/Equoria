/**
 * appearanceMarkingGeometry.mjs
 *
 * Genetics Equoria-8xxnf.13 (master spec §§7.2-7.4): the permanent
 * developmental identity of a horse's ordinary face and leg white, and the
 * vocabulary read back from it. Dark until the cutover (q404, q440,
 * Q-GEN-CUTOVER): nothing on a live path reads it.
 *
 *   - One developmental seed per horse, made once at conception and saved.
 *     Every developmental detail (growth-centre noise, boundary shape, side
 *     bias, ermine spots) is drawn from that seed alone, so the same seed and
 *     the same liabilities always give the same masks.
 *   - A region's realized liability (breeding value + residual + pattern
 *     effects, appearanceMarkingModel.mjs) becomes geometry: the face grows
 *     from three correlated centres (forehead, nasal bridge, muzzle); each leg
 *     gets a boundary height above the coronet with its own shape. A liability
 *     at or below 0 is no white (the threshold of the liability model).
 *   - The geometry is saved with a permanent mask id; rendering reads it and
 *     never draws it again. Words are derived from the saved geometry
 *     (classify*); a word is never stored as the authority.
 *   - Each derived word maps to the word the live game uses today
 *     (legacyTerm), so a horse's saved geometry can be checked against the
 *     marking it already shows (no visual change at the cutover).
 *
 * The geometry is abstract parameters for the renderer, not pixel art: the
 * art stays the owner's overlays. Appearance only (q410).
 *
 * Pure: no database access.
 */

import { createHash } from 'node:crypto';

export const developmentModelVersion = 1;

export const legRegions = Object.freeze(['frontLeft', 'frontRight', 'hindLeft', 'hindRight']);
export const ordinaryWhiteRegions = Object.freeze(['face', ...legRegions]);

/**
 * Geometry constants (implementation choices, documented): growth-centre
 * offsets on the liability scale (the forehead grows first, then the muzzle,
 * then the bridge), the developmental noise of each centre, and the leg
 * height scale (liability 2 above the threshold reaches the knee or hock).
 * With the live default weights they give, among marked faces, about 4 stars
 * to 3 strips to 2 blazes to 1 snip, and among marked legs about 4 coronets
 * to 3 pasterns to 2 socks to 1 stocking, like the legacy rolls.
 */
export const markingGeometryConfig = Object.freeze({
  muzzleOffset: 0.1,
  bridgeOffset: 0.7,
  centreNoiseSd: 0.55,
  centreSizeScale: 0.8,
  widthOffset: 0.7,
  widthNoiseSd: 0.3,
  widthScale: 0.9,
  connectionBase: 150,
  connectionSpan: 500,
  legHeightScale: 2,
});

/** Leg words by boundary height (permille of the way to the knee or hock). */
const legBands = Object.freeze([
  ['heel', 1, 59],
  ['coronet', 60, 179],
  ['halfPastern', 180, 279],
  ['pastern', 280, 379],
  ['fetlock', 380, 499],
  ['sock', 500, 639],
  ['stocking', 640, 849],
  ['highStocking', 850, 1000],
]);

/** The live word for each derived word. */
export const legacyFaceTerm = Object.freeze({
  none: 'none',
  faintStar: 'star',
  star: 'star',
  snip: 'snip',
  stripe: 'strip',
  interruptedStripe: 'strip',
  connectedStarStripe: 'strip',
  connectedStarStripeSnip: 'strip',
  blaze: 'blaze',
  wideBlaze: 'blaze',
  baldFace: 'blaze',
});

export const legacyLegTerm = Object.freeze({
  none: 'none',
  heel: 'coronet',
  coronet: 'coronet',
  halfPastern: 'pastern',
  pastern: 'pastern',
  fetlock: 'sock',
  sock: 'sock',
  stocking: 'stocking',
  highStocking: 'stocking',
});

/** The live words a saved geometry can stand for. */
export const liveFaceWords = Object.freeze(['none', 'star', 'strip', 'blaze', 'snip']);
export const liveLegWords = Object.freeze(['none', 'coronet', 'pastern', 'sock', 'stocking']);

// --- the developmental seed ---------------------------------------------

const seedPattern = /^[0-9a-f]{32}$/;

/** Whether a value is a saved developmental seed (32 lowercase hex digits). */
export const isDevelopmentSeed = value => typeof value === 'string' && seedPattern.test(value);

/**
 * A new developmental seed from a uniform source (conception).
 *
 * @param {() => number} rng - draws in [0, 1)
 * @returns {string}
 */
export function newDevelopmentSeed(rng) {
  let seed = '';
  for (let i = 0; i < 4; i++) {
    const u = rng();
    if (!(u >= 0 && u < 1)) {
      throw new Error('developmentSeedBadDraw');
    }
    seed += Math.floor(u * 4294967296)
      .toString(16)
      .padStart(8, '0');
  }
  return seed;
}

/**
 * A deterministic uniform source (sfc32 from SHA-256) for one seed and one
 * purpose.
 *
 * @param {string} seed
 * @param {string} purpose
 * @returns {() => number} draws in (0, 1)
 */
export function seededDevelopmentRandom(seed, purpose) {
  const digest = createHash('sha256')
    .update(`appearanceDevelopment:${developmentModelVersion}:${purpose}:${seed}`)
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

/** A standard normal draw (Box-Muller) from a source in (0, 1). */
export function boxMullerNormal(rng) {
  return Math.sqrt(-2 * Math.log(rng())) * Math.cos(2 * Math.PI * rng());
}

const round3 = value => Math.round(value * 1000) / 1000;

/**
 * The permanent developmental noise of a seed: everything about the masks
 * that is not the liability.
 *
 * @param {string} seed
 */
export function developmentNoise(seed) {
  if (!isDevelopmentSeed(seed)) {
    throw new Error('developmentSeedInvalid');
  }
  const rng = seededDevelopmentRandom(seed, 'ordinaryWhiteMasks');
  const c = markingGeometryConfig;
  const face = {
    forehead: c.centreNoiseSd * boxMullerNormal(rng),
    nasalBridge: c.centreNoiseSd * boxMullerNormal(rng),
    muzzle: c.centreNoiseSd * boxMullerNormal(rng),
    width: c.widthNoiseSd * boxMullerNormal(rng),
    foreheadBridgeGap: rng(),
    bridgeMuzzleGap: rng(),
    sideBias: round3(Math.tanh(0.5 * boxMullerNormal(rng))),
    edgeIrregularity: Math.floor(rng() * 1001),
  };
  const legs = {};
  for (const leg of legRegions) {
    legs[leg] = {
      medialLateralSkew: round3(Math.tanh(0.5 * boxMullerNormal(rng))),
      boundaryIrregularity: Math.floor(rng() * 1001),
      ermine: rng(),
    };
  }
  return { face, legs };
}

// --- geometry ------------------------------------------------------------

const centreSize = score =>
  Math.min(
    1000,
    Math.max(1, Math.round(1000 * (1 - Math.exp(-score / markingGeometryConfig.centreSizeScale)))),
  );

/**
 * The face geometry for a realized face liability, or null (no white).
 *
 * @param {number} liability
 * @param {object} noise - developmentNoise(seed).face
 */
export function faceGeometry(liability, noise) {
  if (!(liability > 0)) {
    return null;
  }
  const c = markingGeometryConfig;
  const scores = {
    forehead: liability + noise.forehead,
    nasalBridge: liability - c.bridgeOffset + noise.nasalBridge,
    muzzle: liability - c.muzzleOffset + noise.muzzle,
  };
  const centres = Object.keys(scores);
  if (centres.every(centre => scores[centre] <= 0)) {
    // Some white always shows above the threshold: the leading centre carries it.
    const leading = centres.reduce((best, centre) =>
      scores[centre] > scores[best] ? centre : best,
    );
    scores[leading] = liability;
  }
  const size = centre => (scores[centre] > 0 ? centreSize(scores[centre]) : 0);
  const forehead = size('forehead');
  const nasalBridge = size('nasalBridge');
  const muzzle = size('muzzle');
  const widthScore = liability - c.widthOffset + noise.width;
  const bridgeWidth =
    nasalBridge > 0 && widthScore > 0
      ? Math.min(1000, Math.round(1000 * (1 - Math.exp(-widthScore / c.widthScale))))
      : 0;
  const reaches = gap => nasalBridge >= c.connectionBase + c.connectionSpan * gap;
  return {
    forehead,
    nasalBridge,
    muzzle,
    bridgeWidth,
    connectedForeheadBridge: forehead > 0 && nasalBridge > 0 && reaches(noise.foreheadBridgeGap),
    connectedBridgeMuzzle: muzzle > 0 && nasalBridge > 0 && reaches(noise.bridgeMuzzleGap),
    sideBias: noise.sideBias,
    edgeIrregularity: noise.edgeIrregularity,
  };
}

/**
 * The geometry of one leg for its realized liability, or null (no white).
 *
 * @param {number} liability
 * @param {object} noise - developmentNoise(seed).legs[leg]
 */
export function legGeometry(liability, noise) {
  if (!(liability > 0)) {
    return null;
  }
  const height = Math.min(
    1000,
    Math.max(1, Math.round((1000 * liability) / markingGeometryConfig.legHeightScale)),
  );
  // Ermine spots are islands in white that reaches the pastern or higher.
  const ermineSpots = height < 180 ? 0 : noise.ermine < 0.8 ? 0 : noise.ermine < 0.95 ? 1 : 2;
  return {
    height,
    medialLateralSkew: noise.medialLateralSkew,
    boundaryIrregularity: noise.boundaryIrregularity,
    ermineSpots,
  };
}

/** The geometry fields of a saved face mask and a saved leg mask, in a fixed order. */
export const faceGeometryKeys = Object.freeze([
  'forehead',
  'nasalBridge',
  'muzzle',
  'bridgeWidth',
  'connectedForeheadBridge',
  'connectedBridgeMuzzle',
  'sideBias',
  'edgeIrregularity',
]);
export const legGeometryKeys = Object.freeze([
  'height',
  'medialLateralSkew',
  'boundaryIrregularity',
  'ermineSpots',
]);

/**
 * A permanent mask id for a region's saved geometry. The geometry is read in
 * a fixed field order, so the id survives storage that reorders keys (jsonb).
 */
export function maskIdFor(seed, region, geometry) {
  const keys = region === 'face' ? faceGeometryKeys : legGeometryKeys;
  const digest = createHash('sha256')
    .update(
      `${developmentModelVersion}:${seed}:${region}:${JSON.stringify(keys.map(key => geometry[key]))}`,
    )
    .digest('hex');
  return `${region}Mask${digest.slice(0, 20)}`;
}

/**
 * The saved masks for realized liabilities: a face mask and four leg masks,
 * each null where there is no white, each with its permanent id.
 *
 * @param {{ seed: string, liabilities: Object<string, number> }} input
 * @returns {{ faceMarkingMask: object|null, legMarkingMasks: Object<string, object|null> }}
 */
export function developOrdinaryWhiteMasks({ seed, liabilities }) {
  const noise = developmentNoise(seed);
  const withId = (region, geometry) =>
    geometry === null ? null : { maskId: maskIdFor(seed, region, geometry), ...geometry };
  const legMarkingMasks = {};
  for (const leg of legRegions) {
    legMarkingMasks[leg] = withId(leg, legGeometry(liabilities[leg], noise.legs[leg]));
  }
  return {
    faceMarkingMask: withId('face', faceGeometry(liabilities.face, noise.face)),
    legMarkingMasks,
  };
}

// --- vocabulary (spec §7.3) ----------------------------------------------

/**
 * The words for a saved face mask (null: no white).
 *
 * @param {object|null} mask
 * @returns {{ term: string, legacyTerm: string, details: object }}
 */
export function classifyFaceMask(mask) {
  const out = term => ({ term, legacyTerm: legacyFaceTerm[term], details });
  const details = {};
  if (mask === null || mask === undefined) {
    return out('none');
  }
  const hasForehead = mask.forehead > 0;
  const hasBridge = mask.nasalBridge > 0;
  const hasMuzzle = mask.muzzle > 0;
  if (hasBridge && hasForehead && mask.connectedForeheadBridge) {
    if (mask.bridgeWidth >= 850) {
      return out('baldFace');
    }
    if (mask.bridgeWidth >= 600) {
      return out('wideBlaze');
    }
    if (mask.bridgeWidth >= 300) {
      return out('blaze');
    }
    return out(mask.connectedBridgeMuzzle ? 'connectedStarStripeSnip' : 'connectedStarStripe');
  }
  if (hasBridge) {
    details.separateSnip = hasMuzzle && !mask.connectedBridgeMuzzle;
    return out(hasForehead ? 'interruptedStripe' : 'stripe');
  }
  if (hasForehead) {
    details.separateSnip = hasMuzzle;
    return out(mask.forehead < 150 ? 'faintStar' : 'star');
  }
  return out('snip');
}

/**
 * The words for one saved leg mask (null: no white).
 *
 * @param {object|null} mask
 * @returns {{ term: string, legacyTerm: string }}
 */
export function classifyLegMask(mask) {
  if (mask === null || mask === undefined) {
    return { term: 'none', legacyTerm: 'none' };
  }
  const band = legBands.find(([, low, high]) => mask.height >= low && mask.height <= high);
  const term = band ? band[0] : 'highStocking';
  return { term, legacyTerm: legacyLegTerm[term] };
}

/**
 * Every word derived from a saved development block's masks.
 *
 * @param {{ faceMarkingMask: object|null, legMarkingMasks: object }} masks
 * @returns {{ face: object, legs: Object<string, object> }}
 */
export function ordinaryWhiteLabels({ faceMarkingMask, legMarkingMasks }) {
  return {
    face: classifyFaceMask(faceMarkingMask),
    legs: Object.fromEntries(
      legRegions.map(leg => [leg, classifyLegMask(legMarkingMasks?.[leg] ?? null)]),
    ),
  };
}

// --- liabilities that show a given live word ------------------------------

const scanTop = 8;
const scanStep = 0.004;

/**
 * The liability intervals in which a region's mask, for this seed, reads as a
 * given live word: (-Infinity, 0] for 'none'; otherwise found by scanning the
 * liability above the threshold (the last interval stays open when the word
 * holds at the top of the scan). Each interval is [low, high] of liabilities
 * whose mask was checked to read as the word.
 *
 * @param {{ seed: string, region: string, liveWord: string }} input
 * @returns {Array<[number, number]>} empty when the word is unreachable for this seed
 */
export function liabilityIntervalsForLiveWord({ seed, region, liveWord }) {
  if (liveWord === 'none') {
    return [[-Infinity, 0]];
  }
  const noise = developmentNoise(seed);
  const reads =
    region === 'face'
      ? t => classifyFaceMask(faceGeometry(t, noise.face)).legacyTerm === liveWord
      : t => classifyLegMask(legGeometry(t, noise.legs[region])).legacyTerm === liveWord;
  const intervals = [];
  let open = null;
  let last = null;
  for (let step = 1; step * scanStep <= scanTop + 1e-9; step++) {
    const t = round6(step * scanStep);
    if (reads(t)) {
      open = open ?? t;
      last = t;
    } else if (open !== null) {
      intervals.push([open, last]);
      open = null;
    }
  }
  if (open !== null) {
    intervals.push([open, Infinity]);
  }
  return intervals;
}

function round6(value) {
  return Math.round(value * 1e6) / 1e6;
}

// --- the stored development block ----------------------------------------

const developmentKeys = ['developmentModelVersion', 'seed', 'ordinaryWhiteMasks'];
const faceMaskKeys = ['maskId', ...faceGeometryKeys];
const legMaskKeys = ['maskId', ...legGeometryKeys];
const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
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
