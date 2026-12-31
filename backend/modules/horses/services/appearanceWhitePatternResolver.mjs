/**
 * appearanceWhitePatternResolver.mjs
 *
 * Genetics slice 5 (Equoria-8xxnf.1): dark, pure white-pattern presence and
 * mask-channel resolver over a stored `current` Horse.appearanceGenome record.
 *
 * Owner rulings enforced:
 *   - q409: record WHICH white patterns are present only — no invented pixel
 *     masks, percentage extents, layering precedence, or player-facing labels.
 *   - q404 / q411 / q440: DARK until explicit cutover. Neither this module nor
 *     appearanceBreedProvenance is imported by any live route, controller,
 *     horse creation, foaling, or horses barrel export.
 *   - q410: appearance-only. Zero health genetics, deafness, MCOA, or risk tags.
 *   - q408 / q322–q327: registry evidence tiers and optional breed-provenance
 *     audit flags ride along as internal metadata without hiding any call.
 *   - Equoria-8xxnf.14: resolveWhitePatternExpression adds the family-specific
 *     expression vectors and permanent component masks. Masks are derived from
 *     the horse's existing developmental seed. Equoria-8xxnf.15 snapshots that
 *     birth realization (Q-DESK-592); exact masks are never inherited.
 *
 * Pure: no database access, never throws.
 */

import { readAppearanceGenomeRecord } from './appearanceGenomeRecord.mjs';
import { getVariant, knownCisHaplotypes } from './appearanceVariantRegistry.mjs';
import {
  evaluateBreedProvenance,
  evaluateHomozygousViability,
  getBreedProvenanceRule,
} from './appearanceBreedProvenance.mjs';
import { isDevelopmentSeed } from './appearanceMarkingGeometry.mjs';
import {
  patternMolecularInput,
  realizePatternExpression,
} from './appearancePatternExpressionModel.mjs';
import { developPatternMasks } from './appearancePatternFamilyFields.mjs';

export const whitePatternResolverVersion = 1;

/** White-pattern families tracked as dark presence channels (q409). */
export const whitePatternFamilies = Object.freeze([
  'dominantWhite',
  'tobiano',
  'sabino1',
  'classicRoan',
  'splash',
  'frameOvero',
  'edenWhite',
  'leopardComplex',
  'patternOne',
  'brindle',
]);

const familyByPhenotypeModel = Object.freeze({
  kitWhiteSpotting: 'dominantWhite',
  kitTobiano: 'tobiano',
  kitSabino1: 'sabino1',
  kitClassicRoan: 'classicRoan',
  splashWhite: 'splash',
  ednrbFrame: 'frameOvero',
  hps5EdenWhite: 'edenWhite',
  brindle1Mbtps2: 'brindle',
});

const familyByGene = Object.freeze({
  TRPM1: 'leopardComplex',
  RFWD3: 'patternOne',
});

const legacyLocusToFamily = Object.freeze({
  W_DominantWhite: 'dominantWhite',
  TO_Tobiano: 'tobiano',
  SB1_Sabino1: 'sabino1',
  Rn_Roan: 'classicRoan',
  SW_SplashWhite: 'splash',
  O_FrameOvero: 'frameOvero',
  EDXW: 'edenWhite',
  LP_LeopardComplex: 'leopardComplex',
  PATN1_Pattern1: 'patternOne',
  BR1_Brindle1: 'brindle',
});

const unreadableReasons = new Set(['malformedPair', 'unmappableWithoutGuessing']);

/**
 * Map a variantId to its white-pattern family, or null for non-white loci
 * (base pigment, dilutions, gray).
 *
 * @param {string} variantId
 * @returns {string|null}
 */
export function whitePatternFamilyForVariant(variantId) {
  const entry = getVariant(variantId);
  if (!entry) {
    return null;
  }
  if (Object.hasOwn(familyByGene, entry.gene)) {
    return familyByGene[entry.gene];
  }
  return Object.hasOwn(familyByPhenotypeModel, entry.phenotypeModelId)
    ? familyByPhenotypeModel[entry.phenotypeModelId]
    : null;
}

/** Collect every variant dosage across phased copies, unphased calls, and unplaced calls. */
function collectDosages(genome) {
  const dosages = new Map();
  const add = (variantId, n) => dosages.set(variantId, (dosages.get(variantId) ?? 0) + n);
  for (const chromosome of Object.values(genome.chromosomes)) {
    for (const copy of chromosome.copies) {
      for (const call of copy.phasedVariants) {
        add(call.variantId, 1);
      }
    }
    for (const call of chromosome.unphasedCalls) {
      add(call.variantId, call.dosage);
    }
  }
  for (const call of genome.unplacedCalls) {
    add(call.variantId, call.dosage);
  }
  return dosages;
}

/**
 * Detect known cis white-pattern haplotypes (W17, W20+W22, W32+W35, W35+W37)
 * sitting together on a single phased chromosome copy.
 */
