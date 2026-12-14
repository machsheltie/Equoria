/**
 * appearanceMeiosis.mjs
 *
 * Phase-aware meiosis for the appearance genome (genetics master spec §13.1,
 * Equoria-8xxnf.11, owner ruling Q-GEN-LINKAGE: the spec's PHASED_MAP mode,
 * `linkageModes.phasedMap`, with the curated map in
 * appearanceRecombinationMap.mjs). For one parent and one chromosome:
 *
 *   1. take the two parental copies (phase is read, never guessed:
 *      parentChromosomeCopies refuses an unresolved chromosome unless its
 *      arrangement is forced by the data);
 *   2. walk the heterozygous sites in map order from a random starting copy,
 *      switching copies across each interval with its Haldane recombination
 *      fraction; a heterozygous inversion (tobiano) adds no map length inside
 *      the inverted interval;
 *   3. build one gamete copy, keeping known cis haplotypes (W17, W20+W22,
 *      W32+W35, W35+W37) whole: partners sitting on one copy share one site,
 *      and the partnership is transitive (W32+W35+W37 is a synthetic
 *      transitive-merge model case, not real-breed documentation; the
 *      published BEAGLE statistical triple is W20+W32+W35). Per Q-DESK-686,
 *      linked same-chromosome variants travel together under `phasedMap`
 *      (100% within known cis groups and via sourced ECA3 map linkage for
 *      other same-chromosome KIT combinations).
 *
 * A single-copy chromosome (a stallion's X) is passed whole. Pure functions,
 * no Prisma. Dark until the genetics cutover (Q-GEN-CUTOVER).
 */

import { getVariant } from './appearanceVariantRegistry.mjs';
import {
  geneticPositionCm,
  haldaneRecombinationFraction,
  inversionIntervals,
  linkageModes,
  mappedChromosomes,
  sitePositionBp,
} from './appearanceRecombinationMap.mjs';
import { determinedArrangement } from './appearancePhaseAssignment.mjs';

/** Raised when two sites on one chromosome have no sourced map distance. */
export class RecombinationMapGapError extends Error {
  constructor(chromosomeId, variantIds) {
    super(`recombination map has no position for ${variantIds.join(', ')} on ${chromosomeId}`);
    this.code = 'recombinationMapGap';
    this.chromosome = chromosomeId;
    this.variantIds = variantIds;
  }
}

function requireMode(mode) {
  if (mode !== linkageModes.phasedMap) {
    throw new Error(`appearance meiosis: mode must be ${linkageModes.phasedMap}; got ${mode}`);
  }
}

function expectedCopyCount(chromosomeId, sexChromosomes) {
  if (chromosomeId !== 'ECAX') {
    return 2;
  }
  if (sexChromosomes === 'XY') {
    return 1;
  }
  return sexChromosomes === 'XX' ? 2 : null;
}

/**
 * A parent's copies of one chromosome as arrays of calls, ready to transmit.
 *
 * @param {object} genome - a valid appearance genome
 * @param {string} chromosomeId
 * @returns {{ status: 'ready', copies: object[][] }
 *   | { status: 'refused', reason: string, chromosome: string }}
 */
export function parentChromosomeCopies(genome, chromosomeId) {
  const copyCount = expectedCopyCount(chromosomeId, genome.sexChromosomes);
  if (copyCount === null) {
    return { status: 'refused', reason: 'parentSexChromosomesUnknown', chromosome: chromosomeId };
  }
  const chromosome = genome.chromosomes?.[chromosomeId];
  if (!chromosome) {
    return { status: 'ready', copies: Array.from({ length: copyCount }, () => []) };
  }
  const unphased = chromosome.unphasedCalls ?? [];
  if (chromosome.phaseResolution === 'RESOLVED' && unphased.length === 0) {
    return { status: 'ready', copies: chromosome.copies.map(c => [...c.phasedVariants]) };
  }
  // Unresolved: usable only when the data force one arrangement. Calls already
  // on a copy stay there, so they count as that copy's fixed content.
  const phased = chromosome.copies.flatMap(c => c.phasedVariants);
  const calls = [];
  const add = (variantId, dosage) => {
    const existing = calls.find(c => c.variantId === variantId);
    if (existing) {
      existing.dosage += dosage;
    } else {
      calls.push({ variantId, dosage });
    }
  };
  phased.forEach(c => add(c.variantId, 1));
  unphased.forEach(c => add(c.variantId, c.dosage));
  const transPairs = (chromosome.phaseConstraints ?? []).map(c => c.variantIds);
  const arrangement =
    phased.length === 0 ? determinedArrangement(calls, { copyCount, transPairs }) : null;
  if (arrangement === null) {
    return { status: 'refused', reason: 'parentPhaseUnresolved', chromosome: chromosomeId };
  }
  const byId = new Map(unphased.map(({ dosage: _d, ...call }) => [call.variantId, call]));
  return {
    status: 'ready',
    // Forced by the data, not observed: the phase quality says no more than that.
    copies: arrangement.map(ids => ids.map(id => ({ ...byId.get(id), phaseQuality: 'UNKNOWN' }))),
  };
}

