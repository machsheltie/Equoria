/**
 * appearanceRecombinationMap.mjs
 *
 * The curated, versioned equine recombination map for appearance-genome
 * meiosis (genetics master spec §13.1-§13.2, owner ruling Q-GEN-LINKAGE
 * 2026-12-07: production uses the spec's PHASED_MAP mode, here `phasedMap`,
 * with a curated map version recorded in configuration). Pure data and pure
 * functions, no Prisma. Dark until the genetics cutover (Q-GEN-CUTOVER).
 *
 * Source (map version 1): Beeson SK, Mickelson JR, McCue ME. "Equine
 * recombination map updated to EquCab3.0." Anim Genet 2020;51(2):341-342,
 * DOI 10.1111/age.12898; data files "Averaged_ECA<n>_map.txt" (breed-averaged
 * map, EquCab3.0 coordinates, columns Position(bp) / Rate(cM/Mb) / Map(cM))
 * from https://osf.io/e72ah, retrieved 2026-12-08. The map is LD-based
 * (LDhat 4Ner converted to cM with the authors' Ne estimates) and is not
 * split by sex, so both sexes read the same positions until a sourced
 * sex-specific map exists (gap recorded on Equoria-8xxnf.11).
 *
 * Each knot is [EquCab3.0 bp, cM], linearly interpolated between the two
 * flanking map SNPs at exactly the bp a registry variant's linkage site uses
 * (sitePositionBp). Only chromosomes with two or more appearance sites carry
 * knots: a chromosome with one site has no interval to recombine. A registry
 * site with no knot is a map gap and meiosis refuses it rather than guessing;
 * adding a registry variant on a multi-site chromosome needs a new map version.
 *
 * Linkage sites (sitePositionBp):
 *   - a mapped variant: the midpoint of its EquCab3.0 interval;
 *   - a linked marker haplotype (RN1-RN3): the midpoint of its marker span,
 *     and the whole haplotype travels as one unit;
 *   - an inversion (tobiano): its KIT-side breakpoint. In a heterozygous
 *     parent no crossover inside the inverted interval yields a balanced
 *     gamete, so that stretch of map counts as zero (inversionIntervals);
 *   - an unmapped variant that shares a site with a mapped one (nd1 with D,
 *     legacy gray with G2/G3): that site;
 *   - a legacy sentinel with only a region (legacy roan, bare dominant white):
 *     the midpoint of the region's mapped variants (79.54-79.62 Mb, under
 *     0.03 cM across), an approximation recorded here, never a real call.
 *
 * Crossovers follow the Haldane map function (no interference): an interval
 * of d Morgans recombines with probability (1 - e^(-2d)) / 2.
 */

import { getVariant, variantRegistry } from './appearanceVariantRegistry.mjs';

/** Linkage modes (spec §13.2). Only phasedMap is the production model. */
export const linkageModes = Object.freeze({ phasedMap: 'phasedMap' });

export const recombinationMapVersion = 1;

export const recombinationMapSource = Object.freeze({
  citation:
    'Beeson SK, Mickelson JR, McCue ME. Equine recombination map updated to EquCab3.0. Anim Genet 2020;51(2):341-342. DOI 10.1111/age.12898',
  dataUrl: 'https://osf.io/e72ah',
  dataFiles: 'recombination_maps/Averaged/Averaged_ECA<n>_map.txt',
  assembly: 'EquCab3.0',
  sexModel: 'sexAveraged',
  retrieved: '2026-12-08',
});

const knotTable = {
  ECA1: [
    [109211964, 109.488664],
    [143129388, 138.499582],
    [143145865, 138.532889],
  ],
  ECA3: [
    [24352525, 33.910729],
    [36979560, 46.246119],
    [36979562, 46.24612],
    [42737476, 48.915544],
    [79471993, 81.606934],
    [79530163, 81.618474],
    [79538738, 81.620705],
    [79540429, 81.621363],
    [79540694, 81.621479],
    [79540741, 81.621499],
    [79542611, 81.622263],
    [79544066, 81.622816],
    [79544124, 81.622839],
    [79544174, 81.622858],
    [79544206, 81.62287],
    [79545245, 81.62327],
    [79545248, 81.623271],
    [79545374, 81.62332],
    [79545867, 81.623509],
    [79545900, 81.623522],
    [79545942, 81.623538],
    [79548220, 81.624415],
    [79548244, 81.624424],
    [79548264, 81.624432],
    [79549540, 81.624932],
    [79549781, 81.625026],
    [79549797, 81.625032],
    [79549873, 81.625062],
    [79550351, 81.625249],
    [79551903, 81.625857],
    [79551937, 81.62587],
    [79553751, 81.626561],
    [79553776, 81.62657],
    [79566881, 81.632283],
    [79566924, 81.632302],
    [79573754, 81.635362],
    [79578484, 81.637341],
    [79578535, 81.637362],
    [79578573, 81.637377],
    [79578693, 81.637426],
    [79579776, 81.637869],
    [79579796, 81.637877],
    [79580000, 81.637959],
    [79580561, 81.638184],
    [79615471, 81.649327],
    [79618532, 81.650141],
    [79618649, 81.650172],
  ],
  ECA6: [
    [11196181, 17.11175],
    [11199026, 17.11508],
    [11199140, 17.115214],
    [74569773, 81.860564],
  ],
  ECA7: [
    [2544518, 1.837345],
    [88741616, 97.367533],
    [88751667, 97.383392],
    [88766673, 97.403655],
  ],
  ECA11: [
    [21962991, 39.80323],
    [24096309, 40.795022],
  ],
  ECA16: [
    [21534914, 27.025356],
    [21555415, 27.045913],
    [21556975, 27.047898],
    [21559940, 27.053109],
    [21559954, 27.053136],
    [21564980, 27.060908],
    [21567247, 27.063566],
    [21579201, 27.075503],
  ],
  ECA21: [
    [31688649, 34.081711],
    [31690653, 34.082486],
    [31705404, 34.089916],
    [31709690, 34.09247],
  ],
};

