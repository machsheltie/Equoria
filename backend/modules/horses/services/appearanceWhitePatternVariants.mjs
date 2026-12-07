/**
 * appearanceWhitePatternVariants.mjs
 *
 * KIT-region and other white-pattern records for the appearance variant
 * registry (genetics master spec §4.4-§4.6, Equoria-8xxnf slice 1). Coordinates
 * are transcribed from the master spec and are notIndependentlyVerified unless
 * marked otherwise. Read them through appearanceVariantRegistry.mjs, not directly.
 *
 * W17 follows the corrected OMIA record (review round 1): L674P is
 * g.79548244A>G and E667D is g.79548264T>A, in cis; W30 is the alternative
 * g.79548244A>T (L674H) at the same site. The master spec's W17 row is wrong.
 */

import {
  ACCESSION,
  mapping,
  sentinel,
  splash,
  studyObservation,
  variant,
} from './appearanceVariantBuilders.mjs';
import { dominantWhiteVariants } from './appearanceDominantWhiteVariants.mjs';

const KIT = { region: 'eca3KitRegion', specAccession: true };

/** McFadden 2024 HPS5 cohort (spec §2 example; literature audit §HPS5). */
const mcfadden2024 = {
  sourceId: 'McFadden 2024, DOI 10.1016/j.livsci.2024.105454',
  population: 'McFadden 2024 multi-breed HPS5 cohort',
  phenotypeMetric: 'Mean white-score difference in heterozygotes vs non-carriers',
  units: 'white-score points',
  transportability: 'studyOnly',
};