/** Map position of a variant's site, in cM; 0 for every site of an unmapped chromosome. */
function positionOf(chromosomeId, variantId) {
  if (mappedChromosomes.includes(chromosomeId)) {
    return geneticPositionCm(variantId);
  }
  return sitePositionBp(variantId) === null ? null : 0;
}

/**
 * Heterozygous variants joined into groups by known cis partnership: two
 * variants are joined when the registry lists them as cis partners and they
 * sit on one copy; partnership chains, so a group can hold three or more.
 */
function cisGroups(heterozygousIds, onCopy) {
  const parent = new Map(heterozygousIds.map(id => [id, id]));
  const find = id => {
    let root = id;
    while (parent.get(root) !== root) {
      root = parent.get(root);
    }
    parent.set(id, root);
    return root;
  };
  for (const id of heterozygousIds) {
    for (const partner of getVariant(id).knownCisWith) {
      const together = onCopy.some(set => set.has(id) && set.has(partner));
      if (together && parent.has(partner)) {
        parent.set(find(id), find(partner));
      }
    }
  }
  const groups = new Map();
  for (const id of heterozygousIds) {
    const root = find(id);
    groups.set(root, [...(groups.get(root) ?? []), id]);
  }
  return [...groups.values()].filter(group => group.length > 1);
}

/**
 * The heterozygous sites of a parent's two copies in map order. Each site
 * holds, per copy, the calls that travel together there.
 */
function heterozygousSites(copies, chromosomeId) {
  const onCopy = copies.map(copy => new Set(copy.map(c => c.variantId)));
  const all = [...new Set(copies.flatMap(copy => copy.map(c => c.variantId)))];
  const het = all.filter(id => !onCopy.every(set => set.has(id)));
  const position = new Map();
  const missing = [];
  for (const id of het) {
    const pos = positionOf(chromosomeId, id);
    if (pos === null) {
      missing.push(id);
    }
    position.set(id, pos);
  }
  // Known cis partners on the same copy travel as one site, at the lowest
  // position among them. The merge is transitive (W32+W35 and W35+W37 put
  // W32, W35 and W37 on one site as a synthetic model case, distinct from the
  // published W20+W32+W35 triple), so partners are grouped first and the
  // result never depends on the order the calls are listed in.
  for (const group of cisGroups(het, onCopy)) {
    const known = group.map(id => position.get(id)).filter(p => p !== null);
    if (known.length > 0) {
      const lowest = Math.min(...known);
      group.forEach(id => position.set(id, lowest));
    }
  }
  const distinct = new Set([...position.values()].filter(p => p !== null));
  if (missing.length > 0 && (distinct.size > 0 || missing.length > 1)) {
    throw new RecombinationMapGapError(chromosomeId, missing);
  }
  if (!mappedChromosomes.includes(chromosomeId)) {
    const bps = new Set(het.map(id => sitePositionBp(id)));
    if (bps.size > 1) {
      throw new RecombinationMapGapError(chromosomeId, het);
    }
  }
  const sites = new Map();
  for (const id of het) {
    const pos = position.get(id) ?? 0;
    if (!sites.has(pos)) {
      sites.set(pos, { position: pos, variantIds: [] });
    }
    sites.get(pos).variantIds.push(id);
  }
  return [...sites.values()].sort((a, b) => a.position - b.position);
}

