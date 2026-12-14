/**
 * appearanceVariantRegistry.mjs
 *
 * The evidence-aware molecular variant registry (genetics master spec §3-§4,
 * Equoria-8xxnf slice 1). Each entry is one real sequence or structural change,
 * keyed by a stable variantId that is never a display label or a coordinate.
 * A horse stores calls to these ids on phased chromosome copies
 * (appearanceGenome.mjs); familiar shorthand such as `Cr/Prl` is derived.
 *
 * Scope of slice 1: the variants the game already uses, the real records they
 * map to, the sentinels that keep vague legacy values honest, and the KIT
 * records needed for the known cis haplotypes. Nothing here changes what
 * players see, how foals are bred, or how colors are named.
 *
 * Coordinates are transcribed from the master spec. They carry
 * verificationStatus 'UNVERIFIED' unless the spec records a stronger status;
 * Equoria has not re-verified them against the assemblies.
 *
 * Rules the shape enforces:
 *   - Gene membership never implies incompatibility. Two calls conflict on one
 *     chromosome copy only when their sites overlap (cisIncompatibilityReason)
 *     or the registry declares them alternative states (incompatibleWith).
 *   - Absent homozygotes are 'UNOBSERVED' or 'UNKNOWN', never lethal.
 */

import { mapping, sentinel, variant } from './appearanceVariantBuilders.mjs';
import { whitePatternVariants } from './appearanceWhitePatternVariants.mjs';

export const registryVersion = 2;

const stx17Segment = { start: 6625295, end: 6629872 };

