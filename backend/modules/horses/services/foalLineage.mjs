/**
 * The ancestry a foal's birth-time trait roll reads (extracted from
 * foalingService.mjs, Equoria-cmw85.13).
 *
 * Reads the sire/dam ancestry through the shared batched pedigree walker: ONE
 * `findMany` per generation (three at most), instead of one `findUnique` per
 * ancestor, on every foal birth inside the sequential foaling job.
 */

import { fetchPedigreeGraph, walkPedigreesInGraph } from './pedigreeWalker.mjs';

/**
 * Walk the sire/dam ancestry up to `generations` generations and return a
 * flattened array of ancestor records, sire then dam first, then each
 * generation in breadth-first order, each horse once (cycle-guarded). The
 * shape matches the legacy controller output so trait roll logic keeps its
 * existing behavior.
 *
 * A failed read throws. An empty list would look like a family that does not
 * qualify and cost the foal its lineage bonus for good; a birth that fails here
 * has written nothing, so the nightly job delivers the mare the next night
 * (Equoria-mdwp6).
 *
 * @param {number} sireId
 * @param {number} damId
 * @param {number} generations
 * @returns {Promise<Array<{id:number,name:string,discipline:string|null,disciplineScores:unknown,generation:number,temperament:unknown}>>}
 */
export async function gatherLineage(sireId, damId, generations) {
  const graph = await fetchPedigreeGraph([sireId, damId], generations, {
    disciplineScores: true,
    temperament: true,
  });

  return walkPedigreesInGraph(graph, [sireId, damId], generations).map(({ id, generation }) => {
    const horse = graph.get(id);

    let primaryDiscipline = null;
    if (horse.disciplineScores && typeof horse.disciplineScores === 'object') {
      let maxScore = 0;
      Object.entries(horse.disciplineScores).forEach(([discipline, score]) => {
        if (typeof score === 'number' && score > maxScore) {
          maxScore = score;
          primaryDiscipline = discipline;
        }
      });
    }

    return {
      id: horse.id,
      name: horse.name,
      discipline: primaryDiscipline,
      disciplineScores: horse.disciplineScores,
      generation,
      temperament: horse.temperament,
    };
  });
}