/** Map length between two positions that can recombine in this parent. */
function effectiveDistance(copies, chromosomeId, from, to) {
  let distance = to - from;
  if (copies.length < 2) {
    return 0;
  }
  for (const { variantId, startCm, endCm } of inversionIntervals(chromosomeId)) {
    const carriers = copies.filter(copy => copy.some(c => c.variantId === variantId)).length;
    if (carriers === 1) {
      distance -= Math.max(0, Math.min(to, endCm) - Math.max(from, startCm));
    }
  }
  return Math.max(0, distance);
}

function switchFractions(copies, chromosomeId, sites) {
  return sites
    .slice(1)
    .map((site, i) =>
      haldaneRecombinationFraction(
        effectiveDistance(copies, chromosomeId, sites[i].position, site.position),
      ),
    );
}

/** The gamete's calls when copy `pick[i]` is used at heterozygous site i. */
function assemble(copies, sites, pick) {
  const chosen = new Map();
  sites.forEach((site, i) => site.variantIds.forEach(id => chosen.set(id, pick[i])));
  const out = [];
  copies.forEach((copy, index) => {
    for (const call of copy) {
      const from = chosen.has(call.variantId) ? chosen.get(call.variantId) : 0;
      if (from === index) {
        out.push(call);
      }
    }
  });
  return out;
}

function draw(rng) {
  const roll = rng();
  if (!(Number.isFinite(roll) && roll >= 0 && roll < 1)) {
    throw new RangeError(`appearance meiosis: rng() must return [0, 1), got ${roll}`);
  }
  return roll;
}

/**
 * One gamete copy of a chromosome from a parent's copies.
 *
 * @param {object[][]} copies - from parentChromosomeCopies
 * @param {string} chromosomeId
 * @param {() => number} rng - returns [0, 1)
 * @param {{ mode: string }} options - must be linkageModes.phasedMap
 * @returns {object[]} the calls the gamete carries
 */
export function produceGameteCopy(copies, chromosomeId, rng, { mode } = {}) {
  requireMode(mode);
  if (copies.length === 1) {
    return [...copies[0]];
  }
  const sites = heterozygousSites(copies, chromosomeId);
  if (sites.length === 0) {
    return [...copies[0]];
  }
  const fractions = switchFractions(copies, chromosomeId, sites);
  const pick = [draw(rng) < 0.5 ? 0 : 1];
  for (const r of fractions) {
    const previous = pick[pick.length - 1];
    pick.push(r > 0 && draw(rng) < r ? 1 - previous : previous);
  }
  return assemble(copies, sites, pick);
}

/**
 * Every distinct gamete copy and its exact probability under the map.
 *
 * @param {object[][]} copies
 * @param {string} chromosomeId
 * @param {{ mode: string }} options
 * @returns {Array<{ variantIds: string[], calls: object[], probability: number }>}
 */
export function gameteDistribution(copies, chromosomeId, { mode } = {}) {
  requireMode(mode);
  if (copies.length === 1) {
    return [{ variantIds: copies[0].map(c => c.variantId), calls: [...copies[0]], probability: 1 }];
  }
  const sites = heterozygousSites(copies, chromosomeId);
  if (sites.length === 0) {
    return [{ variantIds: copies[0].map(c => c.variantId), calls: [...copies[0]], probability: 1 }];
  }
  const fractions = switchFractions(copies, chromosomeId, sites);
  const merged = new Map();
  for (let mask = 0; mask < 2 ** sites.length; mask++) {
    const pick = sites.map((_, i) => (mask >> i) & 1);
    let probability = 0.5;
    fractions.forEach((r, i) => {
      probability *= pick[i + 1] === pick[i] ? 1 - r : r;
    });
    if (probability === 0) {
      continue;
    }
    const calls = assemble(copies, sites, pick);
    const key = calls
      .map(c => c.variantId)
      .sort()
      .join('+');
    const entry = merged.get(key) ?? {
      variantIds: calls.map(c => c.variantId),
      calls,
      probability: 0,
    };
    entry.probability += probability;
    merged.set(key, entry);
  }
  return [...merged.values()];
}
