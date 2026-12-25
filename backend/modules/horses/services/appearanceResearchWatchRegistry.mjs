/**
 * appearanceResearchWatchRegistry.mjs
 *
 * Equoria-8xxnf.10 (genetics master spec §18.3, §17, owner rulings q410 / q394 /
 * q393 / q322 / q323 / q408):
 *   1. Research-watch registry covering all 15 master-spec §18.3 items
 *      (including ECA22 bay, SALL1 chestnut shade, ECA8 Hokkaido roan,
 *      Dragon Mane, and unresolved curly items) without promoting any item to
 *      a causal allele or permitting ordinary foundation generation / DNA tests.
 *   2. Owner-excluded biological reference records for fatal disease-only
 *      variants (MYO5A_LFS, ST14_NFS, IKBKG_IP) strictly outside gameplay
 *      under q410 and q394 — zero health execution hooks.
 *   3. Registry authority reconciliation log documenting the .5 coverage
 *      resolutions (W17 1-bp Vault-vs-code note, TE1/TE2 B-vs-A tier split,
 *      Snowdrop q322/q408 founder-line scope) without editing the read-only
 *      Design Bible.
 *
 * Pure read-only data and lookup helpers; 100% dark until cutover (q404 / q440).
 */

export const researchWatchVersion = 2;

const lastReviewedDate = '2026-10-30';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function watchEntry(watchId, fields) {
  return {
    watchId,
    title: fields.title,
    category: fields.category,
    evidenceTier: fields.evidenceTier,
    currentEvidence: fields.currentEvidence,
    unknowns: fields.unknowns,
    currentEquoriaBehavior: fields.currentEquoriaBehavior,
    promotionRequirement: fields.promotionRequirement,
    sources: fields.sources,
    lastReviewed: fields.lastReviewed ?? lastReviewedDate,
    promotedToCausalAllele: false,
    canEnterFoundationGeneration: false,
    canEnterDnaTestResults: false,
    relatedVariantIds: fields.relatedVariantIds ?? [],
    legacyAliases: fields.legacyAliases ?? [],
    canonicalEffectKey: fields.canonicalEffectKey ?? null,
  };
}

