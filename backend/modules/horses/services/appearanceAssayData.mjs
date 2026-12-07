/**
 * appearanceAssayData.mjs
 *
 * Dated provider/version assay catalog for appearanceAssayRegistry.mjs
 * (genetics master spec §18.2, Equoria-8xxnf.10). Read through
 * appearanceAssayRegistry.mjs, never directly.
 *
 * Sourcing rule (blind review 1, fix round 1): an entry claims a provider only
 * where a Vault source documents that exact test, and it carries the date that
 * source observed it. The only such observation is the UC Davis VGL
 * splashed-white page for SW1-SW8, documented at the 2026-10-30 audit cutoff
 * (precision audit, MITF/PAX3 section; master spec §4.5). The precision audit
 * says routine-panel context "is context, not seed data; provider claims
 * require dated verification before player use".
 *
 * Every other target is listed with availability 'unknown' (or 'researchOnly'
 * where the Vault describes only study genotyping), provider
 * 'noDocumentedProvider', and no verification, effective or expiry date. No
 * assembly, transcript or method is attributed to a provider that is not
 * documented. Per §18.2 an unknown entry means availability is unknown, not
 * that the variant is biologically untestable.
 *
 * Linked-marker entries (RN1-RN3, PATN1) carry disclosureClass 'linkedMarker'
 * and never claim a causal mutation.
 */

export const assayCutoffDate = '2026-10-30';

const noDocumentedProvider = 'noDocumentedProvider';
const vglSplashSource = 'https://vgl.ucdavis.edu/test/splashed-white';
const unverifiedAvailabilitySource =
  'equine_variant_registry_precision_audit_2026.md, Assay availability section: provider claims require dated verification before player use';

/**
 * Shape one AssayRegistryEntry (§18.2). Dates, assembly, transcript and method
 * default to null: only a documented provider observation fills them.
 *
 * @param {string} assayId
 * @param {object} fields
 * @returns {object}
 */
export function buildAssayEntry(assayId, fields) {
  const isLinked = fields.targetKind === 'linkedMarker';
  const isOffered = fields.availability === 'available' || fields.availability === 'limited';
  let disclosureClass = 'none';
  if (isLinked) {
    disclosureClass = 'linkedMarker';
  } else if (isOffered) {
    disclosureClass = 'testedDnaVariant';
  }
  return {
    assayId,
    provider: fields.provider,
    targetId: fields.targetId,
    targetKind: fields.targetKind,
    assayName: fields.assayName,
    assayVersion: fields.assayVersion ?? null,
    reportedAssembly: fields.reportedAssembly ?? null,
    reportedTranscript: fields.reportedTranscript ?? null,
    testMethod: fields.testMethod ?? null,
    firstVerified: fields.firstVerified ?? null,
    lastVerified: fields.lastVerified ?? null,
    effectiveFrom: fields.effectiveFrom ?? null,
    effectiveUntil: fields.effectiveUntil ?? null,
    availability: fields.availability,
    supportedPopulations: fields.supportedPopulations ?? [],
    sourceUrlOrDocumentId: fields.source,
    disclosureClass,
    // The registry decides causal wording from the target's evidence tier at
    // disclosure time; a catalog entry never asserts it.
    claimsCausalMutation: false,
    notes: fields.notes ?? null,
  };
}

/** A splashed-white test the Vault documents on the VGL page at the cutoff. */
function vglSplash(assayId, targetId, assayName) {
  return buildAssayEntry(assayId, {
    provider: 'UC Davis VGL',
    targetId,
    targetKind: 'directVariant',
    assayName,
    firstVerified: assayCutoffDate,
    lastVerified: assayCutoffDate,
    effectiveFrom: assayCutoffDate,
    availability: 'available',
    source: vglSplashSource,
    notes:
      'Vault precision audit: a public VGL page documented SW1-SW8 assays at the 2026-10-30 cutoff. Must be reverified and re-dated before player use (§18.2).',
  });
}

/** A target with no Vault-documented provider. */
function unverified(assayId, targetId, assayName, extra = {}) {
  return buildAssayEntry(assayId, {
    provider: noDocumentedProvider,
    targetId,
    targetKind: extra.targetKind ?? 'directVariant',
    assayName,
    availability: 'unknown',
    source: unverifiedAvailabilitySource,
    notes: extra.notes ?? 'No Vault source documents a provider for this test.',
  });
}

