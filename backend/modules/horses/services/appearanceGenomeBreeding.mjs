/**
 * appearanceGenomeBreeding.mjs
 *
 * A foal's appearance genome from its parents' genomes (Equoria-8xxnf.11,
 * genetics master spec §13, owner ruling Q-GEN-LINKAGE). Dark until the
 * genetics cutover (Q-GEN-CUTOVER): nothing in the game calls this yet, and
 * the live foal still inherits colorGenotype per legacy locus.
 *
 *   - Each parent gives one phase-aware gamete copy per chromosome under the
 *     curated map (appearanceMeiosis.mjs, linkageModes.phasedMap). A parent
 *     chromosome whose phase is unresolved and not forced by the data is
 *     refused, never guessed.
 *   - BR1 (MBTPS2, ECAX) is sex-linked: a filly gets her sire's X whole and
 *     one recombinant X from her dam; a colt gets only his dam's X.
 *   - The foal's copies are its parents' gametes, so phase is known by
 *     construction; DNA results stay with the tested parent (inheritedCall).
 *   - Viability (q394 / q416 / q422 / q428 / q430): a chromosome whose
 *     combination is fatal or unproven is silently re-rolled. First a
 *     deterministic check enumerates every gamete pair: a pairing with no
 *     viable outcome is refused, so no foal ever dies. Then the gametes are
 *     re-drawn up to `maxRerolls` times; if the budget runs out, the pair is
 *     drawn from the exact distribution of viable pairs, which is what
 *     re-rolling forever would give. Chromosomes assort independently and
 *     every re-roll rule is within one gene, so re-rolling one chromosome is
 *     the same as re-rolling the whole foal.
 *   - Legacy tokens that are not DNA (At, A+) and raw legacy values are not
 *     inherited by meiosis; they are listed in the result, never lost
 *     silently. The pigment and bay-black tendencies carry that biology
 *     (q417, Equoria-8xxnf.12 / .22).
 *
 * Pure functions, no Prisma. Never exposes odds or genotypes (q274).
 */

import { inheritedCall, validateAppearanceGenome } from './appearanceGenome.mjs';
import {
  gameteDistribution,
  parentChromosomeCopies,
  produceGameteCopy,
  RecombinationMapGapError,
} from './appearanceMeiosis.mjs';
import { linkageModes } from './appearanceRecombinationMap.mjs';
import { isViableChromosome } from './appearanceFoalViability.mjs';
import { sexChromosomesFor } from './appearanceGenomeRecord.mjs';

const defaultMaxRerolls = 100;

const ids = calls => calls.map(c => c.variantId);

function refused(reason, details = {}) {
  return { status: 'refused', reason, ...details };
}

function draw(rng) {
  const roll = rng();
  if (!(Number.isFinite(roll) && roll >= 0 && roll < 1)) {
    throw new RangeError(`breedFoalAppearanceGenome: rng() must return [0, 1), got ${roll}`);
  }
  return roll;
}

/** How one parent passes one chromosome to this foal. */
function parentSource(copies, chromosomeId, role, foalSexChromosomes) {
  if (chromosomeId === 'ECAX' && role === 'sire') {
    // The sire passes his one X whole to a filly and his Y to a colt.
    return foalSexChromosomes === 'XX'
      ? {
          draw: () => [...copies[0]],
          distribution: () => [{ calls: [...copies[0]], probability: 1 }],
        }
      : null;
  }
  return {
    draw: rng => produceGameteCopy(copies, chromosomeId, rng, { mode: linkageModes.phasedMap }),
    distribution: () => gameteDistribution(copies, chromosomeId, { mode: linkageModes.phasedMap }),
  };
}

/** Foal copies of one chromosome, from the sire's and the dam's gamete calls. */
function foalCopies(sireCalls, damCalls) {
  return sireCalls === null ? [damCalls] : [sireCalls, damCalls];
}

function viable(sireCalls, damCalls) {
  return isViableChromosome(foalCopies(sireCalls, damCalls).map(ids));
}

/** One viable gamete pair for a chromosome, or null when none exists. */
function inheritChromosome(sire, dam, rng, maxRerolls) {
  const sireDist = sire ? sire.distribution() : [{ calls: null, probability: 1 }];
  const damDist = dam.distribution();
  const viablePairs = [];
  for (const s of sireDist) {
    for (const d of damDist) {
      if (viable(s.calls, d.calls)) {
        viablePairs.push({
          sireCalls: s.calls,
          damCalls: d.calls,
          weight: s.probability * d.probability,
        });
      }
    }
  }
  if (viablePairs.length === 0) {
    return null;
  }
  for (let attempt = 0; attempt <= maxRerolls; attempt++) {
    const sireCalls = sire ? sire.draw(rng) : null;
    const damCalls = dam.draw(rng);
    if (viable(sireCalls, damCalls)) {
      return { sireCalls, damCalls, rerolls: attempt };
    }
  }
  const total = viablePairs.reduce((sum, p) => sum + p.weight, 0);
  let roll = draw(rng) * total;
  for (const pair of viablePairs) {
    roll -= pair.weight;
    if (roll < 0) {
      return { ...pair, rerolls: maxRerolls + 1 };
    }
  }
  return { ...viablePairs[viablePairs.length - 1], rerolls: maxRerolls + 1 };
}

