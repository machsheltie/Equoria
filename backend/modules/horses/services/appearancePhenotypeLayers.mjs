/**
 * appearancePhenotypeLayers.mjs
 *
 * Equoria-8xxnf.15: versioned, dark phenotype state for distributed white and
 * age overlays. The permanent birth realization produced by the .14 pattern
 * model is stored separately from LP varnish, classic roan, and gray. The
 * record is pure JSON and can live inside an existing JSON field at cutover;
 * this module does not write it or enter a live route.
 *
 * Appearance only: no health or surface-state channels.
 */

import { patternBodyCellIds } from './appearancePatternBodyMap.mjs';

export const phenotypeLayerRecordVersion = 1;

const rnMarkerIds = Object.freeze(['KIT_RN1', 'KIT_RN2', 'KIT_RN3']);
const bonyProminenceCells = new Set([
  'poll',
  'withers',
  'backFront',
  'backRear',
  'loin',
  'croup',
  'frontLeftKneeHock',
  'frontRightKneeHock',
  'hindLeftKneeHock',
  'hindRightKneeHock',
]);

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const cloneJson = value => JSON.parse(JSON.stringify(value));
const finiteDosage = value =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
const sigmoid = value => 1 / (1 + Math.exp(-value));
const round4 = value => Math.round(value * 10000) / 10000;

function dosageOf(molecular, variantId) {
  return finiteDosage(molecular?.dosages?.[variantId]);
}

function classicRoanTrajectory(molecular, birthComponents) {
  const markerEvidence = rnMarkerIds.filter(variantId => dosageOf(molecular, variantId) > 0);
  const unexplainedExpression = dosageOf(molecular, 'roanUnknownKit') > 0;
  const component = birthComponents.classicRoan ?? null;
  const present = markerEvidence.length > 0 || unexplainedExpression || component !== null;
  return {
    present,
    expressionBasis:
      markerEvidence.length > 0
        ? 'associatedMarkerEvidence'
        : unexplainedExpression
          ? 'unexplainedClassicRoan'
          : present
            ? 'savedBirthObservation'
            : 'absent',
    markerEvidence,
    unexplainedExpression,
    birthMaskId: component?.maskId ?? null,
  };
}

function leopardVarnishTrajectory(molecular, birthComponents) {
  if (dosageOf(molecular, 'TRPM1_LP') === 0) {
    return { eligible: false, reason: 'lpAbsent', rate: 0, endState: 0, birthMaskId: null };
  }
  const component = birthComponents.leopardComplex ?? null;
  const raw = component?.details?.varnish;
  if (!isPlainObject(raw)) {
    return {
      eligible: false,
      reason: 'birthVarnishProfileMissing',
      rate: 0,
      endState: 0,
      birthMaskId: component?.maskId ?? null,
    };
  }
  const rawRate = typeof raw.rate === 'number' && Number.isFinite(raw.rate) ? raw.rate : 0;
  const rawEndState =
    typeof raw.endState === 'number' && Number.isFinite(raw.endState) ? raw.endState : 0;
  return {
    eligible: true,
    reason: 'lpPresent',
    rate: round4(sigmoid(rawRate)),
    endState: round4(sigmoid(rawEndState)),
    birthMaskId: component.maskId ?? null,
  };
}

/**
 * Capture the permanent birth phenotype and the independent trajectory
 * parameters that later rerenders consume.
 */
export function buildPhenotypeLayerRecord({
  sourceFingerprint,
  developmentalSeed,
  molecular,
  patternResult,
  descriptive = {},
} = {}) {
  const components = isPlainObject(patternResult?.components)
    ? cloneJson(patternResult.components)
    : {};
  return {
    recordVersion: phenotypeLayerRecordVersion,
    status: 'current',
    sourceFingerprint,
    developmentalSeed,
    birth: {
      fieldVersion: patternResult?.fieldVersion ?? null,
      components,
    },
    trajectories: {
      leopardVarnish: leopardVarnishTrajectory(molecular, components),
      classicRoan: classicRoanTrajectory(molecular, components),
      gray: { source: 'appearanceGrayProgression', storedSeparately: true },
    },
    descriptiveWhite: {
      rabicano: {
        observed: descriptive?.rabicanoObserved === true,
        inheritanceModel: 'descriptiveOnly',
      },
      frostyRoan: {
        observed: descriptive?.frostyRoanObserved === true,
        inheritanceModel: 'descriptiveOnly',
      },
    },
  };
}

