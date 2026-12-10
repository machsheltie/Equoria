/**
 * appearancePatternExpressionPriors.mjs
 *
 * Genetics Equoria-8xxnf.14 (master spec §§8.1-8.4): the configuration of
 * the family-specific white-pattern expression vectors. Dark until the
 * cutover (q404, q440); appearance only (q410: no hearing, sight or other
 * health axis anywhere); no seasonal axis (no-seasons ruling).
 *
 *   - Seven separate families (spec §8.1 PatternFamilyId): tobiano, frame,
 *     splash, KIT white (SB1 and the W series), HPS5 Eden White, leopard
 *     complex and classic roan. Each has its own axes; nothing is collapsed
 *     into one white amount (spec §8.2).
 *   - Every axis carries its calibration status and evidence. No published
 *     heritability or residual variance exists for any of them, so
 *     additiveVariance and residualVariance stay null (unknown, not zero) and
 *     the selectable variances used by the engine are tagged
 *     gameplayApproximation (spec §8.1, §8.4, §19).
 *   - The variant-specific priors live in appearancePatternVariantPriors.mjs.
 *
 * Pure data; no database access.
 */

export const patternExpressionPriorsVersion = 1;

/** Spec §8.1 PatternCalibrationStatus, in Equoria's camelCase. */
export const patternCalibrationStatuses = Object.freeze([
  'empiricallyCalibrated',
  'partiallyCalibrated',
  'gameplayApproximation',
]);

export const patternExpressionFamilies = Object.freeze([
  'tobiano',
  'frameOvero',
  'splash',
  'kitWhite',
  'edenWhite',
  'leopardComplex',
  'classicRoan',
]);

export function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) {
      deepFreeze(inner);
    }
  }
  return value;
}

/**
 * One expression axis. Selectable additive variance stays low (zero when
 * nothing suggests family resemblance) and the developmental residual large,
 * as spec §8.4 asks for axes without inheritance evidence.
 */
const axis = (axisId, phenotypeChannel, gameplayAdditiveVariance, gameplayResidualSd) => ({
  axisId,
  phenotypeChannel,
  inheritanceEvidence: 'notQuantified',
  additiveVariance: null,
  residualVariance: null,
  gameplayAdditiveVariance,
  gameplayResidualSd,
  calibrationStatus: 'gameplayApproximation',
});

const topology = (calibrationStatus, note) => ({ calibrationStatus, note });