const watchEntries = [
  watchEntry('sall1ChestnutIntensity', {
    title: 'SALL1 chestnut shade intensity',
    category: 'pigmentShade',
    evidenceTier: 'cCandidate',
    currentEvidence:
      'Significant genomic region within SALL1 in a 96-horse photo-ranked chestnut intensity GWAS; five protein-altering candidates noted without causal proof.',
    unknowns:
      'Causal variant(s), independent replication, cross-breed portability, and quantitative effect distribution.',
    currentEquoriaBehavior:
      'Optional calibrated candidate effect inside quantitative pigment shade (default zero); never promoted to I1-I4 alleles and never shown as a player DNA test.',
    promotionRequirement:
      'Replicated quantitative spectrophotometric pigment study plus validated causal/portable variant.',
    sources: ['Hammons 2021, PMC8386761'],
    legacyAliases: ['I1', 'I2', 'I3', 'I4'],
    canonicalEffectKey: 'SALL1_chestnutShade',
  }),
  watchEntry('eca22AsipRalyBayBlackDistribution', {
    title: 'ECA22 ASIP/RALY bay black distribution',
    category: 'pigmentDistribution',
    evidenceTier: 'bStrongAssociation',
    currentEvidence:
      'GWAS association on ECA22 immediately upstream of ASIP and including RALY controlling variation in bay shade / eumelanin distribution.',
    unknowns:
      'Exact causal regulatory variant, cross-breed portability, and calibrated effect size distribution.',
    currentEquoriaBehavior:
      'Associated research-watch contribution to bayBlackDistribution (default zero until calibrated); never reported as causal A+, At, ASIP, or RALY allele.',
    promotionRequirement:
      'Replicated fine mapping and functional validation of the causal regulatory variant.',
    sources: ['Corbin 2020, PMC7349280', 'Druml 2018, DOI 10.17221/105/2017-CJAS'],
    legacyAliases: ['ECA22_ASIP_RALY_bayShade', 'ASIP_A+', 'ASIP_At'],
    canonicalEffectKey: 'ECA22_ASIP_RALY_bayBlackDistribution',
  }),
  watchEntry('sunshineSlc45a2Disputed', {
    title: 'Sunshine SLC45A2 disputed dilution claim',
    category: 'dilutionDisputed',
    evidenceTier: 'cCandidate',
    currentEvidence:
      'Original small founder report (Holl 2019) conflicts with 2024 WGS survey (146 heterozygotes and 390 homozygotes among 605 ordinary horses; major allele frequency >0.86 in normally colored breeds).',
    unknowns:
      'Whether c.712G>A is causal or merely common background; compound biology with Cr and Sno unestablished.',
    currentEquoriaBehavior:
      'Disputed candidate held research-only under q323/q408; excluded from ordinary foundation generation and commercial Vet DNA tests.',
    promotionRequirement:
      'Phenotype-genotype replication resolving the population-frequency contradiction.',
    sources: ['Holl 2019, PMID 31006892', 'Durward-Akhurst 2024, PMID 38600096'],
    relatedVariantIds: ['SLC45A2_Sun'],
  }),
  watchEntry('snowdropSlc45a2Lineage', {
    title: 'Snowdrop SLC45A2 lineage-limited dilution',
    category: 'dilutionLineage',
    evidenceTier: 'cCandidate',
    currentEvidence:
      'Recessive missense variant XM_001498110.4:c.449G>A (p.R150Q) reported from a single Gypsy/Vanner family with one homozygous affected mare.',
    unknowns:
      'Broad segregation outside the founder family, full homozygous expression range, portability, and Sno/Sun compound biology.',
    currentEquoriaBehavior:
      'Rare founder-line scope restricted strictly to Gypsy Vanner / Gypsy Cob per owner rulings q322 and q408; excluded from other breeds and ordinary commercial assays.',
    promotionRequirement:
      'Independent pedigree segregation and functional replication across families.',
    sources: ['Bisbee 2020, PMID 31961951, DOI 10.1111/age.12913'],
    relatedVariantIds: ['SLC45A2_Sno'],
  }),
  watchEntry('roanKitHaplotypesRn1ToRn3', {
    title: 'Classic roan KIT-region marker haplotypes RN1-RN3',
    category: 'whitePatternMarker',
    evidenceTier: 'cCandidate',
    currentEvidence:
      'Three strongly associated KIT-region marker haplotypes explain >95% of studied Quarter Horse roans but only ~50-60% in other breeds; authors note haplotypes likely do not contain the causal mutation.',
    unknowns:
      'Underlying causal roan mutation(s), RN3 homozygous status (all 60 reported carriers heterozygous), and unexplained breed families.',
    currentEquoriaBehavior:
      'Breed-scoped linked KIT haplotypes (KIT_RN1, KIT_RN2, KIT_RN3) paired with roanUnknownKit unexplained route; never called causal and never flattened to Rn.',
    promotionRequirement:
      'Identification of causal variant(s) and functional or multi-breed validation.',
    sources: ['Everts 2025, PMID 40564257', 'Everts 2025, PMID 40867714'],
    relatedVariantIds: ['KIT_RN1', 'KIT_RN2', 'KIT_RN3', 'roanUnknownKit'],
  }),
  watchEntry('eca8HokkaidoRoanAssociation', {
    title: '2026 Hokkaido Native Horse ECA8 roan GWAS signal',
    category: 'whitePatternResearch',
    evidenceTier: 'cCandidate',
    currentEvidence:
      'September 2026 GWAS of 328 Hokkaido Native Horses found a study-wide significant ECA8 signal near PIK3C3 alongside a KIT signal; neither lead SNP classified every roan.',
    unknowns:
      'Causal variant, replication outside Hokkaido Native Horses, small-genotype-class sensitivity, and interaction with KIT.',
    currentEquoriaBehavior:
      'Candidate QTL metadata only; no RN4 allele and no causal PIK3C3 allele may be created or disclosed.',
    promotionRequirement: 'Independent replication and causal fine-mapping.',
    sources: ['Tanaka 2026, DOI 10.1294/jes.37.85, PMC13593601'],
    canonicalEffectKey: 'ECA8_roanAssociation',
  }),
  watchEntry('unexplainedClassicRoan', {
    title: 'Unexplained classic roan lineages',
    category: 'whitePatternUnresolved',
    evidenceTier: 'qQuantitativeOrUnresolved',
    currentEvidence:
      'Substantial proportion of classic roan horses outside North American stock breeds are negative for RN1, RN2, and RN3 markers.',
    unknowns:
      'Number, genomic locations, and causal mechanisms of remaining classic roan variants.',
    currentEquoriaBehavior:
      'Preserved via roanUnknownKit sentinel and quantitative roan liability without guessing RN1-RN3 markers.',
    promotionRequirement: 'Mapped and validated additional roan causal variants or haplotypes.',
    sources: ['Everts 2025, PMID 40564257', 'Everts 2025, PMID 40867714'],
    relatedVariantIds: ['roanUnknownKit'],
  }),
  watchEntry('kitW37ToW39Emerging', {
    title: 'Emerging KIT dominant-white candidates W37-W39',
    category: 'whitePatternCandidate',
    evidenceTier: 'cCandidate',
    currentEvidence:
      '2025 reports of W37 (Anglo-Arabian/Zangersheide family in cis with W35), W38 (small Warmblood family), and W39 (single stock-type mare) with in-silico predicted impact.',
    unknowns: 'Homozygous viability, penetrance distributions, and broader population prevalence.',
    currentEquoriaBehavior:
      'Lineage-bound candidate records (W37 generated only as KIT_W35_W37). W37, W38 and W39 each have a provider trait page, read as an archived copy and recorded as a non-gating observation; no dedicated commercial offer is verified. No disclosure or founder promotion.',
    promotionRequirement:
      'Independent family segregation and expanded birth/zygosity observations.',
    sources: [
      'Obradovic 2025, PMID 40218308, PMC11987815',
      'https://web.archive.org/web/20260426155054/https://etalondx.com/horse-genetics/horse-color/dominant-white-37-w37/',
      'https://web.archive.org/web/20260426155053/https://etalondx.com/horse-genetics/horse-color/dominant-white-38-w38/',
      'https://web.archive.org/web/20260426155055/https://etalondx.com/horse-genetics/horse-color/dominant-white-39-w39/',
    ],
    lastReviewed: '2026-12-25',
    relatedVariantIds: ['KIT_W37', 'KIT_W38', 'KIT_W39'],
  }),
  watchEntry('emergingWhitePatternVariants', {
    title: 'Unassigned de novo white-pattern variants',
    category: 'whitePatternCandidate',
    evidenceTier: 'cCandidate',
    currentEvidence:
      'De novo KIT, MITF, PAX3, and HPS5 white-spotting mutations continue to arise in individual horse families.',
    unknowns:
      'Causality, penetrance, and official nomenclature for each newly observed family variant.',
    currentEquoriaBehavior:
      'Store any uncurated de novo variant as unknownVariant without auto-assigning W40 or creating a commercial test.',
    promotionRequirement:
      'Peer-reviewed segregation/functional evidence and accepted nomenclature.',
    sources: ['McFadden 2024, PMC10854722', 'Obradovic 2025, PMID 40218308'],
  }),
  watchEntry('tyrp1BrownResearch', {
    title: 'TYRP1 equine brown candidate research',
    category: 'pigmentCandidate',
    evidenceTier: 'cCandidate',
    currentEvidence:
      'Equine expression/candidate literature exists, but no validated equine TYRP1 brown allele is established.',
    unknowns:
      'Whether any equine TYRP1 variant causally explains seal-brown or brown coat phenotypes.',
    currentEquoriaBehavior:
      'Research-watch note only; bay/seal-brown phenotypes remain quantitative bayBlackDistribution with zero TYRP1 game calls.',
    promotionRequirement: 'Replicated causal equine TYRP1 variant with pedigree segregation.',
    sources: ['EQUORIA_GENETICS_MASTER_SPEC §4.1 & §18.3 (2026-10-30)'],
  }),
  watchEntry('unexplainedCurlyHorses', {
    title: 'Unresolved curly-coat lineages beyond KRT25 and SP6',
    category: 'hairStructureUnresolved',
    evidenceTier: 'qQuantitativeOrUnresolved',
    currentEvidence:
      'KRT25 and SP6 explain many North American curly horses, but locus heterogeneity leaves additional curly horses unexplained; equine FGF5 longhair is also unproven (donkey data only).',
    unknowns: 'Additional curly loci, inheritance modes, and breed-specific frequencies.',
    currentEquoriaBehavior:
      'Observed unknownCurly phenotype only; never create generic RecessiveCurly cu or equine FGF5 alleles, and keep KRT25/SP6 disabled for breeds lacking provenance.',
    promotionRequirement:
      'Mapped causal variant and replicated segregation in non-KRT25/non-SP6 curly families.',
    sources: ['Morgenthaler 2017, PMID 29141579', 'Thomer 2018, PMID 29686323'],
    relatedVariantIds: ['CURLY_KRT25', 'CURLY_SP6'],
    legacyAliases: ['RecessiveCurly_cu', 'FGF5_longhair'],
  }),
  watchEntry('unresolvedPigmentModifiers', {
    title: 'Flaxen, pangare, sooty, and rabicano unresolved modifiers',
    category: 'pigmentModifiers',
    evidenceTier: 'qQuantitativeOrUnresolved',
    currentEvidence:
      'Phenotypic, pedigree, and population aggregation evidence varies in strength across breeds, with no validated single-locus Mendelian alleles.',
    unknowns:
      'Underlying causal variants, locus heterogeneity, and exact multi-breed heritabilities.',
    currentEquoriaBehavior:
      'Modeled as evidence-coded quantitative liabilities (with sooty fixed for life per q418); never printed as f/f, Pa, STY, or Rb DNA results.',
    promotionRequirement:
      'Quantitative heritability/segregation estimates and mapped causal or robust QTL evidence.',
    sources: ['UC Davis VGL Horse Coat Color Resources', 'EQUORIA_GENETICS_MASTER_SPEC §5 & §18.3'],
    legacyAliases: ['Flaxen_f', 'Pangare_Pa', 'Sooty_STY', 'Rabicano_Rb'],
  }),
  watchEntry('maneLengthAndStructure', {
    title: 'Mane length and structure quantitative GWAS',
    category: 'hairStructureQuantitative',
    evidenceTier: 'qQuantitativeOrUnresolved',
    currentEvidence:
      '14th International Havemeyer Horse Genome Workshop abstract reported high genomic heritability and a candidate region for mane length in Icelandic horses.',
    unknowns: 'Fine-mapped causal variants and portability outside Icelandic horses.',
    currentEquoriaBehavior:
      'Modeled as continuous quantitative mane/tail breeding values separated from management/clipping/damage.',
    promotionRequirement:
      'Peer-reviewed full mapping and functional validation before any molecular promotion.',
    sources: ['14th International Havemeyer Horse Genome Workshop mane length abstract'],
  }),
  watchEntry('dragonMane', {
    title: 'Dragon Mane within-mane growth contrast project',
    category: 'hairStructureResearch',
    evidenceTier: 'cCandidate',
    currentEvidence:
      'Active 2026 NAISS/SLU project (project 39167) investigating an apparently inherited within-mane growth contrast phenotype.',
    unknowns: 'Causal locus, regulatory mechanism, inheritance model, and breed scope.',
    currentEquoriaBehavior:
      'Research-watch phenotype metadata only; never generated as a molecular allele or disclosed in DNA tests.',
    promotionRequirement: 'Published, peer-reviewed, replicated molecular result.',
    sources: ['NAISS/SLU Dragon Mane project 39167 (2026)'],
  }),
  watchEntry('japaneseG2GrayLineage2026', {
    title: '2026 Japanese Thoroughbred G2 gray lineage and CNV workflow',
    category: 'grayProvenance',
    evidenceTier: 'aValidatedCausal',
    currentEvidence:
      'Peer-reviewed 2026 study identified a distinct rare STX17 G2 lineage in Japanese Thoroughbreds and a practical copy-number typing workflow.',
    unknowns: 'Broader G2 origin and frequency distribution across non-studied breeds.',
    currentEquoriaBehavior:
      'Refines provenance and assay-workflow metadata on existing STX17_G2 without creating a fourth gray allele.',
    promotionRequirement:
      'No new allele promotion needed; update population frequency tables as peer-reviewed data accumulate.',
    sources: ['Kawate 2026, PMID 42435135', 'Rubin 2024, PMID 39209879'],
    relatedVariantIds: ['STX17_G2'],
  }),
];

