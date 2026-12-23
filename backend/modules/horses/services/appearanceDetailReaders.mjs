/**
 * Equoria-8xxnf.44. Read-only contracts for optional appearance detail stored
 * beside the v1 tendency values. These readers intentionally do not choose
 * founder rates, heritabilities, thresholds, or visible names. Missing means
 * unknown. Writers arrive only after population evidence and rollout review.
 */

export const irisBackgroundVersion = 1;
export const coatStructureVersion = 1;

// Existing pigment owns iris depth. This sibling carries background hue only.
export const irisBackgroundTraits = Object.freeze(['hue']);

// Separate measurements supported by the coat literature. Bend/wave already
// belongs to the existing hair block, and molecular curl overrides remain in
// the existing hair phenotype resolver.
export const coatStructureTraits = Object.freeze(['bodyLength', 'bodyFineness', 'bodyDensity']);

const statuses = new Set(['current', 'quarantined']);
const kinds = new Set(['breedSeed', 'inherited']);
const evidenceSources = new Set(['measured', 'qualitative']);
const latentBound = 8;

const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function traitMapProblems(map, field, traits) {
  if (!isPlainObject(map)) {
    return [{ code: 'notAnObject', field }];
  }
  const valid =
    Object.keys(map).length === traits.length &&
    traits.every(
      trait =>
        Object.hasOwn(map, trait) &&
        Number.isFinite(map[trait]) &&
        Math.abs(map[trait]) <= latentBound,
    );
  return valid ? [] : [{ code: 'invalidTraitMap', field }];
}

function provenanceProblems(provenance, status, traits) {
  if (
    !isPlainObject(provenance) ||
    Object.keys(provenance).length !== 3 ||
    !Object.hasOwn(provenance, 'kind') ||
    !Object.hasOwn(provenance, 'axes') ||
    !Object.hasOwn(provenance, 'sources') ||
    !kinds.has(provenance.kind) ||
    !isPlainObject(provenance.axes) ||
    !isPlainObject(provenance.sources)
  ) {
    return [{ code: 'invalidProvenance' }];
  }
  const axes = Object.keys(provenance.axes);
  const sources = Object.keys(provenance.sources);
  if (status === 'quarantined') {
    return axes.length === 0 && sources.length === 0 ? [] : [{ code: 'invalidProvenance' }];
  }
  if (
    axes.length !== traits.length ||
    !traits.every(trait => Object.hasOwn(provenance.axes, trait))
  ) {
    return [{ code: 'invalidProvenance' }];
  }
  if (provenance.kind === 'inherited') {
    const valid =
      sources.length === 0 && traits.every(trait => provenance.axes[trait] === 'inherited');
    return valid ? [] : [{ code: 'invalidProvenance' }];
  }
  const valid =
    sources.length === traits.length &&
    traits.every(
      trait =>
        evidenceSources.has(provenance.axes[trait]) &&
        typeof provenance.sources[trait] === 'string' &&
        provenance.sources[trait].trim() !== '',
    );
  return valid ? [] : [{ code: 'invalidProvenance' }];
}

function blockProblems(block, { versionKey, version, wrongVersionCode, traits }) {
  if (!isPlainObject(block)) {
    return [{ code: 'notAnObject' }];
  }
  const allowedKeys = new Set([
    versionKey,
    'status',
    'breedingValues',
    'residuals',
    'provenance',
    'problems',
  ]);
  const problems = [];
  if (Object.keys(block).some(key => !allowedKeys.has(key))) {
    problems.push({ code: 'unexpectedKey' });
  }
  if (block[versionKey] !== version) {
    problems.push({ code: wrongVersionCode });
  }
  if (!statuses.has(block.status)) {
    problems.push({ code: 'unknownStatus' });
  }
  if (!Array.isArray(block.problems)) {
    problems.push({ code: 'notAList', field: 'problems' });
  }
  problems.push(...provenanceProblems(block.provenance, block.status, traits));
  if (block.status === 'current') {
    problems.push(...traitMapProblems(block.breedingValues, 'breedingValues', traits));
    problems.push(...traitMapProblems(block.residuals, 'residuals', traits));
  } else if (block.breedingValues !== null || block.residuals !== null) {
    problems.push({ code: 'quarantinedWithValues' });
  }
  return problems;
}

function readBlock(block, config) {
  if (block === null || block === undefined) {
    return { state: 'missing', block: null, problems: [] };
  }
  const problems = blockProblems(block, config);
  if (problems.length > 0) {
    return { state: 'unreadable', block: null, problems };
  }
  return { state: block.status, block, problems: [] };
}

const irisConfig = {
  versionKey: 'irisBackgroundVersion',
  version: irisBackgroundVersion,
  wrongVersionCode: 'wrongIrisBackgroundVersion',
  traits: irisBackgroundTraits,
};

const coatConfig = {
  versionKey: 'coatStructureVersion',
  version: coatStructureVersion,
  wrongVersionCode: 'wrongCoatStructureVersion',
  traits: coatStructureTraits,
};

export const irisBackgroundBlockProblems = block => blockProblems(block, irisConfig);
export const coatStructureBlockProblems = block => blockProblems(block, coatConfig);
export const readIrisBackgroundBlock = block => readBlock(block, irisConfig);
export const readCoatStructureBlock = block => readBlock(block, coatConfig);
