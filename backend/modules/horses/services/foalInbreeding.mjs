/**
 * Inbreeding at foaling (Equoria-jmxir; audit finding BRE-04).
 *
 * Owner rulings:
 *   - BF-13 / BF-13-FINAL (2026-12-04): each duplicate ancestor within THREE
 *     generations adds 5% to the foal's Fragile chance (bible 08), scaled by the
 *     mare's health multiplier. The roll itself lives in the traits module
 *     (applyEpigeneticTraitsAtBirth, Stage 2); this file supplies the ancestor
 *     appearances it counts. No fertility reduction: if a mare is bred, it takes.
 *   - Q-DESK-797 (2026-12-15) and Q-DESK-815 (2026-12-16): the foal loses
 *     1 percent of each stat and each conformation score for every duplicate
 *     ancestor within FIVE generations, the same step for parent-child and
 *     full-sibling matings as for any other duplicate ancestor. No cap.
 *
 * Counting. The pedigree is read as printed: the parents are generation 1, the
 * grandparents generation 2, and so on, and an ancestor is placed in EVERY slot
 * it fills (two parents, four grandparents ... 62 slots over five generations).
 * A duplicate ancestor is every appearance of a horse beyond its first within
 * the window: a horse in two slots is one duplicate, in three slots two. The
 * ancestors of a shared ancestor fill several slots too, so each of them counts
 * as well (a shared grandsire with recorded parents is three duplicates within
 * three generations). The earlier walk (gatherLineage) lists each horse once,
 * so it could never show a duplicate (BRE-04); the lineage stat bonus keeps
 * reading that walk, where each ancestor counts once by its own ruling.
 *
 * Rounding: stats and conformation scores are whole numbers. The penalty takes
 * off the duplicate count's percentage of the score, rounded to the nearest
 * whole number with an exact half rounding up (Math.round), and a score never
 * goes below 0 (the existing floor; with at most 61 duplicates it is never hit).
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { fetchPedigreeGraph } from './pedigreeWalker.mjs';
import { horseStatNames } from './foalLineageStatBonus.mjs';
import { calculateOverallConformation, conformationRegions } from './conformationService.mjs';

/** Generations the Fragile roll counts duplicate ancestors over (bible 08, BF-13). */
export const fragileWindowGenerations = 3;

/** Generations the stat and conformation penalty counts duplicates over (Q-DESK-815). */
export const penaltyWindowGenerations = 5;

/** Percent of each stat and conformation score lost per duplicate ancestor (Q-DESK-815). */
export const penaltyPercentPerDuplicate = 1;

/**
 * Every pedigree slot a sire x dam foal's ancestors fill, up to `generations`
 * (parents = generation 1). Pure: reads an already-fetched graph. A horse is
 * listed once for each slot it fills; ids absent from the graph are skipped.
 *
 * @param {Map<number, {id:number,sireId:number|null,damId:number|null}>} graph
 * @param {number} sireId
 * @param {number} damId
 * @param {number} generations
 * @returns {Array<{id:number, generation:number}>}
 */
export function pedigreeAppearances(graph, sireId, damId, generations) {
  const appearances = [];
  const visit = (id, generation) => {
    if (!id || generation > generations) {
      return;
    }
    const row = graph.get(id);
    if (!row) {
      return;
    }
    appearances.push({ id, generation });
    visit(row.sireId, generation + 1);
    visit(row.damId, generation + 1);
  };
  visit(sireId, 1);
  visit(damId, 1);
  return appearances;
}

/**
 * Duplicate ancestors among the appearances within `generations`: each
 * appearance of a horse beyond its first counts once.
 *
 * @param {Array<{id:number, generation:number}>} appearances
 * @param {number} generations
 * @returns {number}
 */
export function countDuplicateAncestors(appearances, generations) {
  const seen = new Set();
  let duplicates = 0;
  for (const { id, generation } of appearances) {
    if (generation > generations) {
      continue;
    }
    if (seen.has(id)) {
      duplicates += 1;
    } else {
      seen.add(id);
    }
  }
  return duplicates;
}

/**
 * Read a sire x dam pair's pedigree (one query per generation, five at most)
 * and count its duplicate ancestors for both rulings.
 *
 * @param {{sireId:number, damId:number}} pair
 * @param {object} [client] - Prisma client or transaction
 * @returns {Promise<{fragileWindowAppearances: Array<{id:number, generation:number}>,
 *   fragileDuplicates: number, penaltyDuplicates: number}>}
 */
export async function resolveFoalInbreeding({ sireId, damId }, client = prisma) {
  const graph = await fetchPedigreeGraph([sireId, damId], penaltyWindowGenerations, {}, client);
  const appearances = pedigreeAppearances(graph, sireId, damId, penaltyWindowGenerations);
  const fragileWindowAppearances = appearances.filter(
    ({ generation }) => generation <= fragileWindowGenerations,
  );
  return {
    fragileWindowAppearances,
    fragileDuplicates: countDuplicateAncestors(appearances, fragileWindowGenerations),
    penaltyDuplicates: countDuplicateAncestors(appearances, penaltyWindowGenerations),
  };
}

/**
 * One score after the inbreeding penalty: minus `duplicates` percent of it,
 * the reduction rounded half up, never below 0.
 *
 * @param {number} value
 * @param {number} duplicates
 * @returns {number}
 */
export function inbreedingPenalizedScore(value, duplicates) {
  if (!Number.isFinite(value) || !(duplicates > 0)) {
    return value;
  }
  const reduction = Math.round((value * duplicates * penaltyPercentPerDuplicate) / 100);
  return Math.max(0, value - reduction);
}

/**
 * The foal's 12 birth stats after the inbreeding penalty.
 *
 * @param {Record<string, number>} stats
 * @param {number} duplicates - duplicate ancestors within five generations
 * @returns {Record<string, number>}
 */
export function applyInbreedingStatPenalty(stats, duplicates) {
  if (!(duplicates > 0)) {
    return stats;
  }
  const penalized = { ...stats };
  for (const stat of horseStatNames) {
    if (typeof stats[stat] === 'number') {
      penalized[stat] = inbreedingPenalizedScore(stats[stat], duplicates);
    }
  }
  return penalized;
}

/**
 * The foal's conformation after the inbreeding penalty: each of the 8 region
 * scores loses its percentage, and the overall score is recomputed from them.
 *
 * @param {Record<string, number>} scores
 * @param {number} duplicates - duplicate ancestors within five generations
 * @returns {Record<string, number>}
 */
export function applyInbreedingConformationPenalty(scores, duplicates) {
  if (!(duplicates > 0) || !scores || typeof scores !== 'object') {
    return scores;
  }
  const penalized = { ...scores };
  for (const region of conformationRegions) {
    if (typeof scores[region] === 'number') {
      penalized[region] = inbreedingPenalizedScore(scores[region], duplicates);
    }
  }
  penalized.overallConformation = calculateOverallConformation(penalized);
  return penalized;
}
