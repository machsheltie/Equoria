/**
 * breedProfileValidator.mjs (Equoria-hdyum)
 *
 * Runtime validator for breed genetic profiles. Originally lived in
 * backend/seed/populateBreedGeneticProfiles.mjs alongside the 12-canonical-
 * breed seed; extracted here when that seed was deleted as redundant against
 * populateBreedsFromSql.mjs (which seeds all 312 profiles from
 * backend/data/breeds/).
 *
 * Used by:
 *   - backend/modules/horses/__tests__/breedProfileData.test.mjs
 *     (every breed in the seed files is well-formed)
 *
 * Future work: this validator could be wired into populateBreedsFromSql.mjs
 * as a pre-import gate so a malformed sample file is caught before the DB
 * receives it.
 */

/**
 * Genetics slice 4 (owner q438): the four hidden tendencies every seed profile
 * carries a mean for, the statuses a mean may have, and their range. This file
 * imports nothing (breedProfileCache.mjs depends on that), so these mirror
 * modules/horses/services/appearanceTendencyModel.mjs; breedProfileData.test.mjs
 * holds the two equal.
 */
export const expectedAppearanceTendencyTraits = Object.freeze([
  'bayBlackDistribution',
  'sooty',
  'pangare',
  'flaxen',
]);
export const appearanceTendencyMeanStatuses = Object.freeze(['derived', 'override', 'unknown']);
export const appearanceTendencyMeansModelVersion = 1;
const tendencyMeanMin = 0;
const tendencyMeanMax = 1000;

/**
 * Equoria-8xxnf.23 (owner q438: breed starting averages only where sourced):
 * the optional `pigmentPriorScores` of a profile, a naming-scale score (0-1000,
 * 500 neutral) per pigment axis with its status and published source. Mirrors
 * the breed-prior axes of the horses pigment model
 * (appearancePigmentBreedPriors.test.mjs holds the two equal). Rabicano is not
 * an axis here: it has its own prevalence.
 */
export const pigmentPriorScoreAxes = Object.freeze([
  'pheomelaninDepth',
  'pheomelaninHue',
  'eumelaninDepth',
  'pigmentSaturation',
  'maneTailContrast',
  'sunFadeLiability',
]);
export const pigmentPriorScoreStatus = 'gameplayEstimate';

/**
 * @param {unknown} scores - profile.pigmentPriorScores (absent is valid)
 * @returns {string[]} empty when absent or well formed
 */
export function pigmentPriorScoreErrors(scores) {
  if (scores === undefined) {
    return [];
  }
  if (scores === null || typeof scores !== 'object' || Array.isArray(scores)) {
    return ['pigmentPriorScores is not an object'];
  }
  const errors = [];
  for (const [axis, entry] of Object.entries(scores)) {
    if (!pigmentPriorScoreAxes.includes(axis)) {
      errors.push(`pigmentPriorScores.${axis} is not a breed-prior axis`);
      continue;
    }
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`pigmentPriorScores.${axis} is not an object`);
      continue;
    }
    if (!Number.isFinite(entry.value) || entry.value < 0 || entry.value > 1000) {
      errors.push(`pigmentPriorScores.${axis}.value is not a score from 0 to 1000`);
    }
    if (entry.status !== pigmentPriorScoreStatus) {
      errors.push(`pigmentPriorScores.${axis}.status is not ${pigmentPriorScoreStatus}`);
    }
    if (typeof entry.source !== 'string' || entry.source.trim() === '') {
      errors.push(`pigmentPriorScores.${axis}.source is missing`);
    }
  }
  return errors;
}

/**
 * Equoria-8xxnf.16: the optional `hairPriorScores` of a profile, a 0-1000
 * score (500 neutral) per hair trait with its status and a published
 * pure-breed source (Q-760). Mirrors hairTraits of the horses hair model
 * (appearanceHairBreedPriors.test.mjs holds the two equal).
 */
export const hairPriorScoreAxes = Object.freeze([
  'maneLength',
  'tailLength',
  'maneDensity',
  'tailDensity',
  'forelockDensity',
  'feathering',
  'hairWave',
  'hairSheen',
  'uprightManeLiability',
  'whorlPosition',
  'whorlCount',
]);

/**
 * @param {unknown} scores - profile.hairPriorScores (absent is valid)
 * @returns {string[]} empty when absent or well formed
 */
export function hairPriorScoreErrors(scores) {
  if (scores === undefined) {
    return [];
  }
  if (scores === null || typeof scores !== 'object' || Array.isArray(scores)) {
    return ['hairPriorScores is not an object'];
  }
  const errors = [];
  for (const [axis, entry] of Object.entries(scores)) {
    if (!hairPriorScoreAxes.includes(axis)) {
      errors.push(`hairPriorScores.${axis} is not a hair trait`);
      continue;
    }
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`hairPriorScores.${axis} is not an object`);
      continue;
    }
    if (!Number.isFinite(entry.value) || entry.value < 0 || entry.value > 1000) {
      errors.push(`hairPriorScores.${axis}.value is not a score from 0 to 1000`);
    }
    if (entry.status !== pigmentPriorScoreStatus) {
      errors.push(`hairPriorScores.${axis}.status is not ${pigmentPriorScoreStatus}`);
    }
    if (typeof entry.source !== 'string' || entry.source.trim() === '') {
      errors.push(`hairPriorScores.${axis}.source is missing`);
    }
  }
  return errors;
}

