/**
 * appearanceAssayAndResearchWatch.test.mjs
 *
 * Equoria-8xxnf.10: tests for the dated assay availability registry (§18.2),
 * research-watch registry (§18.3), and owner-excluded fatal disease biological
 * reference records (q410 / q394).
 *
 * Real code, pure data + pure functions, zero mocks.
 */

import { describe, it, expect } from '@jest/globals';
import {
  assayRegistryVersion,
  assayRegistry,
  getAssay,
  listAssaysForTarget,
  evaluateAssayForDisclosure,
  canPreserveArchivedAssay,
  validateAssayCallLinkage,
  validateGenomeAssays,
} from '../services/appearanceAssayRegistry.mjs';
import {
  researchWatchVersion,
  researchWatchRegistry,
  getResearchWatchEntry,
  findResearchWatchByLegacyAlias,
  isResearchWatchBlockedFromGameplay,
  ownerExcludedBiologicalReferences,
  registryAuthorityReconciliations,
} from '../services/appearanceResearchWatchRegistry.mjs';
import { getVariant, listFoundationGenerationUnits, variantRegistry } from '../services/appearanceVariantRegistry.mjs';
import { createEmptyAppearanceGenome, validateAppearanceGenome } from '../services/appearanceGenome.mjs';

const allowedTargetKinds = new Set(['directVariant', 'structuralVariant', 'linkedMarker', 'copyNumber']);
const allowedAvailability = new Set(['available', 'limited', 'researchOnly', 'discontinued', 'unknown']);
const allowedDisclosureClasses = new Set(['testedDnaVariant', 'linkedMarker', 'none']);