function detectPhasedHaplotypes(genome) {
  const found = [];
  for (const [haplotypeId, hap] of Object.entries(knownCisHaplotypes)) {
    const chromosome = genome.chromosomes[hap.chromosome];
    if (!chromosome) {
      continue;
    }
    let copyCount = 0;
    for (const copy of chromosome.copies) {
      const ids = new Set(copy.phasedVariants.map(call => call.variantId));
      if (hap.variantIds.every(id => ids.has(id))) {
        copyCount += 1;
      }
    }
    if (copyCount > 0) {
      found.push({
        haplotypeId,
        chromosome: hap.chromosome,
        variantIds: [...hap.variantIds],
        copies: copyCount,
      });
    }
  }
  found.sort((a, b) => a.haplotypeId.localeCompare(b.haplotypeId, 'en'));
  return found;
}

/** Identify white-pattern families left unresolved by unreadable legacy tokens. */
function unresolvedWhitePatternFamilies(genome) {
  const unresolved = new Set();
  for (const { legacyLocus, reason } of genome.legacyRawValues) {
    if (unreadableReasons.has(reason) && Object.hasOwn(legacyLocusToFamily, legacyLocus)) {
      unresolved.add(legacyLocusToFamily[legacyLocus]);
    }
  }
  for (const { legacyLocus, reason } of genome.legacyObservations) {
    if (unreadableReasons.has(reason) && Object.hasOwn(legacyLocusToFamily, legacyLocus)) {
      unresolved.add(legacyLocusToFamily[legacyLocus]);
    }
  }
  return [...unresolved].sort();
}

/**
 * Detect unphased co-occurrence of all members of a known cis haplotype on an
 * unresolved chromosome (e.g. legacy-converted W17/w or W35/W37) WITHOUT
 * inventing cis phase in `detectedHaplotypes`.
 */
function detectUnphasedHaplotypeCoOccurrences(genome, dosages, phasedIds) {
  const coOccurring = [];
  for (const [haplotypeId, hap] of Object.entries(knownCisHaplotypes)) {
    if (phasedIds.has(haplotypeId)) {
      continue;
    }
    const chromosome = genome.chromosomes[hap.chromosome];
    if (!chromosome || chromosome.phaseResolution === 'RESOLVED') {
      continue;
    }
    if (hap.variantIds.every(id => (dosages.get(id) ?? 0) > 0)) {
      coOccurring.push({ haplotypeId, variantIds: [...hap.variantIds] });
    }
  }
  return coOccurring;
}

/**
 * Audit optional breed provenance for carried provenance-governed or
 * white-pattern variants/haplotypes (Snowdrop, Sunshine, Mushroom, W1–W39,
 * SW1–SW10). Suppresses duplicate member entries already covered by a phased
 * or unphased co-occurring haplotype, and omits unrestricted non-white calls.
 */
function evaluateCarriedProvenance(genome, dosages, detectedHaplotypes, breedName) {
  if (typeof breedName !== 'string' || !breedName.trim()) {
    return null;
  }
  const phasedIds = new Set(detectedHaplotypes.map(h => h.haplotypeId));
  const unphasedHaplotypes = detectUnphasedHaplotypeCoOccurrences(genome, dosages, phasedIds);
  const coveredMembers = new Set([
    ...detectedHaplotypes.flatMap(h => h.variantIds),
    ...unphasedHaplotypes.flatMap(h => h.variantIds),
  ]);

  const auditEntries = [];
  for (const h of detectedHaplotypes) {
    auditEntries.push({
      unitId: h.haplotypeId,
      phaseState: 'resolved',
      ...evaluateBreedProvenance(h.haplotypeId, breedName),
    });
  }
  for (const h of unphasedHaplotypes) {
    auditEntries.push({
      unitId: h.haplotypeId,
      phaseState: 'unresolvedCoOccurrence',
      ...evaluateBreedProvenance(h.haplotypeId, breedName),
    });
  }
  for (const id of dosages.keys()) {
    if (coveredMembers.has(id)) {
      continue;
    }
    const entry = getVariant(id);
    if (!entry || entry.isSentinel) {
      continue;
    }
    const isWhite = whitePatternFamilyForVariant(id) !== null;
    const hasRule = getBreedProvenanceRule(id) !== null;
    if (!isWhite && !hasRule) {
      continue;
    }
    auditEntries.push({
      unitId: id,
      phaseState: 'individual',
      ...evaluateBreedProvenance(id, breedName),
    });
  }

  auditEntries.sort((a, b) => a.unitId.localeCompare(b.unitId, 'en'));
  return auditEntries;
}