const isFiniteNumber = value => typeof value === 'number' && Number.isFinite(value);

/** True when the saved trajectories have the shapes the age overlays read. */
function trajectoriesWellFormed(trajectories) {
  const { leopardVarnish: varnish, classicRoan: roan, gray } = trajectories;
  return (
    isPlainObject(varnish) &&
    typeof varnish.eligible === 'boolean' &&
    isFiniteNumber(varnish.rate) &&
    isFiniteNumber(varnish.endState) &&
    isPlainObject(roan) &&
    typeof roan.present === 'boolean' &&
    typeof roan.expressionBasis === 'string' &&
    Array.isArray(roan.markerEvidence) &&
    typeof roan.unexplainedExpression === 'boolean' &&
    isPlainObject(gray)
  );
}

function recordProblems(stored) {
  const problems = [];
  if (!isPlainObject(stored)) {
    return [{ code: 'recordNotObject' }];
  }
  if (stored.recordVersion !== phenotypeLayerRecordVersion) {
    problems.push({ code: 'recordVersionUnsupported' });
  }
  if (stored.status !== 'current') {
    problems.push({ code: 'recordNotCurrent' });
  }
  if (typeof stored.sourceFingerprint !== 'string' || stored.sourceFingerprint.length === 0) {
    problems.push({ code: 'sourceFingerprintInvalid' });
  }
  if (typeof stored.developmentalSeed !== 'string' || stored.developmentalSeed.length === 0) {
    problems.push({ code: 'developmentalSeedInvalid' });
  }
  if (!isPlainObject(stored.birth) || !isPlainObject(stored.birth?.components)) {
    problems.push({ code: 'birthPhenotypeInvalid' });
  }
  if (!isPlainObject(stored.trajectories) || !trajectoriesWellFormed(stored.trajectories)) {
    problems.push({ code: 'trajectoriesInvalid' });
  }
  if (!isPlainObject(stored.descriptiveWhite)) {
    problems.push({ code: 'descriptiveWhiteInvalid' });
  }
  return problems;
}

/** Read a JSON-round-tripped record without regenerating its birth masks. */
export function readPhenotypeLayerRecord(stored, source = {}) {
  const problems = recordProblems(stored);
  if (problems.length > 0) {
    return { state: 'invalid', problems };
  }
  if (
    source?.sourceFingerprint !== stored.sourceFingerprint ||
    source?.developmentalSeed !== stored.developmentalSeed
  ) {
    return { state: 'stale', problems: [{ code: 'sourceIdentityChanged' }] };
  }
  return { state: 'current', record: cloneJson(stored), problems: [] };
}

function sanitizeAgeDays(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function varnishOverlay(trajectory, ageDays) {
  const empty = {
    channel: 'hairDepigmentation',
    eligible: trajectory?.eligible === true,
    amount: 0,
    endState: trajectory?.endState ?? 0,
    sourceMaskId: trajectory?.birthMaskId ?? null,
    cells: {},
  };
  if (!trajectory?.eligible) {
    return empty;
  }
  const ageYears = ageDays / 7;
  const amount = round4(trajectory.endState * (1 - Math.exp((-trajectory.rate * ageYears) / 5)));
  const cells = Object.fromEntries(
    patternBodyCellIds.map(cellId => [cellId, bonyProminenceCells.has(cellId) ? 0 : amount]),
  );
  return { ...empty, amount, cells };
}

function classicRoanOverlay(trajectory, birth) {
  const component = birth.components.classicRoan ?? null;
  return {
    channel: 'hairDepigmentation',
    present: trajectory.present,
    expressionBasis: trajectory.expressionBasis,
    markerEvidence: [...trajectory.markerEvidence],
    unexplainedExpression: trajectory.unexplainedExpression,
    sourceMaskId: trajectory.birthMaskId,
    cells: cloneJson(component?.cells ?? {}),
  };
}

/** Resolve age overlays while returning the saved birth phenotype unchanged. */
export function resolvePhenotypeAtAge(record, { ageDays, grayProgression = null } = {}) {
  const safeAgeDays = sanitizeAgeDays(ageDays);
  const birth = cloneJson(record.birth);
  return {
    ageDays: safeAgeDays,
    birth,
    overlays: {
      leopardVarnish: varnishOverlay(record.trajectories.leopardVarnish, safeAgeDays),
      classicRoan: classicRoanOverlay(record.trajectories.classicRoan, birth),
      gray: grayProgression === null ? null : cloneJson(grayProgression),
    },
  };
}
