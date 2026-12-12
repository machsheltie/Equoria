/**
 * appearancePhaseAssignment.mjs
 *
 * Arrangements of one chromosome's calls onto its copies (Equoria-8xxnf.11,
 * genetics master spec §3 and §13). Used two ways, and never to guess:
 *   - `determinedArrangement`: an unresolved chromosome whose calls can sit on
 *     the copies in only one way (up to swapping the copies), for example a
 *     single heterozygous call or the legacy trans cream/pearl, has a phase
 *     that follows from the data. Anything else stays unresolved.
 *   - `samplePhaseArrangement`: a NEW founder's phase is sampled once, here,
 *     and persisted (spec: phase is inferred, tested, or sampled once and
 *     persisted). No breed has phased haplotype frequencies yet (spec §18.1,
 *     gap recorded on the bead), so different genes are arranged at random
 *     (linkage equilibrium). A founder that carries both variants of a
 *     documented cis haplotype (W17, W20/W22, W32/W35, W35/W37) has them on
 *     one copy whenever an accepted arrangement allows it, and chains of
 *     documented haplotypes stay together (Equoria-o01f3). Two other variants
 *     of one gene are kept on separate copies. That is a preference, not a
 *     guarantee: when every accepted arrangement puts two variants of one gene
 *     together, the fallback takes the arrangement with the fewest such pairs
 *     and so DOES create a same-gene cis pair the registry does not list.
 *     That happens when a gene has three or more heterozygous variants (two
 *     copies cannot keep three apart, for example tobiano, sabino-1 and roan on
 *     KIT) or when the trans pair would re-roll (tobiano with W3). Tobiano with
 *     sabino-1 alone does not fall back: both have observed viable homozygotes,
 *     so the trans pair is accepted. Measured on the real founder generator
 *     (Equoria-o01f3): 91 of 2,000,086 seeded founders, about 1 in 22,000; each
 *     had three or more heterozygous KIT variants. Whether such a founder
 *     should instead be re-rolled is an owner question, queued by
 *     Equoria-j7de4; the behavior is unchanged until it is answered.
 *
 * Pure functions, no Prisma.
 */

import { cisIncompatibilityReason, getVariant } from './appearanceVariantRegistry.mjs';

/** Units with a free copy choice; 2^16 arrangements is the most ever enumerated. */
const maxFreeUnits = 16;

/**
 * Calls grouped into units that must share a copy: a variant and the cis
 * partners it requires (W17's two missense changes) at the same dosage.
 */
function unitsFor(calls) {
  const dosage = new Map(calls.map(c => [c.variantId, c.dosage]));
  const seen = new Set();
  const units = [];
  for (const { variantId } of calls) {
    if (seen.has(variantId)) {
      continue;
    }
    const group = [variantId];
    seen.add(variantId);
    for (const partner of getVariant(variantId)?.requiresCisWith ?? []) {
      if (dosage.get(partner) === dosage.get(variantId) && !seen.has(partner)) {
        group.push(partner);
        seen.add(partner);
      }
    }
    units.push({ variantIds: group, dosage: dosage.get(variantId) });
  }
  return units;
}