const entries = [
  // §4.1 base pigment
  variant('MC1R_e', 'MC1R', 'ECA3', {
    specAccession: true,
    start: 36979560,
    ref: 'C',
    alt: 'T',
    publishedHgvs: 'c.248C>T',
    evidence: 'A',
    citation: 'Marklund 1996, PMID 8995760',
    hom: 'observedViable',
    scope: 'BROAD',
    range: 'Chestnut base when biallelic with e or eA',
  }),
  variant('MC1R_eA', 'MC1R', 'ECA3', {
    specAccession: true,
    start: 36979562,
    ref: 'G',
    alt: 'A',
    publishedHgvs: 'c.250G>A',
    evidence: 'A',
    citation: 'PMID 11086549',
    hom: 'UNKNOWN',
    families: ['Belgian Draft'],
    range: 'Compound red with e',
  }),
  variant('ASIP_a', 'ASIP', 'ECA22', {
    specAccession: true,
    callKind: 'INDEL',
    start: 26067463,
    end: 26067473,
    currentHgvs: 'NM_001164017.1:c.187_197del',
    publishedHgvs: 'c.191_201del',
    evidence: 'A',
    citation: 'Rieder 2001, PMID 11353392; mapping OMIA/Mura 2022',
    hom: 'observedViable',
    scope: 'BROAD',
    range: 'On E/_, biallelic deletion permits body-wide black',
  }),

  // §4.2 dilutions and iris effects
  variant('SLC45A2_Cr', 'SLC45A2', 'ECA21', {
    specAccession: true,
    start: 31690653,
    ref: 'G',
    alt: 'A',
    currentHgvs: 'c.601G>A (p.D201N)',
    publishedHgvs: 'p.D153N',
    evidence: 'A',
    citation: 'Mariat 2003, PMID 12605854',
    hom: 'observedViable',
    scope: 'BROAD',
    range: 'One-copy cream; two-copy double-cream',
  }),
  variant('SLC45A2_Prl', 'SLC45A2', 'ECA21', {
    specAccession: true,
    start: 31709690,
    ref: 'G',
    alt: 'A',
    currentHgvs: 'c.1129G>A (p.A377T)',
    publishedHgvs: 'c.985G>A (p.A329T)',
    evidence: 'A',
    citation: 'Sevane 2019, PMID 30968968; Holl 2019, PMID 31006892',
    hom: 'observedViable',
    range: 'Expresses in Prl/Prl and trans Cr/Prl',
  }),
  variant('SLC45A2_Sun', 'SLC45A2', 'ECA21', {
    specAccession: true,
    start: 31705404,
    ref: 'G',
    alt: 'A',
    currentHgvs: 'c.712G>A (p.G238R)',
    publishedHgvs: 'c.568G>A (p.G190R)',
    evidence: 'D',
    detection: 'researchMethodOnly',
    citations: ['Holl 2019, PMID 31006892', 'Durward-Akhurst 2024, PMID 38600096'],
    evidenceNotes:
      'Disputed causality: Durward-Akhurst 2024 WGS found 146 heterozygotes and 390 homozygotes among 605 ordinary horses; research-only under q323/q408.',
    hom: 'UNKNOWN',
    generation: 'researchOnly',
    model: 'slc45a2Sunshine',
    range: 'Proposed dilution; causality disputed',
  }),
  variant('SLC45A2_Sno', 'SLC45A2', 'ECA21', {
    specAccession: true,
    start: 31688649,
    ref: 'G',
    alt: 'A',
    currentHgvs: 'XM_001498110.4:c.449G>A (p.R150Q)',
    publishedHgvs: 'c.305G>A (p.R102Q; EquCab2 transcript)',
    evidence: 'B/C',
    detection: 'researchMethodOnly',
    citation: 'Bisbee 2020, PMID 31961951; mapping OMIA',
    evidenceNotes:
      'Single Gypsy/Vanner family discovery; owner rulings q322 and q408 authorize rare founder-line scope strictly in Gypsy Vanner / Gypsy Cob without cross-breed generalization.',
    hom: 'observedViable',
    generation: 'lineageBound',
    model: 'slc45a2Snowdrop',
    scope: 'LINEAGE',
    families: ['Gypsy Vanner', 'Gypsy Cob'],
    range: 'Rare lineage-limited dilution',
  }),
  variant('SLC36A1_Ch', 'SLC36A1', 'ECA14', {
    start: 26012449,
    ref: 'G',
    alt: 'C',
    publishedHgvs: 'c.188C>G',
    evidence: 'A',
    citation: 'Cook 2008, PMID 18802473',
    hom: 'observedViable',
    range: 'Dilutes red and black; freckled skin; eyes mature to amber',
  }),
  variant('TBX3_D', 'TBX3', 'ECA8', {
    callKind: 'INSERTION',
    start: 20665796,
    end: 20665808,
    publishedHgvs: 'g.[20665796_20665797insCCTTCTGGC;20665807_20665808ins[1609]]',
    evidence: 'A',
    citation: 'Imsland 2016, PMID 26691985',
    hom: 'observedViable',
    site: 'tbx3DunRegulatory',
    incompatibleWith: ['TBX3_nd1'],
    range: 'Body dilution plus primitive markings',
  }),
  variant('TBX3_nd1', 'TBX3', 'ECA8', {
    callKind: 'INSERTION',
    preferred: null,
    mappings: [mapping('UNMAPPED', { publishedHgvs: '8-bp insertion plus downstream ins[1610]' })],
    evidence: 'A',
    citation: 'Imsland 2016, PMID 26691985',
    hom: 'observedViable',
    site: 'tbx3DunRegulatory',
    incompatibleWith: ['TBX3_D'],
    range: 'No dilution; primitive markings may remain',
  }),
  variant('PMEL_Z', 'PMEL', 'ECA6', {
    start: 74569773,
    ref: 'G',
    alt: 'A',
    currentHgvs: 'c.1849C>T (p.R617C)',
    publishedHgvs: 'c.1849C>T (p.R618C)',
    evidence: 'A',
    citation: 'Brunberg 2006, PMID 17029645; Andersson 2013, PMID 24086599',
    hom: 'observedViable',
    range: 'Dilutes eumelanin; cryptic on chestnut',
  }),
  variant('MFSD12_Mu', 'MFSD12', 'ECA7', {
    specAccession: true,
    callKind: 'INSERTION',
    start: 2544518,
    publishedHgvs: 'c.600dup (p.D201fs)',
    evidence: 'A',
    citation: 'Tanaka 2019, PMID 31635058',
    hom: 'observedViable',
    scope: 'breedLimited',
    families: ['Shetland', 'Miniature'],
    range: 'Recessive red-pigment dilution',
  }),
  variant('SLC24A5_TE1', 'SLC24A5', 'ECA1', {
    specAccession: true,
    start: 143145865,
    ref: 'A',
    alt: 'T',
    publishedHgvs: 'p.F91Y',
    evidence: 'B',
    citation: 'Mack 2017, PMID 28655738, PMC5555483',
    evidenceNotes:
      'Precision audit classifies TE1 as B (strong association) whereas master spec §4.2 summary lists A; registry follows the conservative B tier and preserves the split. Iris-only effect, not a general coat dilution. Vault study population: Puerto Rican Paso Fino (Equoria breed Paso Fino). The Vault coding string c.272A>T is kept as published but is internally inconsistent with p.F91Y (F to Y needs c.272T>A), so no coding HGVS is asserted; see registryAuthorityReconciliations.slc24a5Te1CodingHgvs.',
    hom: 'observedViable',
    scope: 'breedLimited',
    families: ['Paso Fino'],
    range: 'Recessive/compound tiger-eye iris pigmentation; little or no coat effect',
  }),
  variant('SLC24A5_TE2', 'SLC24A5', 'ECA1', {
    specAccession: true,
    callKind: 'INDEL',
    start: 143129074,
    end: 143129702,
    publishedHgvs: 'g.143129074_143129702del (629-bp deletion)',
    evidence: 'B',
    citation: 'Mack 2017, PMID 28655738, PMC5555483',
    evidenceNotes:
      'Precision audit classifies TE2 as B (strong association) whereas master spec §4.2 summary lists A; registry follows the conservative B tier and preserves the split. Iris-only effect in biallelic or TE1/TE2 compound states, not a general coat dilution.',
    hom: 'observedViable',
    scope: 'breedLimited',
    families: ['Paso Fino'],
    range:
      'Recessive/compound tiger-eye iris pigmentation with TE1 or TE2; little or no coat effect',
  }),

  // §4.3 gray: copy number of one STX17 segment
  variant('STX17_G2', 'STX17', 'ECA25', {
    callKind: 'CNV',
    ...stx17Segment,
    evidence: 'A',
    citations: ['Rubin 2024, PMID 39209879', 'Kawate 2026, PMID 42435135'],
    evidenceNotes:
      'Distinct rare Japanese Thoroughbred G2 lineage and copy-number workflow documented by Kawate 2026 (no fourth gray allele). Assay caveat (Rubin 2024): routine copy-number counts may not separate G1/G3 from G2/G2 without confirmatory methods.',
    hom: 'observedViable',
    copyNumber: 2,
    site: 'stx17CnvSegment',
    incompatibleWith: ['stx17GrayUnknownCopyNumber'],
    range: 'Slow graying',
  }),
  variant('STX17_G3', 'STX17', 'ECA25', {
    callKind: 'CNV',
    ...stx17Segment,
    evidence: 'A',
    citation: 'Rubin 2024, PMID 39209879',
    evidenceNotes:
      'Assay caveat (Rubin 2024): total copy-number testing may not separate G1/G3 from G2/G2 without confirmatory methods.',
    hom: 'observedViable',
    copyNumber: 3,
    site: 'stx17CnvSegment',
    incompatibleWith: ['stx17GrayUnknownCopyNumber'],
    range: 'Faster average graying',
  }),
  // The STX17 duplication is causal (Rubin 2024), but this legacy state is not a
  // molecular call: the copy number was never recorded, so it is gameplay-only.
  sentinel('stx17GrayUnknownCopyNumber', 'ECA25', {
    gene: 'STX17',
    region: 'eca25Stx17',
    evidence: 'LEGACY',
    citation: 'Rubin 2024, PMID 39209879; legacy G allele, copy number never recorded',
    hom: 'observedViable',
    model: 'stx17Gray',
    site: 'stx17CnvSegment',
    incompatibleWith: ['STX17_G2', 'STX17_G3'],
    range: 'Gray; speed unknown until copy number is known',
  }),

  ...whitePatternVariants,

  // §4.7 hair structure and X-linked brindle
  variant('CURLY_KRT25', 'KRT25', 'ECA11', {
    specAccession: true,
    start: 21962991,
    ref: 'G',
    alt: 'A',
    publishedHgvs: 'c.266G>A (p.R89H)',
    evidence: 'A/B',
    citations: ['Morgenthaler 2017, PMID 29141579', 'Thomer 2018, PMID 29686323'],
    evidenceNotes:
      'Autosomal dominant curly coat with variable hair-density reduction; epistatic over SP6 curl quality. Locus heterogeneity exists; breeds lacking documented curly provenance remain disabled. The Vault names no study breed; the Equoria scope is American Bashkir Curly, the breed defined by this coat.',
    hom: 'observedViable',
    scope: 'breedLimited',
    families: ['American Bashkir Curly'],
    range: 'Dominant curly coat with variable hair-density reduction; epistatic over SP6',
  }),
  variant('CURLY_SP6', 'SP6', 'ECA11', {
    specAccession: true,
    start: 24096309,
    ref: 'C',
    alt: 'T',
    publishedHgvs: 'c.1090G>A (p.G364S)',
    evidence: 'A/B',
    citations: ['Thomer 2018, PMID 29686323', 'OMIA 002175-9796'],
    evidenceNotes:
      'Autosomal dominant curly coat typically without KRT25-type hair-density reduction when KRT25 mutant is absent; breeds lacking documented curly provenance remain disabled.',
    hom: 'observedViable',
    scope: 'breedLimited',
    families: ['American Bashkir Curly'],
    range: 'Dominant curly coat without KRT25-type density reduction when KRT25 variant is absent',
  }),
  variant('MBTPS2_BR1', 'MBTPS2', 'ECAX', {
    specAccession: true,
    start: 17286855,
    ref: 'T',
    alt: 'C',
    currentHgvs: 'c.1340+4T>C',
    publishedHgvs: 'c.1437+4T>C',
    evidence: 'A/B',
    citation: 'Murgiano 2016, PMID 27449517, DOI 10.1534/g3.116.032433',
    hom: 'UNKNOWN',
    range: 'X-linked incomplete dominant vertical hair-texture/pigment striping',
  }),
];

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/**
 * Haplotypes reported with several variants on one chromosome copy (spec §4.4).
 * foundationGeneration says whether a founder may be generated carrying the
 * whole haplotype; component variants marked haplotypeOnly or carrying a
 * generationHaplotypeId are generated only through their haplotype.
 *
 * Each entry becomes knownCisWith, which founders and meiosis enforce, so list
 * only a set the evidence supports as a whole (Equoria-j7de4). Do not add every
 * set a phasing study assigned: W20+W32+W35 here would always pack that triple
 * and never give W20 opposite W32+W35, which McFadden 2024 also reports.
 */
