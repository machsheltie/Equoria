/**
 * appearanceAssayRegistry.mjs
 *
 * Equoria-8xxnf.10 (genetics master spec §2, §16, §18.2): dated provider and
 * assay availability registry kept strictly separate from biological variant
 * records (appearanceVariantRegistry.mjs).
 *
 * Rules enforced:
 *   - Biological variant records never carry permanent commercial availability.
 *   - New player-facing disclosures require a currently effective, dated
 *     provider claim whose target is eligible (never research-only, disputed,
 *     sentinel, candidate-tier, discontinued, undated or unknown availability).
 *   - Only a tier-A target (variant isCausalAllele) is reported as a causal
 *     mutation; B-tier targets are direct calls without a causal claim, and
 *     candidate-tier targets are never established commercial results
 *     (master spec §18.4).
 *   - Linked-marker assays (KIT_RN1/RN2/RN3, RFWD3_PATN1) always carry
 *     disclosureClass 'linkedMarker' and claimsCausalMutation false.
 *   - A population-scoped assay fails closed: no population, no disclosure.
 *   - Every check fails closed (Equoria-8xxnf.25): no asOfDate, no disclosure
 *     (never judged as of an assumed date); an assay with no recorded build is
 *     checked against its target's mapped builds, and refused when there is
 *     none; a catalog targetKind that contradicts the variant registry's
 *     marker status is refused. The verification-age window waits on an owner
 *     ruling, so lastVerified age is not yet bounded.
 *   - Archived historical results retain their original assayId/assayVersion
 *     even after an assay is discontinued or superseded.
 *   - Appearance-only (q410): zero health genetics, disease risk, or vet hooks.
 *   - Dark until cutover (q404 / q440): never imported by live routes or barrel.
 *
 * Every function takes an optional `registry` (from createAssayRegistry) so
 * tests can exercise gate branches the real catalog has no entry for, without
 * putting invented entries into the catalog.
 */

import { getVariant } from './appearanceVariantRegistry.mjs';
import { validateAppearanceGenome } from './appearanceGenome.mjs';
import {
  buildAssayEntry,
  rawAssayEntries,
  rawProviderAssayObservations,
} from './appearanceAssayData.mjs';

export { buildAssayEntry };

export const assayRegistryVersion = 3;

const allowedCallKindsByTargetKind = Object.freeze({
  directVariant: new Set(['SNV', 'INDEL', 'INSERTION']),
  structuralVariant: new Set(['INVERSION', 'INDEL', 'INSERTION']),
  linkedMarker: new Set(['haplotypeMarker', 'SNV']),
  copyNumber: new Set(['CNV']),
});

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/**
 * Index and deep-freeze a list of AssayRegistryEntry records. Rejects blank
 * and duplicate assayIds.
 *
 * @param {Array<object>} entries
 * @returns {Readonly<Record<string, object>>}
 */
export function createAssayRegistry(entries) {
  const indexed = {};
  for (const entry of entries) {
    if (!entry || typeof entry.assayId !== 'string' || entry.assayId.trim() === '') {
      throw new Error('createAssayRegistry: each entry must carry a non-empty assayId');
    }
    if (Object.hasOwn(indexed, entry.assayId)) {
      throw new Error(`createAssayRegistry: duplicate assayId ${entry.assayId}`);
    }
    indexed[entry.assayId] = JSON.parse(JSON.stringify(entry));
  }
  return deepFreeze(indexed);
}

export const assayRegistry = createAssayRegistry(rawAssayEntries);

/** Primary source observations; not entries in the disclosure gate. */
export const providerAssayObservations = deepFreeze(rawProviderAssayObservations);

/** List dated provider observations without treating a listing as eligibility. */
export function listProviderAssayObservationsForTarget(targetId) {
  return typeof targetId === 'string'
    ? providerAssayObservations.filter(observation => observation.targetIds.includes(targetId))
    : [];
}

/**
 * Retrieve a frozen AssayRegistryEntry by assayId, or null when unknown.
 *
 * @param {string} assayId
 * @param {{ registry?: Record<string, object> }} [options]
 * @returns {object|null}
 */
