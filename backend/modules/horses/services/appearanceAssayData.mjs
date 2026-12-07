/**
 * appearanceAssayData.mjs
 *
 * Dated provider/version assay catalog for appearanceAssayRegistry.mjs
 * (genetics master spec §18.2, Equoria-8xxnf.10). Read through
 * appearanceAssayRegistry.mjs, never directly.
 *
 * Every entry cites a real Vault-documented source. Unverified commercial
 * assays explicitly carry availability 'unknown'; research-only targets carry
 * availability 'researchOnly'; linked-marker assays carry disclosureClass
 * 'linkedMarker' and claimsCausalMutation false.
 */

export const assayCutoffDate = '2026-10-30';

const vglOverviewSource = 'https://vgl.ucdavis.edu/resources/horse-coat-color';
const vglSplashSource = 'https://vgl.ucdavis.edu/test/splashed-white';
const masterSpecAssaySource = 'EQUORIA_GENETICS_MASTER_SPEC §18.2 / precision audit (2026-10-30)';

function assayEntry(assayId, fields) {
  const isLinked = fields.targetKind === 'linkedMarker';
  const isAvailable = fields.availability === 'available' || fields.availability === 'limited';
  let disclosureClass = 'none';
  if (isLinked) {
    disclosureClass = 'linkedMarker';
  } else if (isAvailable) {
    disclosureClass = 'testedDnaVariant';
  }
  return {
    assayId,
    provider: fields.provider,
    targetId: fields.targetId,
    targetKind: fields.targetKind,
    assayName: fields.assayName,
    assayVersion: fields.assayVersion ?? 'v1',
    reportedAssembly: fields.reportedAssembly ?? 'EquCab3.0',
    reportedTranscript: fields.reportedTranscript ?? null,
    testMethod: fields.testMethod ?? 'targetedGenotyping',
    firstVerified: fields.firstVerified ?? assayCutoffDate,
    lastVerified: fields.lastVerified ?? assayCutoffDate,
    effectiveFrom: fields.effectiveFrom ?? '2024-01-01',
    effectiveUntil: fields.effectiveUntil ?? null,
    availability: fields.availability,
    supportedPopulations: fields.supportedPopulations ?? [],
    sourceUrlOrDocumentId: fields.source,
    disclosureClass: fields.disclosureClass ?? disclosureClass,
    claimsCausalMutation: isLinked ? false : Boolean(fields.claimsCausalMutation ?? isAvailable),
    notes: fields.notes ?? null,
  };
}

function vglDirect(assayId, targetId, assayName, extra = {}) {
  return assayEntry(assayId, {
    provider: 'UC Davis VGL',
    targetId,
    targetKind: 'directVariant',
    assayName,
    availability: 'available',
    source: vglOverviewSource,
    ...extra,
  });
}

function unknownProviderAssay(assayId, targetId, assayName, source, extra = {}) {
  return assayEntry(assayId, {
    provider: 'unverifiedProvider',
    targetId,
    targetKind: 'directVariant',
    assayName,
    availability: 'unknown',
    disclosureClass: 'none',
    claimsCausalMutation: false,
    source,
    ...extra,
  });
}

