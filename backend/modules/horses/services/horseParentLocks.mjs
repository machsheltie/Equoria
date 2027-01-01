/**
 * Hold horses and their parents, for a transaction that will update a horse more than once
 * (Equoria-qtkfo).
 *
 * From the second time on that one transaction updates a horse, PostgreSQL checks all its foreign
 * keys again, changed or not, and so needs its parents' rows. Taken only then, a parent can be
 * held by a rider or trainer who is leaving: that holds all their horses FOR UPDATE, lowest id
 * first, and would by then wait for the horse this transaction holds: a deadlock. So parents and
 * horses are taken here, in one pass, lowest id first, before the first update.
 *
 * The horses get FOR NO KEY UPDATE, the lock their updates take: it queues every other writer of
 * the horse, but not a row that only references it. With FOR UPDATE, an entry of the horse into
 * another show queued behind a settlement while holding the groom that settlement locks next
 * (Equoria-qc7cx). A parent that is not itself one of the horses gets only FOR KEY SHARE, the
 * lock the foreign-key check takes.
 *
 * One statement, whatever the number of horses. MATERIALIZED and sorted: each LATERAL part runs
 * once per id, in the order the ids leave the sort, and only the one for that id's kind locks.
 */

/**
 * @param {object} tx - the caller's transaction; the accounts it needs are already locked
 * @param {number[]} horseIds - the horses it will update
 * @returns {Promise<Set<number>>} those of them that are there, now held. One that is gone is not
 *   among them, and nothing may be written that references it.
 */
export async function holdHorsesAndParentsTx(tx, horseIds) {
  if (horseIds.length === 0) {
    return new Set();
  }
  const rows = await tx.$queryRaw`
    WITH wanted AS MATERIALIZED (
      SELECT x."id", bool_or(x."isWritten") AS "isWritten"
      FROM (
        SELECT unnest(${horseIds}::int[]) AS "id", true AS "isWritten"
        UNION ALL
        SELECT p."id", false
        FROM "horses" h CROSS JOIN LATERAL (VALUES (h."sireId"), (h."damId")) AS p("id")
        WHERE h."id" = ANY(${horseIds}::int[]) AND p."id" IS NOT NULL
      ) x
      GROUP BY x."id"
      ORDER BY x."id"
    )
    SELECT written."id" AS "horseId", parent."id" AS "parentId"
    FROM wanted w
    LEFT JOIN LATERAL (
      SELECT h."id" FROM "horses" h WHERE h."id" = w."id" AND w."isWritten" FOR NO KEY UPDATE OF h
    ) written ON true
    LEFT JOIN LATERAL (
      SELECT h."id" FROM "horses" h WHERE h."id" = w."id" AND NOT w."isWritten" FOR KEY SHARE OF h
    ) parent ON true`;
  return new Set(rows.filter(row => row.horseId !== null).map(row => Number(row.horseId)));
}