/**
 * Canonical conformation regions every breed profile must carry.
 *
 * Equoria-f8qew (2026-06-02) added `topline` as the 8th region across all
 * 312 backend/data/breeds/*.txt source files. This list is the single
 * source of truth for "what regions a complete profile has" (exported,
 * Equoria-9cpop); never duplicate the eight strings elsewhere.
 *
 * @type {readonly string[]}
 */
export const expectedConformationRegions = Object.freeze([
  'head',
  'neck',
  'shoulders',
  'back',
  'hindquarters',
  'legs',
  'hooves',
  'topline',
]);

/**
 * Canonical core gaits every breed profile must carry, each with a finite
 * mean. (`gaiting` is the OPTIONAL 5th gait key — present-and-scored for
 * gaited breeds, null for non-gaited — and is therefore NOT in this required
 * set; its presence/nullness is governed by isGaitedBreed below.)
 *
 * Exported (Equoria-4xwj1) as the single list of core gaits; never
 * duplicate the four strings elsewhere. Sibling of
 * expectedConformationRegions (Equoria-9cpop).
 *
 * @type {readonly string[]}
 */
export const expectedGaits = Object.freeze(['walk', 'trot', 'canter', 'gallop']);

/**
 * Canonical temperamentWeights keys every breed profile must carry. All 312
 * source files store exactly these 12 keys, each an integer, summing to 100
 * (verified 2026-06-02, Equoria-4xwj1 source audit; owner ruling 2026-10-21
 * renamed Playful to Driven and added Willing). These are the same 12
 * temperament categories the game's temperament system uses.
 *
 * Exported (Equoria-4xwj1) so the source-completeness sentinel shares ONE
 * source of truth with the runtime validator's temperament-weights check
 * below. expectedTemperamentWeightKeys.length is the canonical replacement
 * for the previously-private EXPECTED_TEMPERAMENT_COUNT magic number.
 *
 * @type {readonly string[]}
 */
export const expectedTemperamentWeightKeys = Object.freeze([
  'Spirited',
  'Nervous',
  'Calm',
  'Bold',
  'Steady',
  'Willing',
  'Independent',
  'Reactive',
  'Stubborn',
  'Driven',
  'Lazy',
  'Aggressive',
]);

/**
 * Sum every temperamentWeights map must equal (verified across all 312
 * source files). Exported so the sentinel asserts the same invariant the
 * runtime validator enforces.
 *
 * @type {number}
 */
export const expectedTemperamentWeightSum = 100;

/**
 * Validates a breed genetic profile object at runtime.
 * Returns an array of error strings; empty array means the profile is valid.
 *
 * Checks:
 *   - profile is a non-null object
 *   - ratingProfiles.conformation has the 8 expected regions, each with
 *     finite mean (0-100) and finite stdDev
 *   - ratingProfiles.gaits has the 4 required gaits (walk/trot/canter/gallop)
 *     with finite means; gaiting score required for isGaitedBreed=true and
 *     forbidden for isGaitedBreed=false
 *   - temperamentWeights is a 12-key map of integers summing to 100
 *
 * The seed files' appearance-tendency means are checked separately
 * (validateSeedProfile below), never by this runtime gate.
 *
 * @param {number} _breedId - reserved for future breed-specific rules
 * @param {object} profile  - the profile to validate
 * @returns {string[]} - empty array on success; populated with one string per
 *   validation failure on error
 */