export function getAssay(assayId, { registry = assayRegistry } = {}) {
  return typeof assayId === 'string' && Object.hasOwn(registry, assayId) ? registry[assayId] : null;
}

/**
 * List every assay entry targeting a given variant or marker haplotype ID.
 *
 * @param {string} targetId
 * @param {{ registry?: Record<string, object> }} [options]
 * @returns {Array<object>}
 */
export function listAssaysForTarget(targetId, { registry = assayRegistry } = {}) {
  if (typeof targetId !== 'string') {
    return [];
  }
  return Object.values(registry).filter(entry => entry.targetId === targetId);
}

/**
 * Whether an archived historical result may preserve its recorded assayId/version.
 * Discontinued and expired assays remain valid historical identifiers even though
 * they cannot be selected for new commercial disclosures (§18.2).
 *
 * @param {string} assayId
 * @param {{ registry?: Record<string, object> }} [options]
 * @returns {boolean}
 */
export function canPreserveArchivedAssay(assayId, { registry = assayRegistry } = {}) {
  return getAssay(assayId, { registry }) !== null;
}

/**
 * A diagnostic label for a value read from a stored call or a registry entry.
 * Never coerces the value: a string, number, boolean, bigint, null or
 * undefined is printed, anything else is named by its kind only, so a value
 * that cannot become a string (toString null, a throwing toString or
 * Symbol.toPrimitive, a Symbol, a null-prototype object) never throws.
 *
 * @param {unknown} value
 * @returns {string}
 */
function describeValue(value) {
  switch (typeof value) {
    case 'string':
      return value;
    case 'number':
    case 'boolean':
    case 'bigint':
    case 'undefined':
      return String(value);
    case 'symbol':
      return 'a symbol';
    case 'function':
      return 'a function';
    default:
      if (value === null) {
        return 'null';
      }
      return Array.isArray(value) ? 'an array' : 'an object';
  }
}