/** A target the Vault describes only through study genotyping. */
function researchOnly(assayId, targetId, assayName, source, notes) {
  return buildAssayEntry(assayId, {
    provider: noDocumentedProvider,
    targetId,
    targetKind: 'directVariant',
    assayName,
    availability: 'researchOnly',
    source,
    notes,
  });
}

export const rawAssayEntries = [
  // UC Davis VGL splashed white SW1-SW8 (precision audit; master spec §4.5 and §21 ref 16)
  vglSplash('vglMitfSw1V1', 'MITF_SW1', 'Splashed White 1 (MITF SW1)'),
  vglSplash('vglPax3Sw2V1', 'PAX3_SW2', 'Splashed White 2 (PAX3 SW2)'),
  vglSplash('vglMitfSw3V1', 'MITF_SW3', 'Splashed White 3 (MITF SW3)'),
  vglSplash('vglPax3Sw4V1', 'PAX3_SW4', 'Splashed White 4 (PAX3 SW4)'),
  vglSplash('vglMitfSw5V1', 'MITF_SW5', 'Splashed White 5 (MITF SW5)'),
  vglSplash('vglMitfSw6V1', 'MITF_SW6', 'Splashed White 6 (MITF SW6)'),
  vglSplash('vglMitfSw7V1', 'MITF_SW7', 'Splashed White 7 (MITF SW7)'),
  vglSplash('vglMitfSw8V1', 'MITF_SW8', 'Splashed White 8 (MITF SW8)'),

  // Base pigment and dilutions: no provider documented in the Vault
  unverified('unverifiedMc1rExtensionV1', 'MC1R_e', 'Red Factor (MC1R e)'),
  unverified('unverifiedMc1rExtensionEaV1', 'MC1R_eA', 'Red Factor (MC1R eA)'),
  unverified('unverifiedAsipAgoutiV1', 'ASIP_a', 'Agouti (ASIP a)'),
  unverified('unverifiedSlc45a2CreamV1', 'SLC45A2_Cr', 'Cream (SLC45A2 Cr)'),
  unverified('unverifiedSlc45a2PearlV1', 'SLC45A2_Prl', 'Pearl (SLC45A2 Prl)'),
  unverified('unverifiedSlc36a1ChampagneV1', 'SLC36A1_Ch', 'Champagne (SLC36A1 Ch)'),
  unverified('unverifiedTbx3DunV1', 'TBX3_D', 'Dun (TBX3 D)'),
  unverified('unverifiedTbx3NonDun1V1', 'TBX3_nd1', 'Non-dun 1 (TBX3 nd1)'),
  unverified('unverifiedPmelSilverV1', 'PMEL_Z', 'Silver (PMEL Z)'),
  unverified('unverifiedMfsd12MushroomV1', 'MFSD12_Mu', 'Mushroom (MFSD12 Mu)'),

  // Tiger Eye and curly coat
  unverified('unverifiedSlc24a5TigerEye1V1', 'SLC24A5_TE1', 'Tiger Eye 1 (SLC24A5 TE1)'),
  unverified('unverifiedSlc24a5TigerEye2V1', 'SLC24A5_TE2', 'Tiger Eye 2 (SLC24A5 TE2)', {
    targetKind: 'structuralVariant',
  }),
  unverified('unverifiedCurlyKrt25V1', 'CURLY_KRT25', 'Curly Coat (KRT25)', {
    notes:
      'No Vault source documents a provider. Locus heterogeneity: a negative KRT25/SP6 result would not exclude unexplained curly.',
  }),
  unverified('unverifiedCurlySp6V1', 'CURLY_SP6', 'Curly Coat (SP6)'),
  unverified('unverifiedMbtps2Brindle1V1', 'MBTPS2_BR1', 'Brindle 1 (MBTPS2 BR1)'),

  // Gray copy number: Kawate 2026 describes a research typing workflow, not a provider
  unverified('unverifiedStx17GrayG2V1', 'STX17_G2', 'Gray Copy Number (STX17 G2)', {
    targetKind: 'copyNumber',
    notes:
      'No Vault source documents a provider. Rubin 2024: routine total copy counts may not distinguish G1/G3 from G2/G2 without confirmation.',
  }),
  unverified('unverifiedStx17GrayG3V1', 'STX17_G3', 'Gray Copy Number (STX17 G3)', {
    targetKind: 'copyNumber',
  }),

  // KIT, EDNRB, TRPM1 and RFWD3 white patterns
  unverified('unverifiedKitTobianoV1', 'KIT_TO', 'Tobiano (KIT TO)', {
    targetKind: 'structuralVariant',
  }),
  unverified('unverifiedKitSabino1V1', 'KIT_SB1', 'Sabino 1 (KIT SB1)'),
  unverified('unverifiedKitW20V1', 'KIT_W20', 'Dominant White W20 (KIT)'),
  unverified('unverifiedKitW37V1', 'KIT_W37', 'Dominant White W37 (KIT)'),
  unverified('unverifiedKitW38V1', 'KIT_W38', 'Dominant White W38 (KIT)'),
  unverified('unverifiedKitW39V1', 'KIT_W39', 'Dominant White W39 (KIT)'),
  unverified('unverifiedEdnrbFrameV1', 'EDNRB_O', 'Frame (EDNRB O)'),
  unverified('unverifiedTrpm1LpV1', 'TRPM1_LP', 'Leopard Complex (TRPM1 LP)', {
    targetKind: 'structuralVariant',
  }),
  unverified('unverifiedRfwd3Patn1V1', 'RFWD3_PATN1', 'Pattern-1 Associated Marker (RFWD3)', {
    targetKind: 'linkedMarker',
    notes: 'Associated marker conditional on TRPM1_LP; never a causal mutation.',
  }),

  // Linked KIT classic-roan marker haplotypes (Everts 2025): associated, never causal
  unverified('unverifiedKitRoanRn1V1', 'KIT_RN1', 'Classic Roan Associated KIT Haplotype RN1', {
    targetKind: 'linkedMarker',
    notes: 'Associated marker haplotype only; never a causal roan result, never flattened to Rn.',
  }),
  unverified('unverifiedKitRoanRn2V1', 'KIT_RN2', 'Classic Roan Associated KIT Haplotype RN2', {
    targetKind: 'linkedMarker',
    notes:
      'Associated marker haplotype; authors state it likely does not include the causal mutation.',
  }),
  unverified('unverifiedKitRoanRn3V1', 'KIT_RN3', 'Classic Roan Associated KIT Haplotype RN3', {
    targetKind: 'linkedMarker',
    notes: 'Associated marker haplotype; homozygous status unknown.',
  }),

  // Splashed white beyond SW8, Macchiato and Eden White (precision audit: UNKNOWN)
  unverified('unverifiedMitfSw9V1', 'MITF_SW9', 'Splashed White 9 (MITF SW9)', {
    notes:
      'Precision audit: SW9 availability remains UNKNOWN until a provider/version is verified.',
  }),
  unverified('unverifiedPax3Sw10V1', 'PAX3_SW10', 'Splashed White 10 (PAX3 SW10)', {
    notes:
      'Precision audit: SW10 availability remains UNKNOWN until a provider/version is verified.',
  }),
  unverified('unverifiedMitfMacV1', 'MITF_Mac', 'Macchiato (MITF)', {
    notes:
      'Precision audit: Macchiato availability remains UNKNOWN; single-case de novo provenance.',
  }),
  unverified('unverifiedHps5Edxw1V1', 'HPS5_EDXW1', 'Eden White 1 (HPS5 EDXW1)'),
  unverified('unverifiedHps5Edxw2V1', 'HPS5_EDXW2', 'Eden White 2 (HPS5 EDXW2)'),
  unverified('unverifiedHps5Edxw3V1', 'HPS5_EDXW3', 'Eden White 3 (HPS5 EDXW3)'),

  // Research-only targets (blocked from ordinary commercial disclosure)
  researchOnly(
    'researchSlc45a2SunV1',
    'SLC45A2_Sun',
    'Sunshine (SLC45A2), research genotyping only',
    'Durward-Akhurst 2024, PMID 38600096',
    'Disputed variant; never eligible for ordinary commercial Vet DNA test results.',
  ),
  researchOnly(
    'researchSlc45a2SnoV1',
    'SLC45A2_Sno',
    'Snowdrop (SLC45A2), research genotyping only',
    'Bisbee 2020, PMID 31961951',
    'Single-family research variant; excluded from ordinary commercial results.',
  ),
];
