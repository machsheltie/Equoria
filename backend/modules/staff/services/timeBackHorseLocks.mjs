/**
 * Outage time-back: the one place it takes horses (Equoria-83sgo).
 *
 * Every player action that takes several horses takes them lowest id first: deleting a barn,
 * letting a rider go, a stud booking. The rulebook moves one clock at a time, each on its own
 * set of horses, so ordering each statement would not order the whole time-back: one rule could
 * hold a horse that a later rule's horse sorts before. So all of them are taken here, in one
 * pass, before the first rule touches a horse; the rules after it move only the horses it took
 * (applyFieldRuleTx), so they only take again what is held, and work out each new value then, on
 * the row as it is once held.
 *
 * MATERIALIZED and sorted: the rows are locked in the order they leave the sort. FOR NO KEY
 * UPDATE, the lock the rules take (timeBackRules.mjs).
 */

/**
 * Apply: every horse. Nearly every one has a clock from before the outage, and a horse that
 * starts to match a rule while this waits (one trained meanwhile) must be held too.
 *
 * A horse not saved yet when this reads is not held, and no rule may move it: ids are handed out
 * before a horse is saved, so it can sort before a held one, and taking it late would break the
 * order. It is owed nothing. It is being bought or given right now, after the outage, so its
 * clocks lost no time, just like a horse bought the moment the time-back is done. A foal, whose
 * hunger clock comes from its mare, is never saved now: the foaling job waits for the time-back.
 * @returns {Promise<number[]>} the ids of the horses held, the only ones the rules may move
 */
export async function lockHorsesForApplyTx(tx) {
  const [{ ids }] = await tx.$queryRaw`
    WITH held AS MATERIALIZED (
      SELECT h."id" FROM "horses" h ORDER BY h."id" FOR NO KEY UPDATE OF h
    )
    SELECT ARRAY(SELECT "id" FROM held) AS ids`;
  return ids;
}

/**
 * Undo: every horse the time-back recorded a change of, still there, and their parents.
 *
 * The undo moves one clock at a time, so a horse with two moved clocks is updated twice, and from
 * the second time on PostgreSQL checks all its foreign keys again: it needs the rows of its sire
 * and dam too. Taken only then they would come out of order, and letting a rider go, which holds
 * a dam while it waits for her foal, was a deadlock (Equoria-qtkfo). Apply holds every horse.
 */
export async function lockHorsesForUndoTx(tx, timeBackId) {
  await tx.$queryRaw`
    WITH recorded AS (
      SELECT "rowId"::int AS "id" FROM "time_back_changes"
      WHERE "timeBackId" = ${timeBackId} AND "tableName" = 'horses'
    ), held AS MATERIALIZED (
      SELECT h."id" FROM "horses" h
      WHERE h."id" IN (
        SELECT "id" FROM recorded
        UNION
        SELECT unnest(ARRAY[r."sireId", r."damId"]) FROM "horses" r
        WHERE r."id" IN (SELECT "id" FROM recorded))
      ORDER BY h."id"
      FOR NO KEY UPDATE OF h
    )
    SELECT count(*)::int AS n FROM held`;
}