export const rawAssayEntries = [
  // Core base pigment and dilutions (UC Davis VGL overview, master spec §21 #1)
  vglDirect('vglMc1rExtensionEquCab3V1', 'MC1R_e', 'Red Factor (MC1R e)', {
    reportedTranscript: 'c.248C>T',
  }),
  vglDirect('vglMc1rExtensionEaEquCab3V1', 'MC1R_eA', 'Red Factor (MC1R eA)', {
    reportedTranscript: 'c.250G>A',
  }),
  vglDirect('vglAsipAgoutiEquCab3V1', 'ASIP_a', 'Agouti (ASIP 11-bp deletion)', {
    reportedTranscript: 'NM_001164017.1:c.187_197del',
  }),
  vglDirect('vglSlc45a2CreamEquCab3V1', 'SLC45A2_Cr', 'Cream Dilution (SLC45A2 Cr)', {
    reportedTranscript: 'c.601G>A',
  }),
  vglDirect('vglSlc45a2PearlEquCab3V1', 'SLC45A2_Prl', 'Pearl Dilution (SLC45A2 Prl)', {
    reportedTranscript: 'c.1129G>A',
  }),
  vglDirect('vglSlc36a1ChampagneEquCab3V1', 'SLC36A1_Ch', 'Champagne Dilution (SLC36A1 Ch)', {
    reportedTranscript: 'c.188C>G',
  }),
  vglDirect('vglTbx3DunEquCab3V1', 'TBX3_D', 'Dun (TBX3 D regulatory haplotype)'),
  vglDirect('vglTbx3NonDun1EquCab3V1', 'TBX3_nd1', 'Non-dun 1 (TBX3 nd1)', {
    reportedAssembly: 'UNMAPPED',
  }),
  vglDirect('vglPmelSilverEquCab3V1', 'PMEL_Z', 'Silver Dilution (PMEL Z)', {
    reportedTranscript: 'c.1849C>T',
  }),
  vglDirect('vglMfsd12MushroomEquCab3V1', 'MFSD12_Mu', 'Mushroom (MFSD12 c.600dup)', {
    reportedTranscript: 'c.600dup',
    supportedPopulations: [
      'Shetland Pony',
      'American Miniature Horse',
      'Miniature Horse',
      'British Miniature Horse',
      'Mini Shetland Pony',
    ],
  }),

  // Tiger Eye (Mack 2017, Paso Fino provenance)
  vglDirect('vglSlc24a5TigerEye1EquCab3V1', 'SLC24A5_TE1', 'Tiger Eye 1 (SLC24A5 TE1)', {
    reportedTranscript: 'c.272A>T',
    supportedPopulations: ['Paso Fino', 'Puerto Rican Paso Fino'],
    notes: 'Iris-only variant assay scoped to Paso Fino provenance (Mack 2017, PMID 28655738).',
  }),
  vglDirect(
    'vglSlc24a5TigerEye2EquCab3V1',
    'SLC24A5_TE2',
    'Tiger Eye 2 (SLC24A5 TE2 629-bp deletion)',
    {
      targetKind: 'structuralVariant',
      supportedPopulations: ['Paso Fino', 'Puerto Rican Paso Fino'],
      notes: 'Iris-only structural deletion assay scoped to Paso Fino provenance (Mack 2017).',
    },
  ),

  // Curly hair structure (KRT25 / SP6; breed-provenance scoped)
  vglDirect('vglCurlyKrt25EquCab3V1', 'CURLY_KRT25', 'Curly Coat (KRT25 p.R89H)', {
    reportedTranscript: 'c.266G>A',
    supportedPopulations: [
      'American Bashkir Curly',
      'North American Curly Horse',
      'Missouri Fox Trotter',
    ],
    notes: 'Locus heterogeneity exists; negative KRT25/SP6 does not exclude unexplained curly.',
  }),
  vglDirect('vglCurlySp6EquCab3V1', 'CURLY_SP6', 'Curly Coat (SP6 p.G364S)', {
    reportedTranscript: 'c.1090G>A',
    supportedPopulations: [
      'American Bashkir Curly',
      'North American Curly Horse',
      'Missouri Fox Trotter',
    ],
    notes: 'KRT25 epistatically masks SP6 hair-density quality when both variants are present.',
  }),

  // X-linked brindle 1
  vglDirect('vglMbtps2Brindle1EquCab3V1', 'MBTPS2_BR1', 'Brindle 1 (MBTPS2 BR1)', {
    reportedTranscript: 'c.1340+4T>C',
  }),

  // Gray copy-number assays (Rubin 2024; Kawate 2026 workflow note)
  assayEntry('cnvStx17GrayG2EquCab3V1', {
    provider: 'referenceCopyNumberWorkflow',
    targetId: 'STX17_G2',
    targetKind: 'copyNumber',
    assayName: 'Gray Copy Number (STX17 G2 two-copy allele)',
    testMethod: 'copyNumberAssayWithConfirmatoryPhasing',
    availability: 'available',
    source: 'Rubin 2024, PMID 39209879; Kawate 2026, PMID 42435135',
    notes: 'Routine total copy counts may not distinguish G1/G3 from G2/G2 without confirmation.',
  }),
  assayEntry('cnvStx17GrayG3EquCab3V1', {
    provider: 'referenceCopyNumberWorkflow',
    targetId: 'STX17_G3',
    targetKind: 'copyNumber',
    assayName: 'Gray Copy Number (STX17 G3 three-copy allele)',
    testMethod: 'copyNumberAssayWithConfirmatoryPhasing',
    availability: 'available',
    source: 'Rubin 2024, PMID 39209879',
    notes: 'Routine total copy counts may not distinguish G1/G3 from G2/G2 without confirmation.',
  }),

  // KIT structural/direct white variants
  assayEntry('vglKitTobianoEquCab3V1', {
    provider: 'UC Davis VGL',
    targetId: 'KIT_TO',
    targetKind: 'structuralVariant',
    assayName: 'Tobiano Inversion (KIT TO)',
    testMethod: 'inversionBreakpointAssay',
    availability: 'available',
    source: `${vglOverviewSource}; Brooks 2007 (EF442014)`,
    notes: 'Breakpoint assay detects inversion; EquCab3 span is reviewMapped (36,734,518 bp).',
  }),
  vglDirect('vglKitSabino1EquCab3V1', 'KIT_SB1', 'Sabino 1 (KIT SB1)'),
  vglDirect('vglKitW20EquCab3V1', 'KIT_W20', 'Dominant White W20 (KIT p.R682H)', {
    reportedTranscript: 'c.2045G>A',
  }),

  // Frame and Leopard Complex (plus historical discontinued EquCab2 LP assay)
  vglDirect('vglEdnrbFrameEquCab3V1', 'EDNRB_O', 'Frame Overo (EDNRB O)', {
    reportedTranscript: 'c.353_354delinsAG',
  }),
  assayEntry('vglTrpm1LpEquCab3V1', {
    provider: 'UC Davis VGL',
    targetId: 'TRPM1_LP',
    targetKind: 'structuralVariant',
    assayName: 'Leopard Complex (TRPM1 LP retrotransposon insertion)',
    availability: 'available',
    effectiveFrom: '2021-01-01',
    source: `${vglOverviewSource}; Bellone 2013, PMID 24167615`,
  }),
  assayEntry('vglTrpm1LpEquCab2V1', {
    provider: 'UC Davis VGL',
    targetId: 'TRPM1_LP',
    targetKind: 'structuralVariant',
    assayName: 'Leopard Complex (TRPM1 LP EquCab2 historical assay)',
    assayVersion: 'equCab2LegacyV1',
    reportedAssembly: 'EquCab2.0',
    firstVerified: '2014-01-01',
    lastVerified: '2020-12-31',
    effectiveFrom: '2014-01-01',
    effectiveUntil: '2020-12-31',
    availability: 'discontinued',
    disclosureClass: 'none',
    claimsCausalMutation: false,
    source: 'Bellone 2013, PMID 24167615 (EquCab2 historical reporting)',
    notes: 'Discontinued historical EquCab2 assay retained to preserve archived result identity.',
  }),
  assayEntry('vglRfwd3Patn1EquCab3V1', {
    provider: 'UC Davis VGL',
    targetId: 'RFWD3_PATN1',
    targetKind: 'linkedMarker',
    assayName: 'Pattern-1 Associated Marker (RFWD3 PATN1)',
    availability: 'available',
    disclosureClass: 'linkedMarker',
    claimsCausalMutation: false,
    source: `${vglOverviewSource}; Holl 2016, PMID 26568529`,
    notes: 'Associated marker conditional on TRPM1_LP; never reported as causal mutation.',
  }),

  // Splashed White SW1-SW8 documented on UC Davis VGL public test page (§21 #16)
  vglDirect('vglMitfSw1EquCab3V1', 'MITF_SW1', 'Splashed White 1 (MITF SW1)', {
    source: vglSplashSource,
  }),
  vglDirect('vglPax3Sw2EquCab3V1', 'PAX3_SW2', 'Splashed White 2 (PAX3 SW2)', {
    source: vglSplashSource,
    reportedTranscript: 'c.209G>A',
  }),
  vglDirect('vglMitfSw3EquCab3V1', 'MITF_SW3', 'Splashed White 3 (MITF SW3)', {
    source: vglSplashSource,
    reportedTranscript: 'c.837_841del',
  }),
  vglDirect('vglPax3Sw4EquCab3V1', 'PAX3_SW4', 'Splashed White 4 (PAX3 SW4)', {
    source: vglSplashSource,
  }),
  assayEntry('vglMitfSw5EquCab3V1', {
    provider: 'UC Davis VGL',
    targetId: 'MITF_SW5',
    targetKind: 'structuralVariant',
    assayName: 'Splashed White 5 (MITF 63-kb deletion)',
    availability: 'available',
    source: vglSplashSource,
  }),
  assayEntry('vglMitfSw6EquCab3V1', {
    provider: 'UC Davis VGL',
    targetId: 'MITF_SW6',
    targetKind: 'structuralVariant',
    assayName: 'Splashed White 6 (MITF 8.7-kb deletion)',
    availability: 'available',
    source: vglSplashSource,
  }),
  vglDirect('vglMitfSw7EquCab3V1', 'MITF_SW7', 'Splashed White 7 (MITF SW7)', {
    source: vglSplashSource,
    reportedTranscript: 'c.949_951delTCT',
  }),
  assayEntry('vglMitfSw8EquCab3V1', {
    provider: 'UC Davis VGL',
    targetId: 'MITF_SW8',
    targetKind: 'structuralVariant',
    assayName: 'Splashed White 8 (MITF SW8 deletion/insertion)',
    availability: 'available',
    source: vglSplashSource,
  }),

  // Linked KIT classic-roan marker haplotype assays (Everts 2025; NEVER causal)
  assayEntry('kitRoanMarkerRn1EquCab3V1', {
    provider: 'publishedLinkedMarkerPanel',
    targetId: 'KIT_RN1',
    targetKind: 'linkedMarker',
    assayName: 'Classic Roan Associated KIT Haplotype Marker RN1',
    testMethod: 'phasedMarkerHaplotypePanel',
    availability: 'limited',
    disclosureClass: 'linkedMarker',
    claimsCausalMutation: false,
    supportedPopulations: [
      'American Quarter Horse',
      'American Paint Horse',
      'Belgian Draft',
      'Welsh Pony',
    ],
    source: 'Everts 2025, PMID 40564257, PMC12189688',
    notes: 'Associated marker haplotype only; never report as causal roan or flatten to Rn.',
  }),
  assayEntry('kitRoanMarkerRn2EquCab3V1', {
    provider: 'publishedLinkedMarkerPanel',
    targetId: 'KIT_RN2',
    targetKind: 'linkedMarker',
    assayName: 'Classic Roan Associated KIT Haplotype Marker RN2',
    testMethod: 'phasedMarkerHaplotypePanel',
    availability: 'limited',
    disclosureClass: 'linkedMarker',
    claimsCausalMutation: false,
    supportedPopulations: ['American Quarter Horse', 'American Paint Horse'],
    source: 'Everts 2025, PMID 40564257, PMC12189688',
    notes:
      'Associated stock-ancestry marker haplotype; authors note causal mutation is likely excluded.',
  }),
  assayEntry('kitRoanMarkerRn3EquCab3V1', {
    provider: 'publishedLinkedMarkerPanel',
    targetId: 'KIT_RN3',
    targetKind: 'linkedMarker',
    assayName: 'Classic Roan Associated KIT Haplotype Marker RN3',
    testMethod: 'phasedMarkerHaplotypePanel',
    availability: 'limited',
    disclosureClass: 'linkedMarker',
    claimsCausalMutation: false,
    supportedPopulations: ['American Quarter Horse', 'American Paint Horse'],
    source: 'Everts 2025, PMID 40867714, PMC12383168',
    notes: 'Associated marker haplotype in Quarter/Paint samples; homozygous status unknown.',
  }),

  // Explicit availability: 'unknown' entries (precision audit)
  unknownProviderAssay(
    'unverifiedMitfSw9EquCab3V1',
    'MITF_SW9',
    'Splashed White 9 (MITF SW9)',
    masterSpecAssaySource,
    { notes: 'Availability remains unknown until a provider/version is independently verified.' },
  ),
  unknownProviderAssay(
    'unverifiedPax3Sw10EquCab3V1',
    'PAX3_SW10',
    'Splashed White 10 (PAX3 SW10)',
    masterSpecAssaySource,
    { notes: 'Availability remains unknown until a provider/version is independently verified.' },
  ),
  unknownProviderAssay(
    'unverifiedMitfMacEquCab3V1',
    'MITF_Mac',
    'Macchiato (MITF p.N310S)',
    masterSpecAssaySource,
    { notes: 'Single-case de novo provenance; no assumed commercial assay.' },
  ),
  unknownProviderAssay(
    'unverifiedHps5Edxw1EquCab3V1',
    'HPS5_EDXW1',
    'Eden White 1 (HPS5 EDXW1)',
    'McFadden 2024, DOI 10.1016/j.livsci.2024.105454',
    { notes: 'Coordinates await OMIA variant-table and assay-level confirmation.' },
  ),
  unknownProviderAssay(
    'unverifiedHps5Edxw2EquCab3V1',
    'HPS5_EDXW2',
    'Eden White 2 (HPS5 EDXW2)',
    'McFadden 2024, DOI 10.1016/j.livsci.2024.105454',
    { notes: 'Coordinates await OMIA variant-table and assay-level confirmation.' },
  ),
  unknownProviderAssay(
    'unverifiedHps5Edxw3EquCab3V1',
    'HPS5_EDXW3',
    'Eden White 3 (HPS5 EDXW3)',
    'McFadden 2024, DOI 10.1016/j.livsci.2024.105454',
    { notes: 'Coordinates await OMIA variant-table and assay-level confirmation.' },
  ),
  unknownProviderAssay(
    'unverifiedKitW37EquCab3V1',
    'KIT_W37',
    'Dominant White W37 (KIT p.N505*)',
    'Obradovic 2025, PMID 40218308',
    { notes: 'Emerging 2025 candidate variant; commercial provider availability unverified.' },
  ),
  unknownProviderAssay(
    'unverifiedKitW38EquCab3V1',
    'KIT_W38',
    'Dominant White W38 (KIT c.2221+5G>T)',
    'Obradovic 2025, PMID 40218308',
    { notes: 'Emerging 2025 candidate variant; commercial provider availability unverified.' },
  ),
  unknownProviderAssay(
    'unverifiedKitW39EquCab3V1',
    'KIT_W39',
    'Dominant White W39 (KIT p.R181*)',
    'Obradovic 2025, PMID 40218308',
    { notes: 'Emerging 2025 candidate variant; commercial provider availability unverified.' },
  ),

  // Explicit research-only entries (blocked from ordinary commercial disclosure)
  assayEntry('researchSlc45a2SunEquCab3V1', {
    provider: 'researchSequencingOnly',
    targetId: 'SLC45A2_Sun',
    targetKind: 'directVariant',
    assayName: 'Sunshine Research Assay (SLC45A2 c.712G>A)',
    reportedTranscript: 'c.712G>A',
    testMethod: 'wholeGenomeSequencing',
    availability: 'researchOnly',
    disclosureClass: 'none',
    claimsCausalMutation: false,
    source: 'Durward-Akhurst 2024, PMID 38600096',
    notes: 'Disputed variant; never eligible for ordinary commercial Vet DNA test results.',
  }),
  assayEntry('researchSlc45a2SnoEquCab3V1', {
    provider: 'researchSequencingOnly',
    targetId: 'SLC45A2_Sno',
    targetKind: 'directVariant',
    assayName: 'Snowdrop Research Assay (SLC45A2 c.449G>A)',
    reportedTranscript: 'XM_001498110.4:c.449G>A',
    testMethod: 'wholeGenomeSequencing',
    availability: 'researchOnly',
    disclosureClass: 'none',
    claimsCausalMutation: false,
    supportedPopulations: ['Gypsy Vanner', 'Gypsy Cob'],
    source: 'Bisbee 2020, PMID 31961951',
    notes:
      'Lineage-bound Gypsy Vanner / Gypsy Cob research variant; excluded from ordinary commercial results.',
  }),
];