function copyValid(ids, transPairs) {
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      if (cisIncompatibilityReason(ids[i], ids[j]) !== null) {
        return false;
      }
      const inTrans = transPairs.some(
        ([a, b]) => (a === ids[i] && b === ids[j]) || (a === ids[j] && b === ids[i]),
      );
      if (inTrans) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Every valid arrangement of `calls` ({ variantId, dosage }) on `copyCount`
 * copies, as arrays of variantIds per copy. Both mirror images are listed.
 *
 * @param {Array<{ variantId: string, dosage: number }>} calls
 * @param {{ copyCount: 1|2, transPairs?: string[][] }} options
 * @returns {string[][][]}
 */
export function enumeratePhaseArrangements(calls, { copyCount, transPairs = [] }) {
  const units = unitsFor(calls);
  if (units.some(u => !Number.isInteger(u.dosage) || u.dosage < 1 || u.dosage > copyCount)) {
    return [];
  }
  const fixed = units.filter(u => u.dosage === copyCount).flatMap(u => u.variantIds);
  const free = units.filter(u => u.dosage < copyCount);
  if (free.length > maxFreeUnits) {
    throw new Error(`enumeratePhaseArrangements: ${free.length} free units exceed ${maxFreeUnits}`);
  }
  const arrangements = [];
  for (let mask = 0; mask < 2 ** free.length; mask++) {
    const arrangement = Array.from({ length: copyCount }, () => [...fixed]);
    free.forEach((unit, i) => arrangement[(mask >> i) & 1].push(...unit.variantIds));
    if (arrangement.every(ids => copyValid(ids, transPairs))) {
      arrangements.push(arrangement);
    }
  }
  return arrangements;
}

/** The same arrangement whichever copy is called A. */
export function arrangementKey(arrangement) {
  return arrangement
    .map(ids => [...ids].sort().join('+'))
    .sort()
    .join('|');
}

/**
 * The one arrangement the data allow (up to swapping the copies), or null when
 * more than one is possible or none is.
 *
 * @param {Array<{ variantId: string, dosage: number }>} calls
 * @param {{ copyCount: 1|2, transPairs?: string[][] }} options
 * @returns {string[][]|null}
 */
export function determinedArrangement(calls, options) {
  const arrangements = enumeratePhaseArrangements(calls, options);
  const keys = new Set(arrangements.map(arrangementKey));
  return keys.size === 1 ? arrangements[0] : null;
}

/**
 * The documented cis partnerships on one copy, chained as the registry's
 * haplotypes chain (W32/W35 and W35/W37 put W32, W35 and W37 together). Maps
 * each variantId on the copy to its group's representative.
 */
function knownCisGroupsOnCopy(ids) {
  const group = new Map(ids.map(id => [id, id]));
  const root = id => {
    let r = id;
    while (group.get(r) !== r) {
      r = group.get(r);
    }
    return r;
  };
  for (const id of ids) {
    for (const partner of getVariant(id).knownCisWith) {
      if (group.has(partner)) {
        group.set(root(id), root(partner));
      }
    }
  }
  return new Map(ids.map(id => [id, root(id)]));
}

/**
 * Pairs of one gene's variants that share a copy without a known cis
 * haplotype joining them (directly or through a chain of documented
 * partners). Homozygous variants are on every copy whatever the arrangement,
 * so they are not counted.
 */
function undocumentedCisPairs(arrangement, heterozygous) {
  let count = 0;
  for (const ids of arrangement) {
    const het = ids.filter(id => heterozygous.has(id));
    const group = knownCisGroupsOnCopy(ids);
    for (let i = 0; i < het.length; i++) {
      for (let j = i + 1; j < het.length; j++) {
        const a = getVariant(het[i]);
        const b = getVariant(het[j]);
        const sameGene = a.gene !== null && a.gene === b.gene;
        if (sameGene && group.get(het[i]) !== group.get(het[j])) {
          count++;
        }
      }
    }
  }
  return count;
}

/**
 * Documented cis partners that are both heterozygous but sit on different
 * copies. Only a heterozygous variant can be separated from its partner: a
 * homozygous one is on every copy, so it is always with it.
 */
function splitKnownCisPairs(arrangement, heterozygous) {
  let count = 0;
  for (let i = 0; i < arrangement.length; i++) {
    for (let j = i + 1; j < arrangement.length; j++) {
      for (const a of arrangement[i].filter(id => heterozygous.has(id))) {
        const partners = getVariant(a).knownCisWith;
        count += arrangement[j].filter(id => heterozygous.has(id) && partners.includes(id)).length;
      }
    }
  }
  return count;
}

/**
 * Sample a new founder's phase once: uniformly among the accepted valid
 * arrangements that, in order of priority, (1) split the fewest documented cis
 * haplotypes (a founder carrying both variants of a registry haplotype has
 * them on one copy whenever any accepted arrangement allows it) and (2) create
 * the fewest undocumented same-gene cis pairs (zero when any accepted
 * arrangement avoids them, otherwise the smallest number). Reads `rng` once
 * when there is a choice. Null when nothing is accepted.
 *
 * @param {Array<{ variantId: string, dosage: number }>} calls
 * @param {() => number} rng
 * @param {{ copyCount: 1|2, transPairs?: string[][], accept?: (arrangement: string[][]) => boolean }} options
 * @returns {string[][]|null}
 */
export function samplePhaseArrangement(calls, rng, { accept = () => true, ...options }) {
  const heterozygous = new Set(
    calls.filter(c => c.dosage < options.copyCount).map(c => c.variantId),
  );
  const accepted = enumeratePhaseArrangements(calls, options).filter(accept);
  if (accepted.length === 0) {
    return null;
  }
  const scores = accepted.map(a => [
    splitKnownCisPairs(a, heterozygous),
    undocumentedCisPairs(a, heterozygous),
  ]);
  const best = scores.reduce((lowest, score) =>
    score[0] < lowest[0] || (score[0] === lowest[0] && score[1] < lowest[1]) ? score : lowest,
  );
  const choices = accepted.filter((_, i) => scores[i][0] === best[0] && scores[i][1] === best[1]);
  if (choices.length === 1) {
    return choices[0];
  }
  const roll = rng();
  if (!(Number.isFinite(roll) && roll >= 0 && roll < 1)) {
    throw new RangeError(`samplePhaseArrangement: rng() must return [0, 1), got ${roll}`);
  }
  return choices[Math.floor(roll * choices.length)];
}