const HAPLOTYPES = {
  KIT_W17: {
    chromosome: 'ECA3',
    variantIds: ['KIT_W17_E667D', 'KIT_W17_L674P'],
    note: 'W17 is one two-missense haplotype',
    foundationGeneration: 'lineageBound',
  },
  KIT_W20_W22: {
    chromosome: 'ECA3',
    variantIds: ['KIT_W20', 'KIT_W22'],
    note: 'W22 documented with W20 in cis',
    foundationGeneration: 'ALLOWED',
  },
  KIT_W32_W35: {
    chromosome: 'ECA3',
    variantIds: ['KIT_W32', 'KIT_W35'],
    note: 'W35 may be cis with W32',
    foundationGeneration: 'ALLOWED',
  },
  KIT_W35_W37: {
    chromosome: 'ECA3',
    variantIds: ['KIT_W35', 'KIT_W37'],
    note: 'W37 seen only with one W35 in one family: likely in phase, not directly phased',
    foundationGeneration: 'lineageBound',
  },
};

const byId = Object.fromEntries(entries.map(e => [e.variantId, e]));
for (const hap of Object.values(HAPLOTYPES)) {
  for (const a of hap.variantIds) {
    for (const b of hap.variantIds) {
      if (a !== b && !byId[a].knownCisWith.includes(b)) {
        byId[a].knownCisWith.push(b);
      }
    }
  }
}