export const patternFamilyDefinitions = deepFreeze({
  tobiano: {
    molecularInputs: ['KIT_TO'],
    channel: 'melanocyteAbsence',
    withinFamilyCorrelation: 0.3,
    topologyEvidence: topology(
      'partiallyCalibrated',
      'TO identity and its dorsal-crossing, white-leg, dark-head topology are molecularly and descriptively supported; no axis heritability is quantified.',
    ),
    axes: [
      axis('totalWhiteLiability', 'bodyWhite', 0.25, 0.7),
      axis('dorsalCrossingSpan', 'dorsalMidlineWhite', 0.15, 0.8),
      axis('headPigmentRetention', 'headPigment', 0.1, 0.6),
      axis('distalLegWhite', 'legWhite', 0.15, 0.7),
      axis('bodyIslandScale', 'bodyIslands', 0.1, 0.8),
      axis('bodyIslandCount', 'bodyIslands', 0.1, 0.8),
      axis('boundaryRegularity', 'boundary', 0.05, 0.8),
      axis('asymmetry', 'asymmetry', 0, 1),
      axis('inkSpotLiability', 'inkSpots', 0.05, 0.8),
    ],
  },
  frameOvero: {
    molecularInputs: ['EDNRB_O'],
    channel: 'melanocyteAbsence',
    withinFamilyCorrelation: 0.3,
    topologyEvidence: topology(
      'partiallyCalibrated',
      'EDNRB identity is validated; lateral, topline-sparing, dark-leg topology is descriptive; expression variances are not quantified.',
    ),
    axes: [
      axis('lateralBodyExtent', 'bodyWhite', 0.2, 0.7),
      axis('dorsalAvoidanceStrength', 'dorsalMidlineWhite', 0.05, 0.5),
      axis('neckChestSpread', 'neckChestWhite', 0.1, 0.7),
      axis('facialExtent', 'faceWhite', 0.15, 0.7),
      axis('legPigmentRetention', 'legPigment', 0.05, 0.5),
      axis('boundaryIrregularity', 'boundary', 0.05, 0.8),
      axis('asymmetry', 'asymmetry', 0, 1),
    ],
  },
  splash: {
    molecularInputs: [
      'MITF_SW1',
      'PAX3_SW2',
      'MITF_SW3',
      'PAX3_SW4',
      'MITF_SW5',
      'MITF_SW6',
      'MITF_SW7',
      'MITF_SW8',
      'MITF_SW9',
      'PAX3_SW10',
      'MITF_Mac',
    ],
    channel: 'melanocyteAbsence',
    withinFamilyCorrelation: 0.35,
    topologyEvidence: topology(
      'partiallyCalibrated',
      'MITF/PAX3 identities are validated; ventral, face and distal-leg bias is descriptive; eye and ear involvement is realized geometry.',
    ),
    axes: [
      axis('ventralDorsalReach', 'bodyWhite', 0.2, 0.7),
      axis('facialExtent', 'faceWhite', 0.2, 0.7),
      axis('distalLegExtent', 'legWhite', 0.15, 0.7),
      axis('bellySpread', 'bellyWhite', 0.15, 0.7),
      axis('boundaryCrispness', 'boundary', 0.05, 0.6),
      axis('eyeIntersectionLiability', 'eyeRegionWhite', 0.1, 0.8),
      axis('earDepigmentationLiability', 'earWhite', 0.05, 0.8),
      axis('asymmetry', 'asymmetry', 0, 1),
    ],
  },
  kitWhite: {
    molecularInputs: ['KIT_SB1', 'KIT_W*'],
    channel: 'melanocyteAbsence',
    withinFamilyCorrelation: 0.4,
    topologyEvidence: topology(
      'gameplayApproximation',
      'SB1 and each W variant are molecularly identified; regional distributions are registry phenotype ranges, not measured distributions.',
    ),
    axes: [
      axis('facialWhite', 'faceWhite', 0.2, 0.7),
      axis('legWhite', 'legWhite', 0.2, 0.7),
      axis('bellySpotting', 'bellyWhite', 0.15, 0.7),
      axis('bodyPatchExtent', 'bodyWhite', 0.1, 0.7),
      axis('roaningTicking', 'interspersedWhite', 0.1, 0.7),
      axis('boundaryIrregularity', 'boundary', 0.05, 0.8),
      axis('nearWhiteLiability', 'nearWhite', 0.05, 0.6),
      axis('retainedPigmentIslands', 'retainedPigment', 0.05, 0.8),
      axis('asymmetry', 'asymmetry', 0, 1),
    ],
  },
  edenWhite: {
    molecularInputs: ['HPS5_EDXW1', 'HPS5_EDXW2', 'HPS5_EDXW3'],
    channel: 'melanocyteAbsence',
    withinFamilyCorrelation: 0.3,
    topologyEvidence: topology(
      'gameplayApproximation',
      'Published white-score effects (McFadden 2024) are population metadata, not universal points; assay coordinates are not independently verified.',
    ),
    axes: [
      axis('facialWhite', 'faceWhite', 0.15, 0.7),
      axis('legWhite', 'legWhite', 0.15, 0.7),
      axis('bellyBodySpotting', 'bellyWhite', 0.1, 0.7),
      axis('eyeIntersectionLiability', 'eyeRegionWhite', 0.05, 0.8),
      axis('asymmetry', 'asymmetry', 0, 1),
    ],
  },
  leopardComplex: {
    molecularInputs: ['TRPM1_LP', 'RFWD3_PATN1'],
    channel: 'leopardWhite',
    withinFamilyCorrelation: 0.3,
    topologyEvidence: topology(
      'partiallyCalibrated',
      'LP gates expression and PATN1 shifts extent (major effects supported); background-axis heritabilities and covariance are only partially known.',
    ),
    axes: [
      axis('whiteExtent', 'leopardWhite', 0.25, 0.7),
      axis('blanketExtent', 'leopardWhite', 0.2, 0.7),
      axis('spotDensity', 'leopardSpots', 0.1, 0.7),
      axis('spotSize', 'leopardSpots', 0.1, 0.7),
      axis('spotContrast', 'leopardSpots', 0.05, 0.7),
      axis('retainedPigmentStrength', 'retainedPigment', 0.05, 0.7),
      axis('varnishRate', 'varnish', 0.05, 0.7),
      axis('varnishEndState', 'varnish', 0.05, 0.7),
      axis('mottledSkinExpression', 'skin', 0.05, 0.7),
      axis('scleraExpression', 'eye', 0.05, 0.7),
      axis('hoofStripingExpression', 'hoof', 0.05, 0.7),
    ],
  },
  classicRoan: {
    molecularInputs: ['KIT_RN1', 'KIT_RN2', 'KIT_RN3', 'roanUnknownKit'],
    channel: 'hairDepigmentation',
    withinFamilyCorrelation: 0.3,
    topologyEvidence: topology(
      'gameplayApproximation',
      'RN1-RN3 are marker haplotypes, not proven causal variants; dark head and extremities are descriptive; unexplained roan is retained.',
    ),
    axes: [
      axis('interspersedWhiteDensity', 'interspersedWhite', 0.15, 0.6),
      axis('headPigmentRetention', 'headPigment', 0.05, 0.6),
      axis('lowerLegPigmentRetention', 'legPigment', 0.05, 0.6),
      axis('maneTailPigmentRetention', 'maneTailPigment', 0.05, 0.6),
      axis('cornSpotResponseLiability', 'cornSpots', 0.05, 0.8),
    ],
  },
});

/** The axis ids of a family, in their fixed order. */
export const patternAxisIds = family => patternFamilyDefinitions[family].axes.map(a => a.axisId);