export const researchWatchRegistry = deepFreeze(
  Object.fromEntries(watchEntries.map(entry => [entry.watchId, entry])),
);

/**
 * Retrieve a frozen research-watch record by watchId, or null when unknown.
 *
 * @param {string} watchId
 * @returns {object|null}
 */
export function getResearchWatchEntry(watchId) {
  return typeof watchId === 'string' && Object.hasOwn(researchWatchRegistry, watchId)
    ? researchWatchRegistry[watchId]
    : null;
}

/**
 * Resolve a legacy or retired field/effect alias (such as
 * `ECA22_ASIP_RALY_bayShade`) to its canonical research-watch record without
 * promoting it to a causal allele (master spec §17).
 *
 * @param {string} alias
 * @returns {object|null}
 */
export function findResearchWatchByLegacyAlias(alias) {
  if (typeof alias !== 'string') {
    return null;
  }
  return (
    Object.values(researchWatchRegistry).find(entry => entry.legacyAliases.includes(alias)) ?? null
  );
}

/**
 * Whether a research-watch item is strictly blocked from entering ordinary
 * foundation generation, causal-allele promotion, and commercial DNA tests.
 *
 * @param {string} watchId
 * @returns {boolean}
 */
export function isResearchWatchBlockedFromGameplay(watchId) {
  const entry = getResearchWatchEntry(watchId);
  if (!entry) {
    return true;
  }
  return (
    !entry.promotedToCausalAllele &&
    !entry.canEnterFoundationGeneration &&
    !entry.canEnterDnaTestResults
  );
}