describe('dated assay availability registry (§18.2)', () => {
  it('stores frozen, dated, source-cited assay entries separated from biological variant records', () => {
    expect(typeof assayRegistryVersion).toBe('number');
    expect(Object.isFrozen(assayRegistry)).toBe(true);

    const entries = Object.values(assayRegistry);
    expect(entries.length).toBeGreaterThanOrEqual(20);

    for (const [key, entry] of Object.entries(assayRegistry)) {
      expect(entry.assayId).toBe(key);
      expect(typeof entry.provider).toBe('string');
      expect(entry.provider.length).toBeGreaterThan(0);
      expect(getVariant(entry.targetId)).not.toBeNull();
      expect(allowedTargetKinds.has(entry.targetKind)).toBe(true);
      expect(allowedAvailability.has(entry.availability)).toBe(true);
      expect(allowedDisclosureClasses.has(entry.disclosureClass)).toBe(true);
      expect(entry.lastVerified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(typeof entry.sourceUrlOrDocumentId).toBe('string');
      expect(entry.sourceUrlOrDocumentId.length).toBeGreaterThan(0);
      // Zero health metadata on assays (q410).
      expect(Object.keys(entry).filter(k => /health|disease|melanoma|deaf|mcoa/i.test(k))).toEqual([]);
      expect(entry.notes ?? '').not.toMatch(/melanoma|deaf|mcoa|night blindness/i);
    }

    // Biological variant records must not carry permanent commercial availability flags.
    for (const variantEntry of Object.values(variantRegistry)) {
      expect(variantEntry).not.toHaveProperty('commercial');
      expect(variantEntry).not.toHaveProperty('commercialTestStatus');
      expect(variantEntry).not.toHaveProperty('assayAvailability');
    }
  });

  it('requires linked-marker assays (RN1/RN2/RN3, PATN1) to disclose as associated haplotypes, never causal mutations', () => {
    for (const targetId of ['KIT_RN1', 'KIT_RN2', 'KIT_RN3', 'RFWD3_PATN1']) {
      const assays = listAssaysForTarget(targetId);
      expect(assays.length).toBeGreaterThan(0);
      for (const assay of assays) {
        expect(assay.targetKind).toBe('linkedMarker');
        expect(assay.disclosureClass).toBe('linkedMarker');
        expect(assay.claimsCausalMutation).toBe(false);
        const evaluation = evaluateAssayForDisclosure(assay.assayId, {
          asOfDate: '2026-10-30',
          population: assay.supportedPopulations[0] ?? 'American Quarter Horse',
        });
        expect(evaluation.eligible).toBe(true);
        expect(evaluation.disclosureClass).toBe('linkedMarker');
        expect(evaluation.resultLabelKind).toBe('associatedMarkerHaplotype');
        expect(evaluation.claimsCausalMutation).toBe(false);
      }
    }
  });

  it('denies unknown, expired, discontinued, research-only, wrong-population, and unverified-assay claims for new disclosure', () => {
    // Unknown assay ID denied.
    expect(evaluateAssayForDisclosure('nonExistentAssayV1', { asOfDate: '2026-10-30' })).toMatchObject({
      eligible: false,
      reason: 'unknownAssay',
    });

    // Discontinued historical EquCab2 assay denied for new disclosure, but preserved for archived records.
    const discontinued = getAssay('vglTrpm1LpEquCab2V1');
    expect(discontinued).not.toBeNull();
    expect(discontinued.availability).toBe('discontinued');
    expect(evaluateAssayForDisclosure('vglTrpm1LpEquCab2V1', { asOfDate: '2026-10-30' })).toMatchObject({
      eligible: false,
      reason: 'assayDiscontinued',
    });
    expect(canPreserveArchivedAssay('vglTrpm1LpEquCab2V1')).toBe(true);

    // Date before effectiveFrom denied.
    expect(evaluateAssayForDisclosure('vglMc1rExtensionEquCab3V1', { asOfDate: '2010-01-01' })).toMatchObject({
      eligible: false,
      reason: 'assayNotYetEffective',
    });

    // Unknown commercial availability (SW9/SW10/Macchiato/EDXW1-3/W37-39) denied.
    for (const targetId of ['MITF_SW9', 'PAX3_SW10', 'MITF_Mac', 'HPS5_EDXW1', 'KIT_W37']) {
      const assays = listAssaysForTarget(targetId);
      expect(assays.length).toBeGreaterThan(0);
      for (const assay of assays) {
        expect(assay.availability).toBe('unknown');
        expect(evaluateAssayForDisclosure(assay.assayId, { asOfDate: '2026-10-30' })).toMatchObject({
          eligible: false,
          reason: 'availabilityUnknown',
        });
      }
    }

    // Research-only targets (Sunshine, Snowdrop) denied for ordinary commercial disclosure.
    for (const targetId of ['SLC45A2_Sun', 'SLC45A2_Sno']) {
      const assays = listAssaysForTarget(targetId);
      expect(assays.length).toBeGreaterThan(0);
      for (const assay of assays) {
        expect(evaluateAssayForDisclosure(assay.assayId, { asOfDate: '2026-10-30' })).toMatchObject({
          eligible: false,
          reason: 'researchOnlyAssay',
        });
      }
    }

    // Population-scoped TE1/TE2 assays accept Paso Fino and deny unsupported populations.
    const te1Assay = listAssaysForTarget('SLC24A5_TE1')[0];
    expect(
      evaluateAssayForDisclosure(te1Assay.assayId, { asOfDate: '2026-10-30', population: 'Paso Fino' }),
    ).toMatchObject({
      eligible: true,
      disclosureClass: 'testedDnaVariant',
    });
    expect(
      evaluateAssayForDisclosure(te1Assay.assayId, { asOfDate: '2026-10-30', population: 'Thoroughbred' }),
    ).toMatchObject({
      eligible: false,
      reason: 'unsupportedPopulation',
    });
  });

  it('validates MolecularVariantCall assay linkage, build/assembly match, and historical archive mode', () => {
    // Valid current EquCab3 call passes.
    expect(
      validateAssayCallLinkage(
        {
          variantId: 'MC1R_e',
          assembly: 'EquCab3.0',
          callKind: 'SNV',
          assayId: 'vglMc1rExtensionEquCab3V1',
        },
        { asOfDate: '2026-10-30' },
      ),
    ).toEqual({ valid: true, errors: [] });

    // Assembly mismatch rejected on import.
    const wrongAssembly = validateAssayCallLinkage(
      {
        variantId: 'MC1R_e',
        assembly: 'EquCab2.0',
        callKind: 'SNV',
        assayId: 'vglMc1rExtensionEquCab3V1',
      },
      { asOfDate: '2026-10-30' },
    );
    expect(wrongAssembly.valid).toBe(false);
    expect(wrongAssembly.errors.map(e => e.code)).toContain('assayAssemblyMismatch');

    // Target mismatch rejected.
    const wrongTarget = validateAssayCallLinkage(
      {
        variantId: 'ASIP_a',
        assembly: 'EquCab3.0',
        callKind: 'INDEL',
        assayId: 'vglMc1rExtensionEquCab3V1',
      },
      { asOfDate: '2026-10-30' },
    );
    expect(wrongTarget.valid).toBe(false);
    expect(wrongTarget.errors.map(e => e.code)).toContain('assayTargetMismatch');

    // Discontinued historical EquCab2 assay fails for new calls but passes when allowHistorical is true.
    const historicalCall = {
      variantId: 'TRPM1_LP',
      assembly: 'EquCab2.0',
      callKind: 'INSERTION',
      assayId: 'vglTrpm1LpEquCab2V1',
    };
    expect(validateAssayCallLinkage(historicalCall, { asOfDate: '2026-10-30', allowHistorical: false }).valid).toBe(
      false,
    );
    expect(validateAssayCallLinkage(historicalCall, { asOfDate: '2026-10-30', allowHistorical: true })).toEqual({
      valid: true,
      errors: [],
    });

    // Genome-level assay linkage validation rejects unknown/invalid assayIds while preserving dark boundaries.
    const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
    genome.chromosomes.ECA3 = {
      copies: [
        {
          copyId: 'A',
          phasedVariants: [
            {
              variantId: 'MC1R_e',
              assembly: 'EquCab3.0',
              callKind: 'SNV',
              phaseQuality: 'DIRECT',
              assayId: 'unknownAssayId',
            },
          ],
        },
        { copyId: 'B', phasedVariants: [] },
      ],
      unphasedCalls: [],
      phaseResolution: 'RESOLVED',
    };
    const assayCheck = validateGenomeAssays(genome, { asOfDate: '2026-10-30' });
    expect(assayCheck.valid).toBe(false);
    expect(assayCheck.errors.map(e => e.code)).toContain('unknownAssay');
  });
});

describe('research-watch registry (§18.3) and q410 owner-excluded biological references', () => {
  const requiredWatchIds = [
    'sall1ChestnutIntensity',
    'eca22AsipRalyBayBlackDistribution',
    'sunshineSlc45a2Disputed',
    'snowdropSlc45a2Lineage',
    'roanKitHaplotypesRn1ToRn3',
    'eca8HokkaidoRoanAssociation',
    'unexplainedClassicRoan',
    'kitW37ToW39Emerging',
    'emergingWhitePatternVariants',
    'tyrp1BrownResearch',
    'unexplainedCurlyHorses',
    'unresolvedPigmentModifiers',
    'maneLengthAndStructure',
    'dragonMane',
    'japaneseG2GrayLineage2026',
  ];

  it('contains all 15 master-spec §18.3 research-watch items with sources and strict non-promotion flags', () => {
    expect(typeof researchWatchVersion).toBe('number');
    expect(Object.isFrozen(researchWatchRegistry)).toBe(true);

    for (const watchId of requiredWatchIds) {
      const item = getResearchWatchEntry(watchId);
      expect(item).not.toBeNull();
      expect(item.watchId).toBe(watchId);
      expect(item.promotedToCausalAllele).toBe(false);
      expect(item.sources.length).toBeGreaterThan(0);
      expect(item.lastReviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(typeof item.currentEvidence).toBe('string');
      expect(typeof item.unknowns).toBe('string');
      expect(typeof item.currentEquoriaBehavior).toBe('string');
      expect(typeof item.promotionRequirement).toBe('string');
    }
  });

  it('keeps ECA22 bay, SALL1 chestnut shade, ECA8 roan, Dragon Mane, and unresolved curly out of causal alleles, founders, and DNA tests', () => {
    const blockedResearchOnly = [
      'sall1ChestnutIntensity',
      'eca22AsipRalyBayBlackDistribution',
      'eca8HokkaidoRoanAssociation',
      'dragonMane',
      'unexplainedCurlyHorses',
      'tyrp1BrownResearch',
    ];
    const foundationIds = new Set(listFoundationGenerationUnits().map(u => u.unitId));
    const researchFoundationIds = new Set(
      listFoundationGenerationUnits({ includeResearchOnly: true }).map(u => u.unitId),
    );

    for (const watchId of blockedResearchOnly) {
      const item = getResearchWatchEntry(watchId);
      expect(item.canEnterFoundationGeneration).toBe(false);
      expect(item.canEnterDnaTestResults).toBe(false);
      expect(item.promotedToCausalAllele).toBe(false);
      expect(isResearchWatchBlockedFromGameplay(watchId)).toBe(true);
      expect(getVariant(watchId)).toBeNull();
      expect(foundationIds.has(watchId)).toBe(false);
      expect(researchFoundationIds.has(watchId)).toBe(false);
      expect(listAssaysForTarget(watchId)).toEqual([]);
    }

    // Legacy ECA22 alias maps to eca22AsipRalyBayBlackDistribution without promoting to A+/At/ASIP/RALY.
    const eca22 = findResearchWatchByLegacyAlias('ECA22_ASIP_RALY_bayShade');
    expect(eca22?.watchId).toBe('eca22AsipRalyBayBlackDistribution');
    expect(eca22?.canonicalEffectKey).toBe('ECA22_ASIP_RALY_bayBlackDistribution');
    expect(eca22?.promotedToCausalAllele).toBe(false);
  });

  it('preserves fatal disease-only variants (MYO5A_LFS, ST14_NFS, IKBKG_IP) strictly as owner-excluded biological references (q410/q394)', () => {
    expect(Object.isFrozen(ownerExcludedBiologicalReferences)).toBe(true);

    for (const [id, chromosome, pmid] of [
      ['MYO5A_LFS', 'ECA1', /20419149/],
      ['ST14_NFS', 'ECA7', /28235824/],
      ['IKBKG_IP', 'ECAX', /24324710/],
    ]) {
      const ref = ownerExcludedBiologicalReferences[id];
      expect(ref).toBeDefined();
      expect(ref.referenceId).toBe(id);
      expect(ref.chromosome).toBe(chromosome);
      expect(ref.gameplayExcluded).toBe(true);
      expect(ref.selectableInGameplay).toBe(false);
      expect(ref.assayDisclosable).toBe(false);
      expect(ref.ownerRulings).toContain('q410');
      expect(ref.ownerRulings).toContain('q394');
      expect(ref.sources.join(' ')).toMatch(pmid);

      // Must NEVER exist in selectable variantRegistry or assayRegistry or pass genome validation.
      expect(getVariant(id)).toBeNull();
      expect(listAssaysForTarget(id)).toEqual([]);

      const genome = createEmptyAppearanceGenome({ sexChromosomes: 'XX' });
      genome.chromosomes[chromosome] = {
        copies: [
          {
            copyId: 'A',
            phasedVariants: [{ variantId: id, assembly: 'EquCab3.0', callKind: 'SNV', phaseQuality: 'DIRECT' }],
          },
          { copyId: 'B', phasedVariants: [] },
        ],
        unphasedCalls: [],
        phaseResolution: 'RESOLVED',
      };
      const check = validateAppearanceGenome(genome);
      expect(check.valid).toBe(false);
      expect(check.errors.map(e => e.code)).toContain('unknownVariant');
    }

    // MYO5A preserves both current EquCab3 and originally published coordinate.
    expect(
      ownerExcludedBiologicalReferences.MYO5A_LFS.mappings.map(m => m.publishedHgvs ?? m.currentHgvs).join(' '),
    ).toMatch(/139290592.*138235715|138235715.*139290592/);
  });

  it('documents the .5 authority reconciliations (W17, TE1/TE2, Snowdrop) without editing the Design Bible', () => {
    expect(Object.isFrozen(registryAuthorityReconciliations)).toBe(true);
    expect(registryAuthorityReconciliations.kitW17OneBaseDifference).toMatchObject({
      followedCoordinate: 'NC_009146.3:g.79548264T>A',
      followedCodingHgvs: 'c.2001A>T',
      vaultTableCoordinate: 'NC_009146.3:g.79548265T>A',
      vaultTableCodingHgvs: 'c.2000A>T',
    });
    expect(registryAuthorityReconciliations.slc24a5TigerEyeEvidenceTier.followedTier).toBe('bStrongAssociation');
    expect(registryAuthorityReconciliations.slc45a2SnowdropFounderScope.ownerRulings).toContain('q322');
  });
});
