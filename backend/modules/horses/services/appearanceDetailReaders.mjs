/**
 * Equoria-8xxnf.44. Read-only contracts for optional appearance detail stored
 * beside the v1 tendency values. These readers intentionally do not choose
 * founder rates, heritabilities, thresholds, or visible names. Missing means
 * unknown. Writers arrive only after population evidence and rollout review.
 */

export const irisBackgroundVersion = 1;
export const coatStructureVersion = 1;
export const facialFurnishingsVersion = 1;
export const longHairDetailVersion = 1;

// Existing pigment owns iris depth. This sibling carries background hue only.
export const irisBackgroundTraits = Object.freeze(['hue']);

/**
 * How light a horse's ordinary eyes may be (Q-DESK-1323, Equoria-yn6py): the
 * inherited hue, and that hue plus the horse's own variation, both stay under
 * the cut. These are the cuts where the eye rules turn amber into green and
 * green into blue-green (appearanceLocalPigmentAnatomy.mjs). Color genes and
 * white markings are decided above the ordinary color and have no limit.
 */
export const irisLimitCuts = Object.freeze({ amber: 1.5, green: 2.5 });

// Separate measurements supported by the coat literature. Bend/wave already
// belongs to the existing hair block, and molecular curl overrides remain in
// the existing hair phenotype resolver.
export const coatStructureTraits = Object.freeze(['bodyLength', 'bodyFineness', 'bodyDensity']);

// Upper-lip and chin fullness may eventually carry weak family resemblance.
// Fine whisker dimensions remain individual detail, never an invented allele.
export const facialFurnishingInheritedTraits = Object.freeze(['upperLipFullness', 'chinFullness']);
export const facialFurnishingResidualTraits = Object.freeze([
  ...facialFurnishingInheritedTraits,
  'whiskerLength',
  'whiskerThickness',
  'whiskerDensity',
]);

// The existing hair block continues to own mane/tail length and density,
// forelock density and feathering. This sibling adds only the missing forelock
// length and one shared inherited feel with permanent regional deviations.
export const longHairDetailInheritedTraits = Object.freeze(['forelockLength', 'longHairFineness']);
export const longHairDetailResidualTraits = Object.freeze([
  'forelockLength',
  'maneFineness',
  'tailFineness',
  'forelockFineness',
]);

const statuses = new Set(['current', 'quarantined']);
const kinds = new Set(['breedSeed', 'inherited']);
const evidenceSources = new Set(['measured', 'qualitative']);
// Iris only: a hue the game chose, for a new horse or one older than the hidden
// records. It is never evidence, so it names no source.
const gameDefaultKinds = new Set(['breedSeed', 'legacySeed']);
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

function isGameDefault(provenance, traits) {
  return (
    gameDefaultKinds.has(provenance.kind) &&
    traits.every(trait => provenance.axes[trait] === 'gameDefault')
  );
}

function provenanceProblems(provenance, status, traits, allowsGameDefault) {
  const knownKind =
    kinds.has(provenance?.kind) || (allowsGameDefault && gameDefaultKinds.has(provenance?.kind));
  if (
    !isPlainObject(provenance) ||
    Object.keys(provenance).length !== 3 ||
    !Object.hasOwn(provenance, 'kind') ||
    !Object.hasOwn(provenance, 'axes') ||
    !Object.hasOwn(provenance, 'sources') ||
    !knownKind ||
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
  if (allowsGameDefault && isGameDefault(provenance, traits)) {
    return sources.length === 0 ? [] : [{ code: 'invalidProvenance' }];
  }
  const valid =
    kinds.has(provenance.kind) &&
    sources.length === traits.length &&
    traits.every(
      trait =>
        evidenceSources.has(provenance.axes[trait]) &&
        typeof provenance.sources[trait] === 'string' &&
        provenance.sources[trait].trim() !== '',
    );
  return valid ? [] : [{ code: 'invalidProvenance' }];
}

/**
 * A limit belongs to a finished block only. There it must be a known word with
 * both values under its cut, and a game default must have one. The sum is added
 * the way the eye rules add it. Called only for an otherwise sound block.
 */
function limitProblems(block, traits, limitCuts) {
  const invalid = [{ code: 'invalidLimit' }];
  if (!Object.hasOwn(block, 'limit')) {
    return block.status === 'current' && isGameDefault(block.provenance, traits) ? invalid : [];
  }
  if (
    block.status !== 'current' ||
    typeof block.limit !== 'string' ||
    !Object.hasOwn(limitCuts, block.limit)
  ) {
    return invalid;
  }
  const cut = limitCuts[block.limit];
  const under = traits.every(
    trait =>
      block.breedingValues[trait] < cut &&
      block.breedingValues[trait] + block.residuals[trait] < cut,
  );
  return under ? [] : invalid;
}

function blockProblems(
  block,
  { versionKey, version, wrongVersionCode, breedingTraits, residualTraits, limitCuts },
) {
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
    ...(limitCuts ? ['limit'] : []),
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
  problems.push(
    ...provenanceProblems(block.provenance, block.status, breedingTraits, Boolean(limitCuts)),
  );
  if (block.status === 'current') {
    problems.push(...traitMapProblems(block.breedingValues, 'breedingValues', breedingTraits));
    problems.push(...traitMapProblems(block.residuals, 'residuals', residualTraits));
  } else if (block.breedingValues !== null || block.residuals !== null) {
    problems.push({ code: 'quarantinedWithValues' });
  }
  if (limitCuts && problems.length === 0) {
    problems.push(...limitProblems(block, breedingTraits, limitCuts));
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
  breedingTraits: irisBackgroundTraits,
  residualTraits: irisBackgroundTraits,
  limitCuts: irisLimitCuts,
};

const coatConfig = {
  versionKey: 'coatStructureVersion',
  version: coatStructureVersion,
  wrongVersionCode: 'wrongCoatStructureVersion',
  breedingTraits: coatStructureTraits,
  residualTraits: coatStructureTraits,
};

const facialConfig = {
  versionKey: 'facialFurnishingsVersion',
  version: facialFurnishingsVersion,
  wrongVersionCode: 'wrongFacialFurnishingsVersion',
  breedingTraits: facialFurnishingInheritedTraits,
  residualTraits: facialFurnishingResidualTraits,
};

const longHairConfig = {
  versionKey: 'longHairDetailVersion',
  version: longHairDetailVersion,
  wrongVersionCode: 'wrongLongHairDetailVersion',
  breedingTraits: longHairDetailInheritedTraits,
  residualTraits: longHairDetailResidualTraits,
};

/** Is the shape valid? A finished block without a limit still is. */
export const readIrisBackgroundBlock = block => readBlock(block, irisConfig);

/**
 * May a horse's eyes come from it? A finished block without a limit may not:
 * nobody knows how light it was allowed to be. Use this one for inheritance,
 * older horses and anything a player sees. Never throws.
 */
export function readStoredIrisBlock(block) {
  const read = readIrisBackgroundBlock(block);
  return read.state === 'current' && !Object.hasOwn(block, 'limit')
    ? { state: 'unreadable', block: null, problems: [{ code: 'limitMissing' }] }
    : read;
}

export const readCoatStructureBlock = block => readBlock(block, coatConfig);
export const readFacialFurnishingsBlock = block => readBlock(block, facialConfig);
export const readLongHairDetailBlock = block => readBlock(block, longHairConfig);