export const variantRegistry = deepFreeze(byId);
export const knownCisHaplotypes = deepFreeze(HAPLOTYPES);

/**
 * The units a founder generator may draw: single variants that are not tied to
 * a haplotype, plus whole haplotypes. W17 components and W37 never appear alone.
 * Research-only variants (Sunshine) join only in research mode (spec §4.2).
 * Every unit carries its founder populations, so a lineageBound unit is never
 * drawn without knowing which population owns it.
 *
 * @param {{ includeResearchOnly?: boolean }} [options]
 * @returns {Array<{ unitId: string, variantIds: string[], foundationGeneration: string, breedsOrFamilies: string[] }>}
 */
export function listFoundationGenerationUnits({ includeResearchOnly = false } = {}) {
  const generatable = new Set(['ALLOWED', 'lineageBound']);
  if (includeResearchOnly) {
    generatable.add('researchOnly');
  }
  const singles = Object.values(variantRegistry)
    .filter(
      e =>
        !e.isSentinel &&
        e.generationHaplotypeId === null &&
        generatable.has(e.foundationGeneration),
    )
    .map(e => ({
      unitId: e.variantId,
      variantIds: [e.variantId],
      foundationGeneration: e.foundationGeneration,
      breedsOrFamilies: [...e.breedsOrFamilies],
    }));
  const haplotypes = Object.entries(knownCisHaplotypes)
    .filter(([, hap]) => generatable.has(hap.foundationGeneration))
    .map(([unitId, hap]) => ({
      unitId,
      variantIds: [...hap.variantIds],
      foundationGeneration: hap.foundationGeneration,
      breedsOrFamilies: [
        ...new Set(hap.variantIds.flatMap(id => variantRegistry[id].breedsOrFamilies)),
      ],
    }));
  return [...singles, ...haplotypes];
}