function resolvePresence(record, breedName) {
  const { genome } = record;
  const dosages = collectDosages(genome);
  const detectedHaplotypes = detectPhasedHaplotypes(genome);
  const unresolvedFamilies = unresolvedWhitePatternFamilies(genome);

  const families = Object.fromEntries(
    whitePatternFamilies.map(family => [
      family,
      {
        present: false,
        totalCopies: 0,
        variants: [],
        haplotypes: [],
        hasLegacySentinel: false,
      },
    ]),
  );

  for (const [variantId, copies] of dosages) {
    const family = whitePatternFamilyForVariant(variantId);
    if (!family || !Object.hasOwn(families, family)) {
      continue;
    }
    const entry = getVariant(variantId);
    const bucket = families[family];
    bucket.present = true;
    bucket.totalCopies += copies;
    if (entry.isSentinel) {
      bucket.hasLegacySentinel = true;
    }
    bucket.variants.push({
      variantId,
      copies,
      evidenceTier: entry.evidence.tier,
      populationScope: entry.evidence.populationScope,
      isLegacySentinel: entry.isSentinel,
      homozygousViability: evaluateHomozygousViability(variantId).homozygousStatus,
    });
  }

  for (const bucket of Object.values(families)) {
    bucket.variants.sort((a, b) => a.variantId.localeCompare(b.variantId, 'en'));
  }

  for (const hap of detectedHaplotypes) {
    const family = whitePatternFamilyForVariant(hap.variantIds[0]);
    if (family && Object.hasOwn(families, family)) {
      families[family].haplotypes.push(hap);
    }
  }

  const presentFamilies = whitePatternFamilies.filter(family => families[family].present);
  const dominantWhiteIds = families.dominantWhite.variants.map(v => v.variantId);
  const dominantWhiteEnhancerOnly =
    families.dominantWhite.present &&
    dominantWhiteIds.length === 1 &&
    dominantWhiteIds[0] === 'KIT_W20';

  const crypticPatterns = [];
  if (families.patternOne.present && !families.leopardComplex.present) {
    crypticPatterns.push('patternOneWithoutLeopardComplex');
  }

  return {
    resolverVersion: whitePatternResolverVersion,
    recordVersion: record.recordVersion,
    sourceFingerprint: record.sourceFingerprint,
    hasAnyWhitePattern: presentFamilies.length > 0,
    presentFamilies,
    unresolvedFamilies,
    dominantWhiteEnhancerOnly,
    crypticPatterns,
    families,
    detectedHaplotypes,
    breedProvenanceAudit: evaluateCarriedProvenance(genome, dosages, detectedHaplotypes, breedName),
  };
}

/**
 * Resolve dark white-pattern presence from a stored Horse.appearanceGenome.
 * Rejects any record that is not `current` (stale, missing, invalid).
 * Never throws; never touches live colorGenotype or phenotype.
 *
 * @param {unknown} stored - Horse.appearanceGenome
 * @param {{ colorGenotype: unknown, sex: unknown }} source
 * @param {{ breedName?: string } | null} [options]
 * @returns {{ status: 'resolved', maskPresence: object, record: object }
 *   | { status: 'rejected', reason: string, problems: object[] }}
 */
export function resolveWhitePatternPresence(stored, source, options = {}) {
  try {
    const breedName = options?.breedName;
    const read = readAppearanceGenomeRecord(stored, source ?? {});
    if (read.state !== 'current') {
      return { status: 'rejected', reason: read.state, problems: read.problems };
    }
    return {
      status: 'resolved',
      maskPresence: resolvePresence(read.record, breedName),
      record: read.record,
    };
  } catch (error) {
    return {
      status: 'rejected',
      reason: 'whitePatternResolverFailed',
      problems: [{ code: 'whitePatternResolverFailed', message: String(error?.message ?? error) }],
    };
  }
}

/**
 * Resolve the dark family-specific expression vectors, permanent component
 * masks, combined masks and local anatomy of a stored Horse.appearanceGenome
 * (Equoria-8xxnf.14, master spec §§8.1-8.7, 9). Needs the horse's permanent
 * developmental seed; reads but never writes the record. Never throws.
 *
 * @param {unknown} stored - Horse.appearanceGenome
 * @param {{ colorGenotype: unknown, sex: unknown }} source
 * @param {{ developmentSeed?: string, expressionGenome?: object|null,
 *   ordinaryWhiteMasks?: object|null, breedName?: string } | null} [options]
 */
export function resolveWhitePatternExpression(stored, source, options = {}) {
  try {
    const seed = options?.developmentSeed;
    if (!isDevelopmentSeed(seed)) {
      return {
        status: 'rejected',
        reason: 'developmentSeedMissing',
        problems: [{ code: 'developmentSeedMissing' }],
      };
    }
    const presence = resolveWhitePatternPresence(stored, source, options);
    if (presence.status !== 'resolved') {
      return presence;
    }
    const molecular = patternMolecularInput(presence.record.genome);
    const expression = realizePatternExpression({
      molecular,
      expressionGenome: options.expressionGenome ?? null,
      seed,
      ordinaryWhiteDrawn: Boolean(options.ordinaryWhiteMasks),
    });
    const masks = developPatternMasks({
      seed,
      expression,
      ordinaryWhiteMasks: options.ordinaryWhiteMasks ?? null,
    });
    return { status: 'resolved', maskPresence: presence.maskPresence, expression, ...masks };
  } catch (error) {
    return {
      status: 'rejected',
      reason: 'whitePatternExpressionFailed',
      problems: [
        { code: 'whitePatternExpressionFailed', message: String(error?.message ?? error) },
      ],
    };
  }
}