export const whitePatternVariants = [
  // §4.4 KIT region
  variant('KIT_SB1', 'KIT', 'ECA3', {
    ...KIT,
    start: 79544206,
    ref: 'A',
    alt: 'T',
    evidence: 'A',
    citation: 'Brooks 2005',
    hom: 'observedViable',
    model: 'kitSabino1',
    range: 'One copy variably sabino; two copies commonly extensive/sabino-white',
  }),
  variant('KIT_TO', 'KIT', 'ECA3', {
    region: 'eca3KitRegion',
    callKind: 'INVERSION',
    evidence: 'A',
    citation: 'Brooks 2007 (EF442014); 2024 review EquCab3 mapping',
    hom: 'observedViable',
    model: 'kitTobiano',
    range: 'Tobiano; extent quantitative',
    legacyApproximation: '~43 Mb (historical cytogenetic approximation, not the interval size)',
    mappings: [
      mapping('UNMAPPED', {
        accession: 'EF442014',
        source: 'Brooks 2007 primary breakpoint accession',
        verification: 'primaryBreakpointValidated',
      }),
      mapping('EquCab2.0', {
        start: 41925230,
        end: 77663330,
        source: 'EquCab2 screening-method record',
      }),
      mapping('EquCab3.0', {
        start: 42737476,
        end: 79471993,
        source: '2024 review mapping',
        verification: 'reviewMapped',
      }),
    ],
  }),
  ...dominantWhiteVariants,
  variant('KIT_RN1', 'KIT', 'ECA3', {
    ...KIT,
    callKind: 'haplotypeMarker',
    evidence: 'C',
    detection: 'linkedMarkerAssayPossible',
    isCausalAllele: false,
    associationKind: 'linkedHaplotypeMarker',
    citation: 'Everts 2025, PMID 40564257, PMC12189688',
    evidenceNotes:
      'Associated KIT-region marker haplotype, not a causal roan mutation; never flatten to Rn. RN1/RN1 and RN1/RN2 horses observed viable. The Vault says only "multiple breeds" and names the American Quarter Horse (Everts 2025 title); no other population is listed until a Vault source names it.',
    hom: 'observedViable',
    model: 'kitClassicRoan',
    scope: 'multiBreed',
    families: ['American Quarter Horse'],
    range: 'Dominant-associated classic roan marker across multiple studied breeds',
    mappings: [
      mapping('EquCab3.0', {
        accession: ACCESSION.ECA3,
        publishedHgvs:
          'g.[79472198T>A;79533215_79533222del;79533282_79533285del;79540501G>A;79543439A>G;79588129A>T]',
      }),
    ],
    markerLoci: [
      { startBp: 79472198, endBp: 79472198, reference: 'T', alternate: 'A', hgvs: 'g.79472198T>A' },
      {
        startBp: 79533215,
        endBp: 79533222,
        reference: null,
        alternate: null,
        hgvs: 'g.79533215_79533222del',
      },
      {
        startBp: 79533282,
        endBp: 79533285,
        reference: null,
        alternate: null,
        hgvs: 'g.79533282_79533285del',
      },
      { startBp: 79540501, endBp: 79540501, reference: 'G', alternate: 'A', hgvs: 'g.79540501G>A' },
      { startBp: 79543439, endBp: 79543439, reference: 'A', alternate: 'G', hgvs: 'g.79543439A>G' },
      { startBp: 79588129, endBp: 79588129, reference: 'A', alternate: 'T', hgvs: 'g.79588129A>T' },
    ],
  }),
  variant('KIT_RN2', 'KIT', 'ECA3', {
    ...KIT,
    callKind: 'haplotypeMarker',
    evidence: 'C',
    detection: 'linkedMarkerAssayPossible',
    isCausalAllele: false,
    associationKind: 'linkedHaplotypeMarker',
    citation: 'Everts 2025, PMID 40564257, PMC12189688',
    evidenceNotes:
      'Associated KIT-region marker haplotype enriched in North American stock ancestry; authors state haplotypes likely do not include the causal mutation; never flatten to Rn. RN2/RN2 observed viable.',
    hom: 'observedViable',
    model: 'kitClassicRoan',
    scope: 'breedLimited',
    families: ['American Quarter Horse', 'American Paint Horse'],
    range: 'Dominant-associated classic roan marker in North American stock ancestry',
    mappings: [
      mapping('EquCab3.0', {
        accession: ACCESSION.ECA3,
        publishedHgvs: 'g.[79537494T>C;79548451G>A;79660650C>A;79689294A>G;79693449C>T]',
      }),
    ],
    markerLoci: [
      { startBp: 79537494, endBp: 79537494, reference: 'T', alternate: 'C', hgvs: 'g.79537494T>C' },
      { startBp: 79548451, endBp: 79548451, reference: 'G', alternate: 'A', hgvs: 'g.79548451G>A' },
      { startBp: 79660650, endBp: 79660650, reference: 'C', alternate: 'A', hgvs: 'g.79660650C>A' },
      { startBp: 79689294, endBp: 79689294, reference: 'A', alternate: 'G', hgvs: 'g.79689294A>G' },
      { startBp: 79693449, endBp: 79693449, reference: 'C', alternate: 'T', hgvs: 'g.79693449C>T' },
    ],
  }),
  variant('KIT_RN3', 'KIT', 'ECA3', {
    ...KIT,
    callKind: 'haplotypeMarker',
    evidence: 'C',
    detection: 'linkedMarkerAssayPossible',
    isCausalAllele: false,
    associationKind: 'linkedHaplotypeMarker',
    citation: 'Everts 2025, PMID 40867714, PMC12383168',
    evidenceNotes:
      'Associated KIT-region marker haplotype in Quarter/Paint samples; all 60 reported carriers were heterozygous so homozygous status remains unknown; not causal proof and never flattened to Rn.',
    hom: 'UNKNOWN',
    model: 'kitClassicRoan',
    scope: 'breedLimited',
    families: ['American Quarter Horse', 'American Paint Horse'],
    range: 'Dominant-associated classic roan marker in Quarter/Paint samples',
    mappings: [
      mapping('EquCab3.0', {
        accession: ACCESSION.ECA3,
        publishedHgvs: 'g.[79428717T>G;79656505G>A]',
      }),
    ],
    markerLoci: [
      { startBp: 79428717, endBp: 79428717, reference: 'T', alternate: 'G', hgvs: 'g.79428717T>G' },
      { startBp: 79656505, endBp: 79656505, reference: 'G', alternate: 'A', hgvs: 'g.79656505G>A' },
    ],
  }),
  sentinel('roanUnknownKit', 'ECA3', {
    gene: 'KIT',
    region: 'eca3KitRegion',
    evidence: 'Q/B',
    citations: ['Everts 2025, PMID 40564257', 'Everts 2025, PMID 40867714'],
    evidenceNotes:
      'Evidence-qualified unexplained classic-roan route for horses/breeds not explained by RN1-RN3 (~50-60% outside studied Quarter Horses); never flattened to Rn.',
    hom: 'observedViable',
    model: 'kitClassicRoan',
    detection: 'phenotypeOrBreedingEstimateOnly',
  }),
  sentinel('kitWhiteUnknownLegacy', 'ECA3', {
    gene: 'KIT',
    region: 'eca3KitRegion',
    evidence: 'LEGACY',
    citation: 'Legacy dominant white with no recorded W number',
    hom: 'UNKNOWN',
    model: 'kitWhiteSpotting',
    detection: 'phenotypeOrBreedingEstimateOnly',
  }),

  // §4.5 other white-pattern loci
  variant('EDNRB_O', 'EDNRB', 'ECA17', {
    specAccession: true,
    callKind: 'INDEL',
    start: 50503041,
    end: 50503042,
    alt: 'CT',
    publishedHgvs: 'p.I118K',
    evidence: 'A',
    citation: 'Metallinos 1998, PMID 9585428',
    hom: 'lethalConfirmed',
    range: 'Variable frame in heterozygotes',
  }),
  splash('MITF', 1, 21579201, {
    callKind: 'INDEL',
    alt: 'ATAATAACCTA',
    evidence: 'A',
    citation: 'Hauswirth 2012, PMID 22511888',
    hom: 'observedViable',
    scope: 'multiBreed',
    range: 'Splash; blue eyes',
  }),
  splash('PAX3', 2, 11199026, {
    ref: 'C',
    alt: 'T',
    evidence: 'A',
    citation: 'Hauswirth 2012; Avila 2022, PMID 36140807',
    hom: 'observedViable',
    scope: 'breedLimited',
    families: ['Paint', 'Quarter Horse'],
  }),
  splash('MITF', 3, 21567245, {
    callKind: 'INDEL',
    end: 21567249,
    evidence: 'A',
    citation: 'Hauswirth 2012',
    hom: 'UNOBSERVED',
    scope: 'breedLimited',
    families: ['Quarter Horse', 'Paint'],
  }),
  splash('PAX3', 4, 11199140, {
    ref: 'G',
    alt: 'C',
    evidence: 'A/B',
    citation: 'Hauswirth 2013, PMID 23659293',
    hom: 'UNOBSERVED',
    scope: 'LINEAGE',
    families: ['Appaloosa family'],
  }),
  splash('MITF', 5, 21503211, {
    callKind: 'INDEL',
    end: 21566617,
    evidence: 'A/B',
    citation: 'Henkel 2019, PMID 30644113',
    hom: 'UNOBSERVED',
    scope: 'breedLimited',
    families: ['Paint', 'Quarter Horse'],
    range: 'Blue eyes reported',
  }),
  splash('MITF', 6, 21551060, {
    callKind: 'INDEL',
    end: 21559770,
    evidence: 'A/B',
    citation: 'Magdesian 2020, PMID 32242630',
    scope: 'LINEAGE',
    families: ['Paint founder'],
    range: 'SW1/SW6 nearly/all-white offspring documented',
  }),
  splash('MITF', 7, 21559953, {
    callKind: 'INDEL',
    end: 21559955,
    evidence: 'A/B',
    citation: 'Patterson Rosa 2022, DOI 10.1111/age.13225',
    scope: 'LINEAGE',
    families: ['Quarter/Paint family'],
    range: 'SW1/SW7 near/all-white reported',
  }),
  splash('MITF', 8, 21555811, {
    callKind: 'INDEL',
    end: 21558139,
    alt: 'AAAT',
    evidence: 'A/B',
    citation: 'PMID 37697831',
    scope: 'LINEAGE',
    families: ['Thoroughbred family'],
    range: 'Nearly all-white carrier documented',
  }),
  splash('MITF', 9, 21559940, {
    ref: 'A',
    alt: 'T',
    evidence: 'B',
    citation: 'DOI 10.1016/j.jevs.2023.104875',
    hom: 'UNOBSERVED',
    scope: 'LINEAGE',
    families: ['PRE family'],
    range: 'Blue eyes/splash',
  }),
  splash('PAX3', 10, 11196181, {
    ref: 'C',
    alt: 'T',
    evidence: 'B',
    citation: 'DOI 10.1016/j.jevs.2023.104875',
    scope: 'LINEAGE',
    families: ['PRE family'],
    range: 'Blue eyes/splash',
  }),
  variant('MITF_Mac', 'MITF', 'ECA16', {
    start: 21564980,
    ref: 'T',
    alt: 'C',
    publishedHgvs: 'p.N310S',
    evidence: 'A',
    detection: 'researchMethodOnly',
    citations: ['Hauswirth 2012, PMID 22511888', 'PMID 23531944'],
    evidenceNotes:
      'Single-individual de novo missense in one Franches-Montagnes (Freiberger) stallion; no inheritance series, no ordinary founders, no assumed commercial assay, and unknown homozygous status. The Vault coding string c.629A>G is kept as published but is internally inconsistent with p.N310S (codon 310 is c.928-930), so no current coding HGVS is asserted; see registryAuthorityReconciliations.mitfMacchiatoCodingHgvs.',
    hom: 'UNKNOWN',
    scope: 'LINEAGE',
    families: ['Freiberger'],
    generation: 'disabled',
    range:
      'Single-case de novo dilute/white-spotted phenotype; no inheritance series or ordinary founders',
  }),
  sentinel('splashUnknownLegacy', null, {
    region: 'unplacedSplash',
    evidence: 'LEGACY',
    citation: 'Legacy splash with no recorded SW number; MITF or PAX3 unknown',
    hom: 'UNKNOWN',
    model: 'splashWhite',
    detection: 'phenotypeOrBreedingEstimateOnly',
  }),
  variant('HPS5_EDXW1', 'HPS5', 'ECA7', {
    specAccession: true,
    start: 88741616,
    ref: 'T',
    alt: 'A',
    publishedHgvs: 'p.S1013C',
    evidence: 'B',
    citations: ['McFadden 2024, DOI 10.1016/j.livsci.2024.105454', 'OMIA 002116-9796'],
    evidenceNotes:
      'Primary-paper EquCab3 position retained while OMIA 002116-9796 lacks a variant table; treat as requiring assay-level confirmation before genomic import/export.',
    hom: 'observedViable',
    scope: 'multiBreed',
    range: 'Variable regional white',
    studies: [
      studyObservation({
        ...mcfadden2024,
        phenotypeMetric: 'White-score effect',
        estimate: 'Interaction with W20 reported; no standalone mean effect recorded',
        units: undefined,
      }),
    ],
  }),
  variant('HPS5_EDXW2', 'HPS5', 'ECA7', {
    specAccession: true,
    start: 88751667,
    ref: 'G',
    alt: 'A',
    publishedHgvs: 'p.L560F',
    evidence: 'B',
    citations: ['McFadden 2024, DOI 10.1016/j.livsci.2024.105454', 'OMIA 002116-9796'],
    evidenceNotes:
      'Primary-paper EquCab3 position retained while OMIA 002116-9796 lacks a variant table; treat as requiring assay-level confirmation before genomic import/export. Study could not phenotype homozygotes.',
    hom: 'UNKNOWN',
    scope: 'multiBreed',
    range: 'Variable regional white',
    studies: [studyObservation({ ...mcfadden2024, estimate: 9.5 })],
  }),
  variant('HPS5_EDXW3', 'HPS5', 'ECA7', {
    specAccession: true,
    start: 88766673,
    ref: 'T',
    alt: 'C',
    publishedHgvs: 'exon-4 +4 splice-region',
    evidence: 'B',
    citations: ['McFadden 2024, DOI 10.1016/j.livsci.2024.105454', 'OMIA 002116-9796'],
    evidenceNotes:
      'Primary-paper EquCab3 position retained while OMIA 002116-9796 lacks a variant table; treat as requiring assay-level confirmation before genomic import/export.',
    hom: 'observedViable',
    scope: 'multiBreed',
    range: 'Variable regional white',
    studies: [studyObservation({ ...mcfadden2024, estimate: 5.59 })],
  }),
  variant('TRPM1_LP', 'TRPM1', 'ECA1', {
    callKind: 'INSERTION',
    evidence: 'A',
    citation: 'Bellone 2013, PMID 24167615; current mapping OMIA',
    hom: 'observedViable',
    range: 'Incomplete dominant leopard-complex pattern switch',
    mappings: [
      mapping('EquCab3.0', {
        accession: ACCESSION.ECA1,
        start: 109211964,
        end: 109211965,
        publishedHgvs: 'insN[1378]',
      }),
      mapping('EquCab2.0', {
        start: 108297929,
        end: 108297930,
        publishedHgvs: 'g.108297929_108297930insN[1378]',
      }),
    ],
  }),
  variant('RFWD3_PATN1', 'RFWD3', 'ECA3', {
    evidence: 'B',
    citations: [
      'Holl 2016, PMID 26568529, DOI 10.1111/age.12375',
      'McFadden 2024 review mapping (PMC10854722)',
    ],
    hom: 'UNKNOWN',
    detection: 'linkedMarkerAssayPossible',
    isCausalAllele: false,
    associationKind: 'linkedMarker',
    evidenceNotes: 'Associated 3-prime UTR marker conditional on TRPM1_LP; not proven causal.',
    range: 'Increases leopard white extent only with LP',
    mappings: [
      mapping('EquCab3.0', {
        start: 24352525,
        ref: 'T',
        alt: 'G',
        source: 'McFadden 2024 review mapping (PMC10854722)',
        verification: 'reviewMapped',
      }),
      mapping('EquCab2.0', {
        start: 23658447,
        ref: 'T',
        alt: 'G',
        publishedHgvs: 'ECA3:23658447T>G',
      }),
    ],
  }),
];
