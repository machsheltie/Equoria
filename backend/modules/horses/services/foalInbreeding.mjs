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
 *   - Q-DESK-819 A (2026-12-16): only the shared horse itself is a duplicate,
 *     never the horses behind it. Half-siblings are 1 duplicate, full siblings
 *     2, whatever depth the pedigree has.
 *   - Q-DESK-821 A (2026-12-16): the cut rounds any part-point UP, so every
 *     duplicate costs at least 1 point on each stat and conformation score
 *     above 0.
 *   - Q-DESK-822 B (2026-12-16): every extra appearance of a horse counts
 *     (3 appearances = 2 duplicates, 4 = 3).
 *
 * Counting. The parents are generation 1, the grandparents generation 2, and
 * so on. The pedigree is walked generation by generation (nearest first), so a
 * horse's first appearance is its nearest one. Each further appearance of a
 * horse within the window is one duplicate, and the walk does not go behind a
 * repeated appearance: its ancestors were walked at the first appearance, so
 * they never add duplicates through the repeat. A horse that genuinely stands
 * in three separate places (not explained by a repeat below it) is two
 * duplicates, in four places three (Q-DESK-822 B); an ancestor of a shared
 * horse that also stands in an unrelated branch counts once more. So a sire
 * bred to his own daughter is 1 duplicate
 * (the sire). The earlier walk (gatherLineage) lists each horse once, so it
 * could never show a duplicate (BRE-04); the lineage stat bonus keeps reading
 * that walk, where each ancestor counts once by its own ruling.
 *
 * Rounding (Q-DESK-821 A): stats and conformation scores are whole numbers.
 * The penalty takes off the duplicate count's percentage of the score with any
 * part-point rounded UP, and never less than one point per duplicate. A score
 * of 0 stays 0 and no score goes below 0. So on any score up to 100 (every
 * conformation region, and the 1-25 stats horses have today) each duplicate
 * costs exactly one point; above 100 the cut is the percentage rounded up
 * (150 with 3 duplicates: 4.5 -> 5).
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
 * The ancestor appearances of a sire x dam foal that count, up to `generations`
 * (parents = generation 1), nearest generation first. Pure: reads an
 * already-fetched graph. A horse is listed at each slot it reaches, but the
 * walk stops behind a repeated appearance (Q-DESK-819 A): only the first,
 * nearest appearance of a horse leads on to its parents. Ids absent from the
 * graph are skipped. `path` is the way there from the foal: ['sire', 'dam'] is
 * the sire's dam (Equoria-omqzc.9, the Breeding Specialist's report).
 *
 * @param {Map<number, {id:number,sireId:number|null,damId:number|null}>} graph
 * @param {number} sireId
 * @param {number} damId
 * @param {number} generations
 * @returns {Array<{id:number, generation:number, path:Array<'sire'|'dam'>}>}
 */
export function pedigreeAppearancesWithPath(graph, sireId, damId, generations) {
  const appearances = [];
  const walked = new Set();
  let frontier = [
    { id: sireId, path: ['sire'] },
    { id: damId, path: ['dam'] },
  ];
  for (let generation = 1; generation <= generations && frontier.length > 0; generation += 1) {
    const next = [];
    for (const { id, path } of frontier) {
      const row = id ? graph.get(id) : undefined;
      if (!row) {
        continue;
      }
      appearances.push({ id, generation, path });
      if (walked.has(id)) {
        continue; // a repeat: its ancestors were walked at its nearer first appearance
      }
      walked.add(id);
      next.push(
        { id: row.sireId, path: [...path, 'sire'] },
        { id: row.damId, path: [...path, 'dam'] },
      );
    }
    frontier = next;
  }
  return appearances;
}

/**
 * {@link pedigreeAppearancesWithPath} without the paths: what foaling counts.
 *
 * @returns {Array<{id:number, generation:number}>}
 */
export function pedigreeAppearances(graph, sireId, damId, generations) {
  return pedigreeAppearancesWithPath(graph, sireId, damId, generations).map(
    ({ id, generation }) => ({ id, generation }),
  );
}

/**
 * Duplicate ancestors among the appearances within `generations`: each
 * appearance of a horse beyond its first counts once. Fed by
 * pedigreeAppearances, which already leaves out the horses behind a repeat.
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
 * One score after the inbreeding penalty (Q-DESK-815, Q-DESK-821 A): minus
 * `duplicates` percent of it with any part-point rounded up, and at least one
 * point per duplicate; never below 0, and a score of 0 stays 0.
 *
 * @param {number} value
 * @param {number} duplicates
 * @returns {number}
 */
export function inbreedingPenalizedScore(value, duplicates) {
  if (!Number.isFinite(value) || !(value > 0) || !(duplicates > 0)) {
    return value;
  }
  const percentCut = Math.ceil((value * duplicates * penaltyPercentPerDuplicate) / 100);
  const reduction = Math.max(duplicates, percentCut);
  return Math.max(0, value - reduction);
}

/**
 * The foal's ten birth stats after the inbreeding penalty.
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