/**
 * Owner-excluded fatal disease-only variants preserved strictly as peer-reviewed
 * biological reference records under owner rulings q410 and q394. Never present
 * in variantRegistry, never selectable in gameplay, never disclosable in Vet
 * coat-color assays, and never wired to any health execution hook.
 */
export const ownerExcludedBiologicalReferences = deepFreeze({
  MYO5A_LFS: {
    referenceId: 'MYO5A_LFS',
    gene: 'MYO5A',
    chromosome: 'ECA1',
    inheritance: 'autosomalRecessive',
    gameplayExcluded: true,
    selectableInGameplay: false,
    assayDisclosable: false,
    ownerRulings: ['q410', 'q394'],
    mappings: [
      {
        assembly: 'EquCab3.0',
        sourceAccession: 'NC_009144.3',
        currentHgvs: 'NC_009144.3:g.139290592del; c.4249del; p.R1417Afs*13',
        publishedHgvs: null,
      },
      {
        assembly: 'EquCab2.0',
        sourceAccession: null,
        currentHgvs: null,
        publishedHgvs: 'g.138235715del',
      },
    ],
    sources: ['Brooks 2010, PMID 20419149', 'OMIA MYO5A record'],
    note: 'Preserved solely as biological reference provenance; permanently excluded from gameplay coat genetics under q410 and q394.',
  },
  ST14_NFS: {
    referenceId: 'ST14_NFS',
    gene: 'ST14',
    chromosome: 'ECA7',
    inheritance: 'autosomalRecessive',
    gameplayExcluded: true,
    selectableInGameplay: false,
    assayDisclosable: false,
    ownerRulings: ['q410', 'q394'],
    mappings: [
      {
        assembly: 'EquCab3.0',
        sourceAccession: 'NC_009150.3',
        currentHgvs: 'NC_009150.3:g.39710628G>T; c.388G>T; p.E130*',
        publishedHgvs: 'c.388G>T; p.E130*',
      },
    ],
    sources: ['Bauer 2017, PMID 28235824', 'OMIA 002096-9796'],
    note: 'Preserved solely as biological reference provenance; permanently excluded from gameplay coat genetics under q410 and q394.',
  },
  IKBKG_IP: {
    referenceId: 'IKBKG_IP',
    gene: 'IKBKG',
    chromosome: 'ECAX',
    inheritance: 'xLinkedDominant',
    gameplayExcluded: true,
    selectableInGameplay: false,
    assayDisclosable: false,
    ownerRulings: ['q410', 'q394'],
    mappings: [
      {
        assembly: 'EquCab3.0',
        sourceAccession: 'NC_009175.3',
        currentHgvs: 'NC_009175.3:g.126898409C>T; c.184C>T; p.R62*',
        publishedHgvs: 'c.184C>T; p.R62*',
      },
    ],
    sources: ['Towers 2013, PMID 24324710, PMC3852476'],
    note: 'Preserved solely as biological reference provenance; permanently excluded from gameplay coat genetics under q410 and q394.',
  },
});