/**
 * Build a new frozen registry combining the canonical variantRegistry with
 * additional data-only VariantRegistryEntry records (spec §18.4). Does not
 * mutate the canonical registry.
 *
 * @param {Array<object>} extraEntries
 * @returns {Readonly<Record<string, object>>}
 */
export function createExtendedVariantRegistry(extraEntries = []) {
  const merged = { ...variantRegistry };
  for (const entry of extraEntries) {
    if (!entry || typeof entry.variantId !== 'string' || entry.variantId.trim() === '') {
      throw new Error(
        'createExtendedVariantRegistry: each extra entry must carry a non-empty variantId',
      );
    }
    if (Object.hasOwn(merged, entry.variantId)) {
      throw new Error(`createExtendedVariantRegistry: duplicate variantId ${entry.variantId}`);
    }
    merged[entry.variantId] = deepFreeze(JSON.parse(JSON.stringify(entry)));
  }
  return Object.freeze(merged);
}

/**
 * @param {string} variantId
 * @param {Record<string, object>} [registry]
 * @returns {object|null} the frozen registry entry, or null when unknown
 */
export function getVariant(variantId, registry = variantRegistry) {
  return Object.hasOwn(registry, variantId) ? registry[variantId] : null;
}

function preferredIntervals(entry) {
  if (Array.isArray(entry.markerLoci) && entry.markerLoci.length > 0) {
    return entry.markerLoci.filter(locus => locus.startBp !== null && locus.endBp !== null);
  }
  if (entry.preferredMappingAssembly === null) {
    return [];
  }
  const m = entry.mappings.find(x => x.assembly === entry.preferredMappingAssembly);
  return m && m.startBp !== null ? [m] : [];
}

/**
 * Why two calls cannot sit on the same chromosome copy, or null when they can.
 * Same gene is never a reason. An inversion does not conflict with the variants
 * it spans. Multi-site linked marker haplotypes check their discrete markerLoci
 * rather than spanning intervening non-marker bases.
 *
 * @param {string} a - variantId
 * @param {string} b - variantId
 * @param {{ registry?: Record<string, object> }} [options]
 * @returns {'declaredIncompatible'|'overlappingSite'|null}
 */
export function cisIncompatibilityReason(a, b, { registry = variantRegistry } = {}) {
  const ea = getVariant(a, registry);
  const eb = getVariant(b, registry);
  for (const [id, e] of [
    [a, ea],
    [b, eb],
  ]) {
    if (!e) {
      throw new Error(`Unknown variantId: ${id}`);
    }
  }
  if (ea.incompatibleWith.includes(b)) {
    return 'declaredIncompatible';
  }
  if (ea.chromosome === null || ea.chromosome !== eb.chromosome) {
    return null;
  }
  if (ea.callKind === 'INVERSION' || eb.callKind === 'INVERSION') {
    return null;
  }
  const intervalsA = preferredIntervals(ea);
  const intervalsB = preferredIntervals(eb);
  if (intervalsA.length === 0 || intervalsB.length === 0) {
    return null;
  }
  for (const ia of intervalsA) {
    for (const ib of intervalsB) {
      if (ia.startBp <= ib.endBp && ib.startBp <= ia.endBp) {
        return 'overlappingSite';
      }
    }
  }
  return null;
}