function normalizeName(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isIsoDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** Tiers whose records may never be offered as an established commercial result (§18.4). */
const nonCommercialTiers = new Set(['cCandidate', 'qQuantitativeOrUnresolved', 'xGameplayOnly']);

const linkedAssociationKinds = new Set(['linkedMarker', 'linkedHaplotypeMarker']);

/**
 * Whether the variant registry records a target as a linked marker rather
 * than a direct variant. Any marker signal on the record counts.
 *
 * @param {object} target
 * @returns {boolean}
 */
function isRegistryMarker(target) {
  return (
    linkedAssociationKinds.has(target.associationKind) ||
    target.evidence?.detectionBasis === 'linkedMarkerAssayPossible' ||
    target.callKind === 'haplotypeMarker'
  );
}

/**
 * Whether the catalog's direct-vs-marker status for an assay contradicts the
 * variant registry's record of its target (Equoria-8xxnf.25). An unknown
 * target is left to the target checks.
 *
 * @param {object} assay
 * @param {object|null} target
 * @returns {boolean}
 */
function targetKindConflicts(assay, target) {
  if (!target) {
    return false;
  }
  return (assay.targetKind === 'linkedMarker') !== isRegistryMarker(target);
}

/**
 * The builds a call for this assay may be reported on: the assay's recorded
 * assembly, or when the provider's build is unknown, every real build the
 * target is mapped on (Equoria-8xxnf.25). Empty when neither names a build.
 *
 * @param {object} assay
 * @returns {Set<string>}
 */
function acceptedAssemblies(assay) {
  if (assay.reportedAssembly) {
    return new Set([assay.reportedAssembly]);
  }
  const target = getVariant(assay.targetId);
  return new Set(
    (target?.mappings ?? [])
      .map(mapping => mapping.assembly)
      .filter(
        assembly => typeof assembly === 'string' && assembly !== '' && assembly !== 'UNMAPPED',
      ),
  );
}

/**
 * Evaluate whether an assay may be used for a new commercial disclosure on a
 * given date and population (§18.2). Never throws. A population-scoped assay
 * with no population given is refused (fails closed), and so is a call with
 * no asOfDate: the gate never judges as of an assumed date.
 *
 * @param {string} assayId
 * @param {{ asOfDate: string, population?: string, registry?: Record<string, object> }} [options]
 */
export function evaluateAssayForDisclosure(
  assayId,
  { asOfDate, population, registry = assayRegistry } = {},
) {
  const assay = getAssay(assayId, { registry });
  const deny = reason => ({
    eligible: false,
    reason,
    disclosureClass: 'none',
    resultLabelKind: null,
    claimsCausalMutation: false,
  });

  if (!assay) {
    return deny('unknownAssay');
  }
  if (asOfDate === undefined || asOfDate === null) {
    return deny('asOfDateRequired');
  }
  if (!isIsoDate(asOfDate)) {
    return deny('invalidAsOfDate');
  }
  if (assay.availability === 'discontinued') {
    return deny('assayDiscontinued');
  }
  if (assay.availability === 'unknown') {
    return deny('availabilityUnknown');
  }
  if (assay.availability === 'researchOnly') {
    return deny('researchOnlyAssay');
  }
  if (assay.availability !== 'available' && assay.availability !== 'limited') {
    return deny('availabilityUnknown');
  }
  if (!isIsoDate(assay.lastVerified) || !isIsoDate(assay.effectiveFrom)) {
    return deny('providerClaimUndated');
  }
  if (asOfDate < assay.effectiveFrom) {
    return deny('assayNotYetEffective');
  }
  if (assay.effectiveUntil !== null && asOfDate > assay.effectiveUntil) {
    return deny('assayExpired');
  }

  const target = getVariant(assay.targetId);
  if (
    !target ||
    target.isSentinel ||
    target.foundationGeneration === 'researchOnly' ||
    target.foundationGeneration === 'disabled'
  ) {
    return deny('targetNotEligibleForCommercialDisclosure');
  }
  // The catalog's marker status must agree with the variant registry, so a
  // mistyped catalog entry never shows a marker as a direct call or the reverse.
  if (targetKindConflicts(assay, target)) {
    return deny('assayTargetKindMismatch');
  }

  const isLinked = assay.targetKind === 'linkedMarker';
  // A linked marker is disclosed as an associated haplotype (spec §16 class 2),
  // so its candidate tier is expected; a candidate direct call is not offered.
  if (!isLinked && nonCommercialTiers.has(target.evidence.tier)) {
    return deny('candidateTargetNotEstablished');
  }

  if (assay.supportedPopulations.length > 0) {
    if (normalizeName(population) === '') {
      return deny('populationRequired');
    }
    const allowed = new Set(assay.supportedPopulations.map(normalizeName));
    if (!allowed.has(normalizeName(population))) {
      return deny('unsupportedPopulation');
    }
  }

  return {
    eligible: true,
    reason: null,
    disclosureClass: isLinked ? 'linkedMarker' : 'testedDnaVariant',
    resultLabelKind: isLinked ? 'associatedMarkerHaplotype' : 'directMolecularCall',
    claimsCausalMutation: !isLinked && target.isCausalAllele === true,
  };
}

/**
 * Validate a MolecularVariantCall against its linked AssayRegistryEntry,
 * checking target match, reported assembly (or the target's mapped builds
 * when the assay records none), catalog-vs-registry marker status, callKind
 * compatibility, and effective-date eligibility (with allowHistorical for
 * archived results). A new call needs asOfDate; an archived one does not.
 *
 * @param {object} call
 * @param {{ asOfDate?: string, population?: string, allowHistorical?: boolean,
 *   registry?: Record<string, object> }} [options]
 * @returns {{ valid: boolean, errors: Array<{ code: string, detail?: string }> }}
 */
export function validateAssayCallLinkage(
  call,
  { asOfDate, population, allowHistorical = false, registry = assayRegistry } = {},
) {
  const errors = [];
  if (
    !call ||
    typeof call !== 'object' ||
    typeof call.assayId !== 'string' ||
    call.assayId.trim() === ''
  ) {
    return {
      valid: false,
      errors: [{ code: 'missingAssayId', detail: 'call.assayId must be a non-blank string' }],
    };
  }
  const assay = getAssay(call.assayId, { registry });
  if (!assay) {
    return {
      valid: false,
      errors: [{ code: 'unknownAssay', detail: `Unknown assayId ${describeValue(call.assayId)}` }],
    };
  }
  if (call.variantId !== assay.targetId) {
    errors.push({
      code: 'assayTargetMismatch',
      detail: `Assay ${describeValue(assay.assayId)} targets ${describeValue(assay.targetId)}, got ${describeValue(call.variantId)}`,
    });
  }
  // A missing provider build never skips the check: it falls back to the
  // target's mapped builds, and refuses when neither names one.
  const assemblies = acceptedAssemblies(assay);
  if (assemblies.size === 0) {
    errors.push({
      code: 'assayAssemblyUnknown',
      detail: `Assay ${describeValue(assay.assayId)} records no assembly and ${describeValue(assay.targetId)} has no mapped build`,
    });
  } else if (!assemblies.has(call.assembly)) {
    errors.push({
      code: 'assayAssemblyMismatch',
      detail: `Assay ${describeValue(assay.assayId)} accepts ${[...assemblies].map(describeValue).join(' or ')}, got ${describeValue(call.assembly)}`,
    });
  }
  if (targetKindConflicts(assay, getVariant(assay.targetId))) {
    errors.push({
      code: 'assayTargetKindMismatch',
      detail: `Assay ${describeValue(assay.assayId)} lists ${describeValue(assay.targetKind)}, but the variant registry disagrees for ${describeValue(assay.targetId)}`,
    });
  }
  const allowedKinds = allowedCallKindsByTargetKind[assay.targetKind];
  if (allowedKinds && !allowedKinds.has(call.callKind)) {
    errors.push({
      code: 'assayCallKindMismatch',
      detail: `Assay ${describeValue(assay.assayId)} (${describeValue(assay.targetKind)}) does not match callKind ${describeValue(call.callKind)}`,
    });
  }
  if (!allowHistorical) {
    const disclosure = evaluateAssayForDisclosure(assay.assayId, {
      asOfDate,
      population,
      registry,
    });
    if (!disclosure.eligible && !errors.some(error => error.code === disclosure.reason)) {
      errors.push({
        code: disclosure.reason,
        detail: `Assay ${describeValue(assay.assayId)} not eligible: ${disclosure.reason}`,
      });
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Validate an entire appearance genome together with assay-registry linkage
 * for every call that carries an assayId. Keeps appearanceGenome.mjs free of
 * assay imports while enforcing full call-assay integrity.
 *
 * @param {object} genome
 * @param {{ asOfDate?: string, population?: string, allowHistorical?: boolean,
 *   registry?: Record<string, object> }} [options]
 * @returns {{ valid: boolean, errors: Array<{ code: string, path?: string, detail?: string }> }}
 */
export function validateGenomeAssays(genome, options = {}) {
  const base = validateAppearanceGenome(genome);
  const errors = [...base.errors];
  if (!genome || typeof genome !== 'object') {
    return { valid: false, errors };
  }
  const checkCall = (call, path) => {
    if (call && Object.hasOwn(call, 'assayId')) {
      for (const err of validateAssayCallLinkage(call, options).errors) {
        errors.push({ ...err, path });
      }
    }
  };
  // Stored genomes may be malformed JSON. The genome validator above already
  // reports a list of the wrong type, so its contents are simply not walked:
  // this never throws, and the other lists are still linkage-checked.
  const listAt = value => (Array.isArray(value) ? value : []);
  if (genome.chromosomes && typeof genome.chromosomes === 'object') {
    for (const [chrId, chr] of Object.entries(genome.chromosomes)) {
      listAt(chr?.copies).forEach((copy, ci) =>
        listAt(copy?.phasedVariants).forEach((call, vi) =>
          checkCall(call, `chromosomes.${chrId}.copies[${ci}].phasedVariants[${vi}]`),
        ),
      );
      listAt(chr?.unphasedCalls).forEach((call, vi) =>
        checkCall(call, `chromosomes.${chrId}.unphasedCalls[${vi}]`),
      );
    }
  }
  listAt(genome.unplacedCalls).forEach((call, vi) => checkCall(call, `unplacedCalls[${vi}]`));
  return { valid: errors.length === 0, errors };
}
