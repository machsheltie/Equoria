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
 *     (linkage equilibrium). Two variants of one gene are kept on separate
 *     copies unless a known cis haplotype joins them. That is a preference,
 *     not a guarantee: when every accepted arrangement puts two variants of
 *     one gene together (the trans pair would re-roll, for example tobiano
 *     with sabino-1), the fallback takes the arrangement with the fewest such
 *     pairs and so DOES create a same-gene cis pair the registry does not list
 *     (6 of 93,300 real founders in the Equoria-j7de4 review). Whether such a
 *     founder should instead be re-rolled is an owner question, queued by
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
 * Pairs of one gene's variants that share a copy without a known cis
 * haplotype joining them. Homozygous variants are on every copy whatever the
 * arrangement, so they are not counted.
 */
function undocumentedCisPairs(arrangement, heterozygous) {
  let count = 0;
  for (const ids of arrangement) {
    const het = ids.filter(id => heterozygous.has(id));
    for (let i = 0; i < het.length; i++) {
      for (let j = i + 1; j < het.length; j++) {
        const a = getVariant(het[i]);
        const b = getVariant(het[j]);
        const sameGene = a.gene !== null && a.gene === b.gene;
        if (sameGene && !a.knownCisWith.includes(b.variantId)) {
          count++;
        }
      }
    }
  }
  return count;
}

/**
 * Sample a new founder's phase once: uniformly among the accepted valid
 * arrangements that create the fewest undocumented same-gene cis pairs (zero
 * when any accepted arrangement avoids them, otherwise the smallest number).
 * Reads `rng` once when there is a choice. Null when nothing is accepted.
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
  const scores = accepted.map(a => undocumentedCisPairs(a, heterozygous));
  const best = Math.min(...scores);
  const choices = accepted.filter((_, i) => scores[i] === best);
  if (choices.length === 1) {
    return choices[0];
  }
  const roll = rng();
  if (!(Number.isFinite(roll) && roll >= 0 && roll < 1)) {
    throw new RangeError(`samplePhaseArrangement: rng() must return [0, 1), got ${roll}`);
  }
  return choices[Math.floor(roll * choices.length)];
}