const knotsByChromosome = Object.freeze(
  Object.fromEntries(
    Object.entries(knotTable).map(([chromosomeId, knots]) => [
      chromosomeId,
      Object.freeze(new Map(knots)),
    ]),
  ),
);

/** The chromosomes the map version covers. */
export const mappedChromosomes = Object.freeze(Object.keys(knotTable));

function midpoint(start, end) {
  return Math.floor((start + end) / 2);
}

function preferredMapping(entry) {
  return entry.mappings.find(m => m.assembly === 'EquCab3.0' && m.startBp !== null) ?? null;
}

/** A site from the variant's own coordinates, or null when it has none. */
function ownSite(entry) {
  const markers = entry.markerLoci.filter(l => l.startBp !== null && l.endBp !== null);
  if (markers.length > 0) {
    return midpoint(markers[0].startBp, markers[markers.length - 1].endBp);
  }
  const m = preferredMapping(entry);
  if (!m) {
    return null;
  }
  return entry.callKind === 'INVERSION' ? m.endBp : midpoint(m.startBp, m.endBp);
}

function sharedSite(entry) {
  if (entry.sameSiteGroup === null) {
    return null;
  }
  for (const other of Object.values(variantRegistry)) {
    if (other.sameSiteGroup === entry.sameSiteGroup && other.variantId !== entry.variantId) {
      const bp = ownSite(other);
      if (bp !== null) {
        return bp;
      }
    }
  }
  return null;
}

function regionSite(entry) {
  const starts = Object.values(variantRegistry)
    .filter(
      e =>
        e.locusRegionId === entry.locusRegionId &&
        e.callKind !== 'INVERSION' &&
        e.markerLoci.length === 0,
    )
    .map(preferredMapping)
    .filter(Boolean)
    .map(m => m.startBp);
  return starts.length === 0 ? null : midpoint(Math.min(...starts), Math.max(...starts));
}

const siteCache = new Map();

/**
 * The EquCab3.0 bp a variant's linkage site uses, or null when it has none
 * (an unplaced variant, or one with no mapped relative).
 *
 * @param {string} variantId
 * @returns {number|null}
 */
export function sitePositionBp(variantId) {
  if (siteCache.has(variantId)) {
    return siteCache.get(variantId);
  }
  const entry = getVariant(variantId);
  const bp =
    entry && entry.chromosome !== null
      ? (ownSite(entry) ?? sharedSite(entry) ?? regionSite(entry))
      : null;
  siteCache.set(variantId, bp);
  return bp;
}

/**
 * The map's genetic position of a variant's site, in centimorgans, or null
 * when the map version has no knot for it (a map gap).
 *
 * @param {string} variantId
 * @param {{ sex?: 'XX'|'XY' }} [options] - accepted for the sex-specific map
 *   to come; version 1 is sex-averaged, so both sexes read the same value
 * @returns {number|null}
 */
export function geneticPositionCm(variantId, { sex: _sex } = {}) {
  const entry = getVariant(variantId);
  const bp = sitePositionBp(variantId);
  if (!entry || bp === null) {
    return null;
  }
  const knots = knotsByChromosome[entry.chromosome];
  return knots && knots.has(bp) ? knots.get(bp) : null;
}

/**
 * Inverted intervals, in cM, that a parent heterozygous for the inversion
 * cannot recombine inside. Version 1: tobiano (KIT_TO) on ECA3, EquCab3.0
 * 42,737,476-79,471,993 (2024 review mapping in the variant registry).
 *
 * @param {string} chromosomeId
 * @returns {Array<{ variantId: string, startCm: number, endCm: number }>}
 */
export function inversionIntervals(chromosomeId) {
  const knots = knotsByChromosome[chromosomeId];
  if (!knots) {
    return [];
  }
  return Object.values(variantRegistry)
    .filter(e => e.chromosome === chromosomeId && e.callKind === 'INVERSION')
    .map(e => {
      const m = preferredMapping(e);
      return m && knots.has(m.startBp) && knots.has(m.endBp)
        ? { variantId: e.variantId, startCm: knots.get(m.startBp), endCm: knots.get(m.endBp) }
        : null;
    })
    .filter(Boolean);
}

/**
 * Haldane map function: the chance an interval of `distanceCm` centimorgans
 * carries an odd number of crossovers.
 *
 * @param {number} distanceCm
 * @returns {number} recombination fraction in [0, 0.5)
 */
export function haldaneRecombinationFraction(distanceCm) {
  if (!(distanceCm > 0)) {
    return 0;
  }
  return 0.5 * (1 - Math.exp((-2 * distanceCm) / 100));
}
