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
  sentinel('roanUnknownKit', 'ECA3', {
    gene: 'KIT',
    region: 'eca3KitRegion',
    evidence: 'Q/B',
    citation: 'Classic roan with no recognized marker haplotype',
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
  sentinel('splashUnknownLegacy', null, {
    region: 'unplacedSplash',
    evidence: 'LEGACY',
    citation: 'Legacy splash with no recorded SW number; MITF or PAX3 unknown',
    hom: 'UNKNOWN',
    model: 'splashWhite',
    detection: 'phenotypeOrBreedingEstimateOnly',
  }),
  variant('HPS5_EDXW1', 'HPS5', 'ECA7', {
    start: 88741616,
    ref: 'T',
    alt: 'A',
    evidence: 'B',
    citation: 'McFadden 2024, DOI 10.1016/j.livsci.2024.105454',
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
    start: 88751667,
    ref: 'G',
    alt: 'A',
    evidence: 'B',
    citation: 'McFadden 2024',
    hom: 'UNKNOWN',
    scope: 'multiBreed',
    range: 'Variable regional white',
    studies: [studyObservation({ ...mcfadden2024, estimate: 9.5 })],
  }),
  variant('HPS5_EDXW3', 'HPS5', 'ECA7', {
    start: 88766673,
    ref: 'T',
    alt: 'C',
    evidence: 'B',
    citation: 'McFadden 2024',
    hom: 'observedViable',
    scope: 'multiBreed',
    range: 'Variable regional white',
    studies: [studyObservation({ ...mcfadden2024, estimate: 5.59 })],
  }),
  variant('TRPM1_LP', 'TRPM1', 'ECA1', {
    callKind: 'INSERTION',
    evidence: 'A',
    citation: 'Bellone 2013, PMID 24167615',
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
    citation: 'Holl 2016, PMID 26568529',
    hom: 'UNKNOWN',
    detection: 'linkedMarkerAssayPossible',
    range: 'Increases leopard white extent only with LP',
    mappings: [
      mapping('EquCab3.0', {
        start: 24352525,
        ref: 'T',
        alt: 'G',
        source: '2024 review mapping',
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
