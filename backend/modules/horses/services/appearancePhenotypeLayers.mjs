/**
 * appearancePhenotypeLayers.mjs
 *
 * Equoria-8xxnf.15: versioned, dark phenotype state for distributed white. The
 * permanent birth realization produced by the .14 pattern model is stored
 * separately from classic roan. A horse keeps the coat it was born with
 * (Q-DESK-1097 A, Q-DESK-1100 A), so nothing here reads the horse's age. The
 * record is pure JSON and can live inside an existing JSON field at cutover;
 * this module does not write it or enter a live route.
 *
 * Appearance only: no health or surface-state channels.
 */

export const phenotypeLayerRecordVersion = 1;

const rnMarkerIds = Object.freeze(['KIT_RN1', 'KIT_RN2', 'KIT_RN3']);

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const cloneJson = value => JSON.parse(JSON.stringify(value));
const finiteDosage = value =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

function dosageOf(molecular, variantId) {
  return finiteDosage(molecular?.dosages?.[variantId]);
}

function classicRoanLayer(molecular, birthComponents) {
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

/**
 * Capture the permanent birth phenotype and the classic roan evidence that
 * later rerenders consume.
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
    layers: {
      classicRoan: classicRoanLayer(molecular, components),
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

/** True when the saved layers have the shape the overlay reads. */
function layersWellFormed({ classicRoan: roan }) {
  return (
    isPlainObject(roan) &&
    typeof roan.present === 'boolean' &&
    typeof roan.expressionBasis === 'string' &&
    Array.isArray(roan.markerEvidence) &&
    typeof roan.unexplainedExpression === 'boolean'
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
  if (!isPlainObject(stored.layers) || !layersWellFormed(stored.layers)) {
    problems.push({ code: 'layersInvalid' });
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

function classicRoanOverlay(layer, birth) {
  const component = birth.components.classicRoan ?? null;
  return {
    channel: 'hairDepigmentation',
    present: layer.present,
    expressionBasis: layer.expressionBasis,
    markerEvidence: [...layer.markerEvidence],
    unexplainedExpression: layer.unexplainedExpression,
    sourceMaskId: layer.birthMaskId,
    cells: cloneJson(component?.cells ?? {}),
  };
}

/** Resolve the overlays while returning the saved birth phenotype unchanged. */
export function resolvePhenotypeFromRecord(record) {
  const birth = cloneJson(record.birth);
  return {
    birth,
    overlays: {
      classicRoan: classicRoanOverlay(record.layers.classicRoan, birth),
    },
  };
}