export function validateProfile(_breedId, profile) {
  const errors = [];

  if (profile === null || profile === undefined || typeof profile !== 'object') {
    errors.push('profile is null, undefined, or not an object');
    return errors;
  }

  if (!profile.ratingProfiles) {
    errors.push('missing ratingProfiles');
    return errors;
  }

  const rp = profile.ratingProfiles;

  // ── Conformation ────────────────────────────────────────────────────────
  // expectedConformationRegions is the module-level exported constant
  // (Equoria-9cpop) — shared with the source-completeness sentinel so both
  // validate against one canonical list.
  const conformation = rp.conformation ?? {};
  const conformationKeys = Object.keys(conformation);

  if (conformationKeys.length !== expectedConformationRegions.length) {
    errors.push(
      `conformation has ${conformationKeys.length} regions, expected ${expectedConformationRegions.length}`,
    );
  }

  for (const region of expectedConformationRegions) {
    if (!conformation[region]) {
      errors.push(`missing conformation region: ${region}`);
      continue;
    }
    const { mean, stdDev } = conformation[region];
    if (!Number.isFinite(mean)) {
      errors.push(`conformation.${region}.mean is not a finite number`);
    } else if (mean < 0 || mean > 100) {
      errors.push(`conformation.${region}.mean out of range (got ${mean})`);
    }
    if (!Number.isFinite(stdDev)) {
      errors.push(`conformation.${region}.stdDev is not a finite number`);
    }
  }

  // ── Gaits ────────────────────────────────────────────────────────────────
  // expectedGaits is the module-level exported constant (Equoria-4xwj1) —
  // shared with the source-completeness sentinel so both validate against one
  // canonical list. `gaiting` is intentionally NOT in this set; its
  // presence/nullness is governed by isGaitedBreed just below.
  const gaits = rp.gaits ?? {};
  const isGaited = rp.isGaitedBreed === true;

  for (const gait of expectedGaits) {
    if (!gaits[gait]) {
      errors.push(`missing gait: ${gait}`);
      continue;
    }
    if (!Number.isFinite(gaits[gait].mean)) {
      errors.push(`gaits.${gait}.mean is not a finite number`);
    }
  }

  if (isGaited) {
    if (gaits.gaiting === null || gaits.gaiting === undefined) {
      errors.push('gaited breed must have non-null gaiting score');
    }
    if (!Array.isArray(rp.gaitedGaitRegistry) || rp.gaitedGaitRegistry.length === 0) {
      errors.push('gaited breed must have non-empty gaitedGaitRegistry');
    }
  } else if (gaits.gaiting !== null && gaits.gaiting !== undefined) {
    errors.push('non-gaited breed must have null gaiting score');
  }

  // ── Temperament weights ──────────────────────────────────────────────────
  // expectedTemperamentWeightKeys / _SUM are the module-level exported
  // constants (Equoria-4xwj1) — shared with the source-completeness sentinel.
  const tw = profile.temperamentWeights ?? {};
  const twKeys = Object.keys(tw);

  if (twKeys.length !== expectedTemperamentWeightKeys.length) {
    errors.push(
      `temperamentWeights has ${twKeys.length} keys, expected ${expectedTemperamentWeightKeys.length}`,
    );
  }

  let twSum = 0;
  for (const [key, val] of Object.entries(tw)) {
    if (!Number.isInteger(val)) {
      errors.push(`temperamentWeights.${key} is not an integer`);
    }
    twSum += val;
  }

  if (twSum !== expectedTemperamentWeightSum) {
    errors.push(`temperament weights sum to ${twSum}, expected ${expectedTemperamentWeightSum}`);
  }

  return errors;
}

/**
 * Genetics slice 4 (owner q438): a breed's four hidden tendency means. Kept
 * out of validateProfile on purpose: that is the runtime cache's gate
 * (breedProfileCache.mjs), and a missing mean must never take a breed out of
 * the live game. Horse creation quarantines the tendency record instead.
 *
 * @param {unknown} means - profile.appearanceTendencyMeans
 * @returns {string[]} empty when the means are complete
 */
export function appearanceTendencyMeansErrors(means) {
  if (means === null || typeof means !== 'object' || Array.isArray(means)) {
    return ['missing appearanceTendencyMeans'];
  }
  const errors = [];
  if (means.modelVersion !== appearanceTendencyMeansModelVersion) {
    errors.push(
      `appearanceTendencyMeans.modelVersion is not ${appearanceTendencyMeansModelVersion}`,
    );
  }
  const extra = Object.keys(means).filter(
    key => key !== 'modelVersion' && !expectedAppearanceTendencyTraits.includes(key),
  );
  if (extra.length > 0) {
    errors.push(`appearanceTendencyMeans has unexpected keys: ${extra.join(', ')}`);
  }
  for (const trait of expectedAppearanceTendencyTraits) {
    const entry = means[trait];
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`missing appearanceTendencyMeans.${trait}`);
      continue;
    }
    if (!Number.isFinite(entry.value)) {
      errors.push(`appearanceTendencyMeans.${trait}.value is not a finite number`);
    } else if (entry.value < tendencyMeanMin || entry.value > tendencyMeanMax) {
      errors.push(`appearanceTendencyMeans.${trait}.value out of range (got ${entry.value})`);
    }
    if (!appearanceTendencyMeanStatuses.includes(entry.status)) {
      errors.push(`appearanceTendencyMeans.${trait}.status is not a known status`);
    }
  }
  return errors;
}

/**
 * The seed-data check: everything validateProfile requires, plus the breed's
 * appearance-tendency means.
 *
 * @param {string} breedName
 * @param {object} profile
 * @returns {string[]}
 */
export function validateSeedProfile(breedName, profile) {
  const errors = validateProfile(breedName, profile);
  if (errors.length > 0 || profile === null || typeof profile !== 'object') {
    return errors;
  }
  return [
    ...appearanceTendencyMeansErrors(profile.appearanceTendencyMeans),
    ...pigmentPriorScoreErrors(profile.pigmentPriorScores),
    ...hairPriorScoreErrors(profile.hairPriorScores),
  ];
}