function droppedLegacy(sireGenome, damGenome) {
  const observations = [];
  const rawValues = [];
  for (const [parent, genome] of [
    ['sire', sireGenome],
    ['dam', damGenome],
  ]) {
    genome.legacyObservations.forEach(o => observations.push({ parent, ...o }));
    genome.legacyRawValues.forEach(r => rawValues.push({ parent, ...r }));
  }
  return { observations, rawValues };
}

function checkParents(sireGenome, damGenome, foalSexChromosomes) {
  for (const [parent, genome] of [
    ['sire', sireGenome],
    ['dam', damGenome],
  ]) {
    const { valid, errors } = validateAppearanceGenome(genome);
    if (!valid) {
      return refused('invalidParentGenome', { parent, errors });
    }
  }
  if (sireGenome.sexChromosomes !== 'XY') {
    return refused('sireNotXY');
  }
  if (damGenome.sexChromosomes !== 'XX') {
    return refused('damNotXX');
  }
  if (foalSexChromosomes === 'UNKNOWN') {
    return refused('foalSexUnknown');
  }
  for (const [parent, genome] of [
    ['sire', sireGenome],
    ['dam', damGenome],
  ]) {
    if (genome.unplacedCalls.length > 0) {
      // No known chromosome, so no known linkage or phase to transmit.
      return refused('parentUnplacedCalls', { parent });
    }
  }
  return null;
}

/**
 * Breed a foal's appearance genome.
 *
 * @param {object} options
 * @param {object} options.sireGenome - the sire's appearance genome (XY)
 * @param {object} options.damGenome - the dam's appearance genome (XX)
 * @param {string} options.foalSex - Horse.sex of the foal
 * @param {() => number} [options.rng] - returns [0, 1)
 * @param {string} options.mode - must be linkageModes.phasedMap
 * @param {number} [options.maxRerolls]
 * @returns {{ status: 'bred', genome: object, rerolls: Record<string, number>,
 *             droppedLegacyObservations: object[], droppedLegacyRawValues: object[] }
 *   | { status: 'refused', reason: string }}
 */
export function breedFoalAppearanceGenome({
  sireGenome,
  damGenome,
  foalSex,
  rng = Math.random,
  mode,
  maxRerolls = defaultMaxRerolls,
}) {
  if (mode !== linkageModes.phasedMap) {
    throw new Error(
      `breedFoalAppearanceGenome: mode must be ${linkageModes.phasedMap}; got ${mode}`,
    );
  }
  const foalSexChromosomes = sexChromosomesFor(foalSex);
  const problem = checkParents(sireGenome, damGenome, foalSexChromosomes);
  if (problem) {
    return problem;
  }
  const chromosomeIds = [
    ...new Set([...Object.keys(sireGenome.chromosomes), ...Object.keys(damGenome.chromosomes)]),
  ].sort();
  const parentCopies = {};
  for (const chromosomeId of chromosomeIds) {
    for (const [parent, genome] of [
      ['sire', sireGenome],
      ['dam', damGenome],
    ]) {
      const read = parentChromosomeCopies(genome, chromosomeId);
      if (read.status !== 'ready') {
        return refused(read.reason, { parent, chromosome: chromosomeId });
      }
      parentCopies[`${parent}:${chromosomeId}`] = read.copies;
    }
  }
  const chromosomes = {};
  const rerolls = {};
  for (const chromosomeId of chromosomeIds) {
    const sire = parentSource(
      parentCopies[`sire:${chromosomeId}`],
      chromosomeId,
      'sire',
      foalSexChromosomes,
    );
    const dam = parentSource(
      parentCopies[`dam:${chromosomeId}`],
      chromosomeId,
      'dam',
      foalSexChromosomes,
    );
    let inherited;
    try {
      inherited = inheritChromosome(sire, dam, rng, maxRerolls);
    } catch (error) {
      if (error instanceof RecombinationMapGapError) {
        return refused('recombinationMapGap', {
          chromosome: chromosomeId,
          variantIds: error.variantIds,
        });
      }
      throw error;
    }
    if (inherited === null) {
      return refused('noViableCombination', { chromosome: chromosomeId });
    }
    if (inherited.rerolls > 0) {
      rerolls[chromosomeId] = inherited.rerolls;
    }
    const copies = [];
    if (inherited.sireCalls !== null) {
      copies.push({ copyId: 'sire', phasedVariants: inherited.sireCalls.map(inheritedCall) });
    }
    copies.push({ copyId: 'dam', phasedVariants: inherited.damCalls.map(inheritedCall) });
    if (copies.some(copy => copy.phasedVariants.length > 0)) {
      chromosomes[chromosomeId] = { copies, unphasedCalls: [], phaseResolution: 'RESOLVED' };
    }
  }
  const genome = {
    schemaVersion: 2,
    sexChromosomes: foalSexChromosomes,
    chromosomes,
    unplacedCalls: [],
    legacyObservations: [],
    legacyRawValues: [],
    migrationProvenance: 'inherited',
  };
  const { valid, errors } = validateAppearanceGenome(genome);
  if (!valid) {
    throw new Error(`breedFoalAppearanceGenome: invalid foal genome ${JSON.stringify(errors)}`);
  }
  const dropped = droppedLegacy(sireGenome, damGenome);
  return {
    status: 'bred',
    genome,
    rerolls,
    droppedLegacyObservations: dropped.observations,
    droppedLegacyRawValues: dropped.rawValues,
  };
}
