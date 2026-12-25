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
  providerAssayObservations,
  listProviderAssayObservationsForTarget,
  getAssay,
  listAssaysForTarget,
  evaluateAssayForDisclosure,
  canPreserveArchivedAssay,
  validateAssayCallLinkage,
  validateGenomeAssays,
  createAssayRegistry,
  buildAssayEntry,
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
  // Fix round 1: the real catalog documents only VGL SW1-SW8 (Vault precision audit), so
  // gate branches with no real entry (discontinued, expiry, assembly mismatch) run against
  // an explicit fixture registry, never against invented catalog data.
  const fixture = (assayId, fields) =>
    buildAssayEntry(assayId, {
      provider: 'fixtureLab',
      assayName: `Fixture ${assayId}`,
      targetKind: 'directVariant',
      firstVerified: '2026-01-01',
      lastVerified: '2026-01-01',
      effectiveFrom: '2026-01-01',
      reportedAssembly: 'EquCab3.0',
      source: 'test fixture, not seed data',
      ...fields,
    });
  const fixtureRegistry = createAssayRegistry([
    fixture('fixtureSw2CurrentV1', { targetId: 'PAX3_SW2', availability: 'available' }),
    fixture('fixtureSw2RetiredV1', {
      targetId: 'PAX3_SW2',
      availability: 'discontinued',
      reportedAssembly: 'EquCab2.0',
      effectiveUntil: '2026-06-30',
    }),
    fixture('fixtureSw2ExpiredV1', {
      targetId: 'PAX3_SW2',
      availability: 'available',
      effectiveUntil: '2026-06-30',
    }),
  ]);

  it('stores frozen, source-cited assay entries separated from biological variant records', () => {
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
      // A provider claim is dated; an unverified entry carries no date at all.
      if (entry.availability === 'available' || entry.availability === 'limited') {
        expect(entry.lastVerified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      } else {
        expect(entry.lastVerified).toBeNull();
      }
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
        // No Vault source documents a provider for these markers.
        const evaluation = evaluateAssayForDisclosure(assay.assayId, {
          asOfDate: '2026-10-30',
          population: 'American Quarter Horse',
        });
        expect(evaluation).toMatchObject({ eligible: false, reason: 'availabilityUnknown' });
        expect(evaluation.claimsCausalMutation).toBe(false);
      }
    }
  });

  it('denies unknown, expired, discontinued, research-only, not-yet-effective and unverified-assay claims for new disclosure', () => {
    // Unknown assay ID denied.
    expect(getAssay('nonExistentAssayV1')).toBeNull();
    expect(evaluateAssayForDisclosure('nonExistentAssayV1', { asOfDate: '2026-10-30' })).toMatchObject({
      eligible: false,
      reason: 'unknownAssay',
    });

    // Discontinued assay denied for new disclosure, but its id is preserved for archived records.
    expect(
      evaluateAssayForDisclosure('fixtureSw2RetiredV1', { asOfDate: '2026-12-07', registry: fixtureRegistry }),
    ).toMatchObject({ eligible: false, reason: 'assayDiscontinued' });
    expect(canPreserveArchivedAssay('fixtureSw2RetiredV1', { registry: fixtureRegistry })).toBe(true);
    expect(canPreserveArchivedAssay('fixtureSw2RetiredV1')).toBe(false);

    // Date before effectiveFrom, and after effectiveUntil, denied.
    expect(
      evaluateAssayForDisclosure('fixtureSw2CurrentV1', { asOfDate: '2025-12-31', registry: fixtureRegistry }),
    ).toMatchObject({ eligible: false, reason: 'assayNotYetEffective' });
    expect(
      evaluateAssayForDisclosure('fixtureSw2ExpiredV1', { asOfDate: '2026-07-01', registry: fixtureRegistry }),
    ).toMatchObject({ eligible: false, reason: 'assayExpired' });
    // The documented VGL SW2 entry was observed at the 2026-10-30 cutoff, not before.
    const sw2 = listAssaysForTarget('PAX3_SW2')[0];
    expect(evaluateAssayForDisclosure(sw2.assayId, { asOfDate: '2026-10-29' })).toMatchObject({
      eligible: false,
      reason: 'assayNotYetEffective',
    });

    // Unknown commercial availability (SW9/SW10/Macchiato/EDXW1/W37/Tiger Eye/base colors) denied.
    for (const targetId of ['MITF_SW9', 'PAX3_SW10', 'MITF_Mac', 'HPS5_EDXW1', 'KIT_W37', 'SLC24A5_TE1', 'MC1R_e']) {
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
  });

  it('validates MolecularVariantCall assay linkage, build/assembly match, and historical archive mode', () => {
    // A documented VGL SW2 call passes on or after the observation date.
    const sw2 = listAssaysForTarget('PAX3_SW2')[0];
    expect(
      validateAssayCallLinkage(
        { variantId: 'PAX3_SW2', assembly: 'EquCab3.0', callKind: 'SNV', assayId: sw2.assayId },
        { asOfDate: '2026-10-30' },
      ),
    ).toEqual({ valid: true, errors: [] });

    // Assembly mismatch rejected on import.
    const wrongAssembly = validateAssayCallLinkage(
      { variantId: 'PAX3_SW2', assembly: 'EquCab2.0', callKind: 'SNV', assayId: 'fixtureSw2CurrentV1' },
      { asOfDate: '2026-12-07', registry: fixtureRegistry },
    );
    expect(wrongAssembly.valid).toBe(false);
    expect(wrongAssembly.errors.map(e => e.code)).toContain('assayAssemblyMismatch');

    // Target mismatch rejected.
    const wrongTarget = validateAssayCallLinkage(
      { variantId: 'MITF_SW1', assembly: 'EquCab3.0', callKind: 'INDEL', assayId: sw2.assayId },
      { asOfDate: '2026-10-30' },
    );
    expect(wrongTarget.valid).toBe(false);
    expect(wrongTarget.errors.map(e => e.code)).toContain('assayTargetMismatch');

    // A discontinued assay fails for new calls but passes when allowHistorical is true.
    const historicalCall = {
      variantId: 'PAX3_SW2',
      assembly: 'EquCab2.0',
      callKind: 'SNV',
      assayId: 'fixtureSw2RetiredV1',
    };
    expect(
      validateAssayCallLinkage(historicalCall, {
        asOfDate: '2026-12-07',
        allowHistorical: false,
        registry: fixtureRegistry,
      }).valid,
    ).toBe(false);
    expect(
      validateAssayCallLinkage(historicalCall, {
        asOfDate: '2026-12-07',
        allowHistorical: true,
        registry: fixtureRegistry,
      }),
    ).toEqual({ valid: true, errors: [] });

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

describe('dated provider observations (Equoria-m81nh)', () => {
  const observation = id => providerAssayObservations.find(item => item.observationId === id);

  it('stores source-cited observations without turning them into disclosure-eligible entries', () => {
    expect(Object.isFrozen(providerAssayObservations)).toBe(true);
    expect(new Set(providerAssayObservations.map(item => item.observationId)).size).toBe(
      providerAssayObservations.length,
    );
    for (const item of providerAssayObservations) {
      expect(Object.isFrozen(item.targetIds)).toBe(true);
      expect(item.observedOn).toBe('2026-12-25');
      expect(item.source).toMatch(/^https:\/\//);
      expect(item.assayVersion).toBeNull();
      expect(item.effectiveFrom).toBeNull();
      expect(getAssay(item.observationId)).toBeNull();
      for (const targetId of item.targetIds) {
        expect(getVariant(targetId)).not.toBeNull();
        const kind = item.targetKindExceptions[targetId] ?? item.targetKind;
        expect(allowedTargetKinds.has(kind)).toBe(true);
        for (const entry of listAssaysForTarget(targetId)) {
          expect({ targetId, kind }).toEqual({ targetId, kind: entry.targetKind });
        }
      }
    }
    expect(listProviderAssayObservationsForTarget(null)).toEqual([]);
    expect(listProviderAssayObservationsForTarget('CURLY_KRT25').map(item => item.observationId)).toEqual([
      'gluckCurly',
      'laboklinCurly8298',
    ]);
    expect(observation('laboklinCurly8298')).toMatchObject({ serviceId: '8298', method: 'sequencing' });
    expect(evaluateAssayForDisclosure('unverifiedCurlyKrt25V1', { asOfDate: '2026-12-25' })).toMatchObject({
      eligible: false,
      reason: 'availabilityUnknown',
    });
  });

  it('claims a current offer only for a page read live, and cites an archived copy otherwise', () => {
    for (const item of providerAssayObservations) {
      if (item.readFrom === 'livePage') {
        expect(item.archivedOn).toBeNull();
        expect(item.archiveSource).toBeNull();
      } else {
        expect(item.readFrom).toBe('archivedCopy');
        expect(item.offerStatus).not.toBe('offered');
        expect(item.archivedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        const stampDate = item.archivedOn.replaceAll('-', '');
        expect(item.archiveSource).toMatch(new RegExp(`^https://web\\.archive\\.org/web/${stampDate}\\d{6}/https://`));
        expect(item.archiveSource.endsWith(`/${item.source}`)).toBe(true);
      }
    }
    expect(
      Object.fromEntries(
        providerAssayObservations.map(item => [item.observationId, [item.readFrom, item.offerStatus]]),
      ),
    ).toEqual({
      vglDominantWhite: ['archivedCopy', 'unknown'],
      vglAphaWhitePatternPanel: ['archivedCopy', 'unknown'],
      vglGrayCopyNumber: ['archivedCopy', 'unknown'],
      gluckCurly: ['livePage', 'offered'],
      laboklinCurly8298: ['livePage', 'offered'],
      vglBrindle1: ['archivedCopy', 'unknown'],
      etalonRoanMarkers: ['archivedCopy', 'unknown'],
      etalonSplash9And10: ['archivedCopy', 'unknown'],
      etalonEdenWhites: ['archivedCopy', 'unknown'],
      etalonW37Announcement: ['archivedCopy', 'researchAnnouncement'],
      etalonW37ToW39Listings: ['archivedCopy', 'listingOnly'],
    });
    expect(observation('etalonSplash9And10').publicationDate).toBe('2023-07-13');
    expect(observation('etalonEdenWhites')).toMatchObject({
      publicationDate: '2024-03-19',
      source:
        'https://m.etalondx.com/news-media/etalon-equine-genetics-discovers-three-new-white-marking-variants-in-a-new-gene/',
    });
    expect(assayRegistryVersion).toBe(3);
  });

  it('records panel exclusivity, separate registry policy, and both unresolved KIT arrangements', () => {
    const panel = observation('vglAphaWhitePatternPanel');
    const routine = observation('vglDominantWhite');
    expect(panel.panelExclusiveTargetIds).toEqual(['KIT_W31', 'KIT_W32', 'KIT_W34', 'KIT_W35']);
    for (const targetId of panel.panelExclusiveTargetIds) {
      expect(panel.targetIds).toContain(targetId);
      expect(routine.targetIds).not.toContain(targetId);
    }
    expect(routine.knownCis).toContainEqual(['KIT_W20', 'KIT_W22']);
    expect(panel.knownCis).toContainEqual(['KIT_W19', 'KIT_W34']);
    expect(panel.unresolvedResult.alternatives).toEqual([
      [['KIT_W32', 'KIT_W35'], []],
      [['KIT_W32'], ['KIT_W35']],
    ]);
    expect(panel.registrationPolicy.recognizedTargetIds).toEqual([
      'KIT_W5',
      'KIT_W10',
      'KIT_W20',
      'KIT_W22',
      'KIT_W31',
      'KIT_W32',
      'KIT_W34',
      'KIT_W35',
      'KIT_TO',
      'KIT_SB1',
      'EDNRB_O',
      'MITF_SW1',
      'PAX3_SW2',
      'MITF_SW3',
      'MITF_SW5',
      'MITF_SW6',
      'MITF_SW7',
      'MITF_SW8',
    ]);
    expect(panel.targetKindExceptions).toEqual({ KIT_TO: 'structuralVariant' });
    expect(panel.notes).toMatch(/two copies of W31 as predicted embryonic lethal/);
    for (const targetId of ['KIT_W13', 'PAX3_SW4']) {
      expect(panel.targetIds).toContain(targetId);
      expect(panel.registrationPolicy.testedButNotRecognized).toContain(targetId);
      expect(panel.registrationPolicy.recognizedTargetIds).not.toContain(targetId);
    }
  });

  it('retains four-copy gray ambiguity, noncausal marker observations, and candidate restrictions', () => {
    expect(observation('vglGrayCopyNumber').unresolvedResult.alternatives).toEqual([
      ['G1', 'G3'],
      ['G2', 'G2'],
    ]);
    expect(observation('etalonRoanMarkers')).toMatchObject({
      targetKind: 'linkedMarker',
      targetIds: ['KIT_RN1', 'KIT_RN2', 'KIT_RN3'],
    });
    expect(observation('vglGrayCopyNumber').targetKind).toBe('copyNumber');
    expect(observation('vglBrindle1').providerBreedScope).toEqual(['Quarter Horse', 'Paint Horse']);
    expect(observation('etalonW37Announcement').offerStatus).toBe('researchAnnouncement');
    expect(observation('etalonW37ToW39Listings')).toMatchObject({
      offerStatus: 'listingOnly',
      targetIds: ['KIT_W37', 'KIT_W38', 'KIT_W39'],
      source: 'https://etalondx.com/horse-genetics/horse-color/dominant-white-37-w37/',
    });
    expect(listProviderAssayObservationsForTarget('KIT_W37').map(item => item.observationId)).toEqual([
      'etalonW37Announcement',
      'etalonW37ToW39Listings',
    ]);
    for (const number of [37, 38, 39]) {
      expect(getResearchWatchEntry('kitW37ToW39Emerging').sources).toContainEqual(
        expect.stringMatching(new RegExp(`/dominant-white-${number}-w${number}/$`)),
      );
    }
    expect(getResearchWatchEntry('kitW37ToW39Emerging')).toMatchObject({
      lastReviewed: '2026-12-25',
      evidenceTier: 'cCandidate',
      promotedToCausalAllele: false,
      canEnterFoundationGeneration: false,
      canEnterDnaTestResults: false,
    });
    for (const assayId of ['unverifiedKitW37V1', 'unverifiedKitW38V1', 'unverifiedKitW39V1']) {
      expect(evaluateAssayForDisclosure(assayId, { asOfDate: '2026-12-25' }).eligible).toBe(false);
    }
  });
});
