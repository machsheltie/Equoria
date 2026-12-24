/**
 * Foal Activity Store — canonical derivation layer (Equoria-2emg, Equoria-6iqw)
 *
 * FoalActivity table rows, with GroomInteraction, are the record of foal care
 * (owner ruling 2026-12-04, BF-07-FINAL). Task counts are derived from those
 * rows; no count is cached on the horse.
 *
 * - prisma.foalActivity rows: { foalId, day, activityType, outcome, ... }
 * - Derived count for a task = COUNT(*) WHERE foalId=? AND activityType=task,
 *   over the groom stream only (below)
 */

import prisma from '../../../../packages/database/prismaClient.mjs';

/**
 * FoalActivity stream-source discriminators (Equoria-8yhe3).
 *
 * The FoalActivity table holds TWO streams that are DISJOINT BY DESIGN
 * (Equoria-2emg / 8yhe3 — unifying them was explicitly rejected as
 * data-corrupting):
 *   - groomInteraction: groomCareService.groomHorse ("groom horse"; it replaced
 *     the retired groomController.recordInteraction). This is the ONLY
 *     stream that is counted.
 *   - enrichmentActivity: rows written by the removed player-run
 *     foalModel.completeActivity (Equoria-fr2kg; owner ruling 2026-10-14/15).
 *     Nothing writes this stream any more, but its existing rows remain, so
 *     the exclusion below still matters.
 *
 * Before 8yhe3 the disjointness was an UNENFORCED activityType naming
 * convention, so an enrichment activityType that collided with a groom
 * interactionType was counted with it. The `source` column now ENFORCES the
 * separation: the derivation counts ONLY groom-source rows, so an enrichment
 * row CANNOT be counted regardless of any activityType-namespace collision.
 */
/** Stored source of the groom path; camelCase since migration 20261028190000 (Equoria-pjvp8.4). */
export const groomInteractionSource = 'groomInteraction';

export const foalActivitySource = Object.freeze({
  groomInteraction: groomInteractionSource,
  enrichmentActivity: 'enrichmentActivity',
});

/**
 * Derive the per-task count map for a foal directly from the canonical
 * FoalActivity event log. This is the authoritative `{taskName: count}`
 * shape.
 *
 * ONLY groom-interaction-source rows are counted (Equoria-8yhe3). Legacy rows
 * written before the `source` column existed have source = NULL; those are
 * treated as groom-source because recordInteraction was the only counted
 * writer before 8yhe3. Enrichment-source rows are EXCLUDED by construction so
 * they can never inflate a count.
 *
 * @param {number} foalId - Foal (Horse) id
 * @param {object} db - Prisma client or transaction client
 * @returns {Promise<Object>} `{ taskName: count }` derived from FoalActivity
 */
export async function deriveTaskCountsFromActivities(foalId, db = prisma) {
  const parsedFoalId = parseInt(foalId, 10);
  if (Number.isNaN(parsedFoalId) || parsedFoalId <= 0) {
    throw new Error('Foal ID must be a positive integer');
  }

  const grouped = await db.foalActivity.groupBy({
    by: ['activityType'],
    where: {
      foalId: parsedFoalId,
      // ENFORCEMENT: count only the groom-interaction stream. NULL = legacy
      // pre-8yhe3 row, which can only be groom-origin (the sole counted writer
      // before this column). Enrichment-source rows are excluded so a namespace
      // collision cannot corrupt the count.
      OR: [{ source: foalActivitySource.groomInteraction }, { source: null }],
    },
    _count: { _all: true },
  });

  const counts = {};
  for (const row of grouped) {
    counts[row.activityType] = row._count._all;
  }
  return counts;
}

/**
 * Derive the total task count for a foal from the canonical event log.
 *
 * Source-scoped to the groom stream (Equoria-8yhe3) — the SAME filter as
 * deriveTaskCountsFromActivities, so the total is the sum of those counts, NOT
 * all FoalActivity rows.
 *
 * @param {number} foalId - Foal (Horse) id
 * @returns {Promise<number>} total groom-stream FoalActivity rows for the foal
 */
export async function deriveTotalActivityCount(foalId) {
  const parsedFoalId = parseInt(foalId, 10);
  if (Number.isNaN(parsedFoalId) || parsedFoalId <= 0) {
    throw new Error('Foal ID must be a positive integer');
  }
  return prisma.foalActivity.count({
    where: {
      foalId: parsedFoalId,
      OR: [{ source: foalActivitySource.groomInteraction }, { source: null }],
    },
  });
}

export default {
  foalActivitySource,
  deriveTaskCountsFromActivities,
  deriveTotalActivityCount,
};
