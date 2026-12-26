/**
 * Outage time-back: the one place it takes horses (Equoria-83sgo).
 *
 * Every player action that takes several horses takes them lowest id first: deleting a barn,
 * letting a rider go, a stud booking. The rulebook moves one clock at a time, each on its own
 * set of horses, so ordering each statement would not order the whole time-back: one rule could
 * hold a horse that a later rule's horse sorts before. So all of them are taken here, in one
 * pass, before the first rule touches a horse; the rules after it only take again what is held,
 * and work out each new value then, on the row as it is once held.
 *
 * MATERIALIZED and sorted: the rows are locked in the order they leave the sort. FOR NO KEY
 * UPDATE, the lock the rules take (timeBackRules.mjs).
 */

/**
 * Apply: every horse. Nearly every one has a clock from before the outage, and a horse that
 * starts to match a rule while this waits (one trained meanwhile) must be held too. A horse
 * not saved yet when this reads is not held. It almost always has a higher id than the held ones,
 * though not surely: ids are handed out before the new horse is saved.
 * @returns {Promise<number>} how many horses are held
 */
export async function lockHorsesForApplyTx(tx) {
  const [{ n }] = await tx.$queryRaw`
    WITH held AS MATERIALIZED (
      SELECT h."id" FROM "horses" h ORDER BY h."id" FOR NO KEY UPDATE OF h
    )
    SELECT count(*)::int AS n FROM held`;
  return n;
}

/**
 * Undo: every horse the time-back recorded a change of, still there.
 * @returns {Promise<number>} how many horses are held
 */
export async function lockHorsesForUndoTx(tx, timeBackId) {
  const [{ n }] = await tx.$queryRaw`
    WITH held AS MATERIALIZED (
      SELECT h."id" FROM "horses" h
      WHERE h."id" IN (
        SELECT "rowId"::int FROM "time_back_changes"
        WHERE "timeBackId" = ${timeBackId} AND "tableName" = 'horses')
      ORDER BY h."id"
      FOR NO KEY UPDATE OF h
    )
    SELECT count(*)::int AS n FROM held`;
  return n;
}
