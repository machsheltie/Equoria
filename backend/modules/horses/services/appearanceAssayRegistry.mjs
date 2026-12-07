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
import { assayCutoffDate, buildAssayEntry, rawAssayEntries } from './appearanceAssayData.mjs';

export { buildAssayEntry };

export const assayRegistryVersion = 2;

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

function normalizeName(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isIsoDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** Tiers whose records may never be offered as an established commercial result (§18.4). */
const nonCommercialTiers = new Set(['cCandidate', 'qQuantitativeOrUnresolved', 'xGameplayOnly']);

/**
 * Evaluate whether an assay may be used for a new commercial disclosure on a
 * given date and population (§18.2). Never throws. A population-scoped assay
 * with no population given is refused (fails closed).
 *
 * @param {string} assayId
 * @param {{ asOfDate?: string, population?: string, registry?: Record<string, object> }} [options]
 */
export function evaluateAssayForDisclosure(
  assayId,
  { asOfDate = assayCutoffDate, population, registry = assayRegistry } = {},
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
 * checking target match, reported assembly, callKind compatibility, and
 * effective-date eligibility (with allowHistorical for archived results).
 *
 * @param {object} call
 * @param {{ asOfDate?: string, population?: string, allowHistorical?: boolean,
 *   registry?: Record<string, object> }} [options]
 * @returns {{ valid: boolean, errors: Array<{ code: string, detail?: string }> }}
 */
export function validateAssayCallLinkage(
  call,
  {
    asOfDate = assayCutoffDate,
    population,
    allowHistorical = false,
    registry = assayRegistry,
  } = {},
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
      errors: [{ code: 'unknownAssay', detail: `Unknown assayId ${call.assayId}` }],
    };
  }
  if (call.variantId !== assay.targetId) {
    errors.push({
      code: 'assayTargetMismatch',
      detail: `Assay ${assay.assayId} targets ${assay.targetId}, got ${call.variantId}`,
    });
  }
  if (assay.reportedAssembly && call.assembly !== assay.reportedAssembly) {
    errors.push({
      code: 'assayAssemblyMismatch',
      detail: `Assay ${assay.assayId} reports ${assay.reportedAssembly}, got ${call.assembly}`,
    });
  }
  const allowedKinds = allowedCallKindsByTargetKind[assay.targetKind];
  if (allowedKinds && !allowedKinds.has(call.callKind)) {
    errors.push({
      code: 'assayCallKindMismatch',
      detail: `Assay ${assay.assayId} (${assay.targetKind}) does not match callKind ${call.callKind}`,
    });
  }
  if (!allowHistorical) {
    const disclosure = evaluateAssayForDisclosure(assay.assayId, {
      asOfDate,
      population,
      registry,
    });
    if (!disclosure.eligible) {
      errors.push({
        code: disclosure.reason,
        detail: `Assay ${assay.assayId} not eligible: ${disclosure.reason}`,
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
  if (genome.chromosomes && typeof genome.chromosomes === 'object') {
    for (const [chrId, chr] of Object.entries(genome.chromosomes)) {
      (chr?.copies ?? []).forEach((copy, ci) =>
        (copy?.phasedVariants ?? []).forEach((call, vi) =>
          checkCall(call, `chromosomes.${chrId}.copies[${ci}].phasedVariants[${vi}]`),
        ),
      );
      (chr?.unphasedCalls ?? []).forEach((call, vi) =>
        checkCall(call, `chromosomes.${chrId}.unphasedCalls[${vi}]`),
      );
    }
  }
  (genome.unplacedCalls ?? []).forEach((call, vi) => checkCall(call, `unplacedCalls[${vi}]`));
  return { valid: errors.length === 0, errors };
}