/**
 * Explicit audit log of the Equoria-8xxnf.5 registry authority reconciliations
 * resolved in Equoria-8xxnf.10 without editing the owner-only Design Bible.
 */
export const registryAuthorityReconciliations = deepFreeze({
  kitW17OneBaseDifference: {
    variantIds: ['KIT_W17_E667D', 'KIT_W17_L674P'],
    followedSource: 'OMIA 000209-9796; Tozaki 2020 (PMID 33376443); owner ruling q393',
    followedCoordinate: 'NC_009146.3:g.79548264T>A',
    followedCodingHgvs: 'c.2001A>T',
    vaultTableCoordinate: 'NC_009146.3:g.79548265T>A',
    vaultTableCodingHgvs: 'c.2000A>T',
    rationale:
      'On minus-strand KIT, codon 674 base 2 (c.2021T>C, p.L674P) sits at g.79548244; codon 667 wobble base 3 (c.2001A>T, p.E667D) lies 20 bp upstream at g.79548264 (whereas c.2000A>T would alter codon 667 base 2 to p.E667V). Difference documented without editing the read-only Design Bible.',
  },
  slc24a5TigerEyeEvidenceTier: {
    variantIds: ['SLC24A5_TE1', 'SLC24A5_TE2'],
    followedSource: 'equine_variant_registry_precision_audit_2026.md; Mack 2017 (PMID 28655738)',
    followedTier: 'bStrongAssociation',
    masterSpecSummaryLabel: 'A',
    precisionAuditLabel: 'B',
    rationale:
      'Consistent with the registry conservative-tier rule, TE1 and TE2 take bStrongAssociation from the precision audit while preserving the master-spec summary difference in evidence notes.',
  },
  slc45a2SnowdropFounderScope: {
    variantIds: ['SLC45A2_Sno'],
    ownerRulings: ['q322', 'q408'],
    followedTier: 'cCandidate',
    foundationGeneration: 'lineageBound',
    documentedBreeds: ['Gypsy Vanner', 'Gypsy Cob', 'Gypsy horse'],
    rationale:
      'Single-family scientific provenance (Bisbee 2020, PMID 31961951) is preserved at cCandidate and research-only assay status, while owner rulings q322 and q408 authorize rare founder-line scope strictly in Gypsy Vanner / Gypsy Cob.',
  },
  slc24a5Te1CodingHgvs: {
    variantIds: ['SLC24A5_TE1'],
    vaultValue: 'c.272A>T (p.F91Y)',
    status: 'asPublishedInconsistent',
    vaultSources: [
      'equine_variant_registry_precision_audit_2026.md',
      'EQUORIA_GENETICS_MASTER_SPEC §4.2',
    ],
    rationale:
      'Phenylalanine (TTY) to tyrosine (TAY) changes the second codon base from T to A, so p.F91Y needs c.272T>A, not c.272A>T. The genomic record (g.143145865A>T) is unaffected. The registry asserts only p.F91Y until a corrected spec row exists; the Design Bible is not edited (q393 precedent: the spec owner corrects it).',
  },
  mitfMacchiatoCodingHgvs: {
    variantIds: ['MITF_Mac'],
    vaultValue: 'c.629A>G (p.N310S)',
    status: 'asPublishedInconsistent',
    vaultSources: ['equine_variant_registry_precision_audit_2026.md'],
    rationale:
      'Codon 310 spans c.928-930, so p.N310S (AAT to AGT) is c.929A>G. On the same MITF transcript SW3 c.837 maps to g.21567245 and SW7 c.949 to g.21559953, which bracket g.21564980, so c.629 cannot be right. The genomic record (g.21564980T>C) is unaffected. The registry asserts only p.N310S until a corrected spec row exists; the Design Bible is not edited.',
  },
  kitRoanMarkerBreedScope: {
    variantIds: ['KIT_RN1', 'KIT_RN2', 'KIT_RN3'],
    ownerRulings: ['q428'],
    followedScope: {
      KIT_RN1: ['American Quarter Horse'],
      KIT_RN2: ['American Quarter Horse', 'American Paint Horse'],
      KIT_RN3: ['American Quarter Horse', 'American Paint Horse'],
    },
    rationale:
      'Master spec §18.3 makes RN1-RN3 breed-scoped associated haplotypes, and q428 keeps out genes a breed does not have. The Vault says RN1 occurs in "multiple breeds" but names only the American Quarter Horse, so RN1 is not seeded elsewhere; roans in other breeds whose seed file allows Rn use roanUnknownKit. No marker is eligible in a breed whose seed file allows only rn/rn.',
  },
});
