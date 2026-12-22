/**
 * The bounded database work of a conformation show settlement
 * (Equoria-cmw85.11), run on executeConformationShow's transaction.
 *
 * Settlement used to load whole horse rows (every JSONB column) to score five
 * fields, look up each legacy entry's active groom with its own query, and
 * write each entrant's rewards with two to four statements of its own, all
 * inside one transaction holding a connection of the three-connection
 * production pool. Here the reads are scoped and the writes are grouped by
 * reward tier, so the statement count depends on the reward table, not on the
 * number of entrants. What is awarded is unchanged: the reward table, the
 * capped boost and the titles live in ./conformationShowScoring.mjs. The
 * horse fields a score reads are in ./conformationShowInputs.mjs.
 */

import { creditIncrementedHorsePointsCore } from '../../horses/index.mjs';
import { resolveTitle } from './conformationShowScoring.mjs';

/**
 * The groom fields settlement reads: who presents the horse. The groom's old
 * showHandlingSkill and personality are not scored any more (Equoria-k1p62.9,
 * owner ruling Q-G6-FINAL; the field left the Groom model in Equoria-car5d.6,
 * its column is dropped by Equoria-car5d.8).
 */
export const handlerSelect = {
  id: true,
  name: true,
};

/** Group items' ids by a tier key, keeping first-seen order. */
function idsByTier(items, keyOf, idOf) {
  const tiers = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!tiers.has(key)) {
      tiers.set(key, []);
    }
    tiers.get(key).push(idOf(item));
  }
  return tiers;
}

/**
 * The active groom of every LEGACY entry's horse — an entry from before entries
 * recorded their groom (no groom row and no snapshot), which the owner ruled
 * (2026-10-20) is presented by the horse's current active groom. One query for
 * all of them. A horse with more than one active assignment takes the oldest
 * (lowest id), a fixed choice where the single lookup it replaces had no order.
 *
 * @param {object} tx - the settlement transaction
 * @param {Array<{ groom: object|null, groomSnapshot: unknown, horse: { id: number } }>} entries
 * @returns {Promise<Map<number, object>>} horseId -> groom (handlerSelect)
 */
export async function activeGroomsForLegacyEntries(tx, entries) {
  const legacyHorseIds = entries
    .filter(entry => !entry.groom && entry.groomSnapshot === null)
    .map(entry => entry.horse.id);
  const byHorseId = new Map();
  if (legacyHorseIds.length === 0) {
    return byHorseId;
  }
  const assignments = await tx.groomAssignment.findMany({
    where: { foalId: { in: legacyHorseIds }, isActive: true },
    select: { foalId: true, groom: { select: handlerSelect } },
    orderBy: { id: 'asc' },
  });
  for (const assignment of assignments) {
    if (!byHorseId.has(assignment.foalId)) {
      byHorseId.set(assignment.foalId, assignment.groom);
    }
  }
  return byHorseId;
}

/**
 * Lock the settling horses' rows, in ascending id order (the repository lock order), so
 * two settlements sharing a horse queue instead of deadlocking on the grouped updates.
 *
 * FOR NO KEY UPDATE, the lock the reward updates take anyway (they change no key
 * column): it still queues every other writer of the horse, but not the key-share lock a
 * row that only references the horse takes (Equoria-qc7cx). With FOR UPDATE, an entry of
 * this horse into another conformation show queued its ShowEntry insert behind this
 * settlement while holding the groom this settlement locks next: a deadlock.
 *
 * A horse deleted while its class was held has no row any more (Equoria-cjz1j.1): it is
 * not among the ids returned, and nothing may be written that references it.
 *
 * @param {object} tx - the settlement transaction
 * @param {number[]} horseIds
 * @returns {Promise<Set<number>>} the horses that are there, now locked
 */
export async function lockPresentHorsesTx(tx, horseIds) {
  if (horseIds.length === 0) {
    return new Set();
  }
  const ascending = [...horseIds].sort((a, b) => a - b);
  const rows =
    await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ANY(${ascending}) ORDER BY "id" FOR NO KEY UPDATE`;
  return new Set(rows.map(row => Number(row.id)));
}

/**
 * Award every placed entrant its title points and breeding-value boost, and
 * write any title newly reached. The caller holds the horses (lockPresentHorsesTx).
 *
 * - Equoria-mwjst: breedingValueBoost is a capped increment evaluated by the
 *   database on the row as it is now (the rule applyBreedingValueBoost states),
 *   never an absolute value from a row read earlier. One UPDATE per boost tier.
 * - Equoria-bvddn.21: titlePoints is incremented IN the database, one UPDATE
 *   per points tier, and each title follows the points the database then holds
 *   (read back on this transaction, whose locks keep any other settlement out),
 *   so two settlements sharing a horse cannot clobber each other's points.
 *
 * @param {object} tx - the settlement transaction
 * - Equoria-k1p62.9: the Horse Points of the placing are added in the same
 *   UPDATE as the title points (the Monthly points are the caller's, with its
 *   result totals, after the escrow: the Equoria-mwjst.4 lock order).
 *
 * @param {Array<{ horse: { id: number }, reward: { titlePoints: number, breedingBoostDelta: number },
 *   horsePoints?: number, horsePointsReason?: string }>} placed
 * @param {{ boostCap: number }} rules - the breeding-value boost cap (owned by
 *   conformationShowScoring.mjs)
 * @returns {Promise<Map<number, { newTitle: string|null, breedingValueBoost: number }>>}
 */
export async function applyConformationRewards(tx, placed, { boostCap }) {
  const horseIds = placed.map(p => p.horse.id);
  const boosted = placed.filter(p => p.reward.breedingBoostDelta > 0);
  for (const [delta, ids] of idsByTier(
    boosted,
    p => p.reward.breedingBoostDelta,
    p => p.horse.id,
  )) {
    await tx.$executeRaw`
      UPDATE "horses"
      SET "breedingValueBoost" = LEAST("breedingValueBoost" + ${delta}, ${boostCap})
      WHERE "id" = ANY(${ids})`;
  }

  // Title points and Horse Points (Equoria-k1p62.9: 10 / 5 / 3, 1 to every other
  // finisher) both follow the placing, so one relative UPDATE per placing tier
  // writes both; the Points' stat points and audit rows follow on this transaction.
  const newXpByHorse = new Map();
  for (const [tier, ids] of idsByTier(
    placed,
    p => `${p.reward.titlePoints}:${p.horsePoints ?? 0}`,
    p => p.horse.id,
  )) {
    const [points, horsePoints] = tier.split(':').map(Number);
    const rows = await tx.$queryRaw`
      UPDATE "horses"
      SET "titlePoints" = "titlePoints" + ${points}, "horseXp" = "horseXp" + ${horsePoints}
      WHERE "id" = ANY(${ids})
      RETURNING "id", "horseXp"`;
    for (const row of rows) {
      newXpByHorse.set(Number(row.id), Number(row.horseXp));
    }
  }
  await creditIncrementedHorsePointsCore(
    tx,
    placed.map(p => ({
      horseId: p.horse.id,
      amount: p.horsePoints ?? 0,
      reason: p.horsePointsReason,
      newXp: newXpByHorse.get(p.horse.id),
    })),
  );

  const after = await tx.horse.findMany({
    where: { id: { in: horseIds } },
    select: { id: true, titlePoints: true, currentTitle: true, breedingValueBoost: true },
  });
  const rewarded = new Map();
  const retitled = [];
  for (const horse of after) {
    const newTitle = resolveTitle(horse.titlePoints);
    rewarded.set(horse.id, { newTitle, breedingValueBoost: horse.breedingValueBoost });
    if (newTitle !== horse.currentTitle) {
      retitled.push({ id: horse.id, newTitle });
    }
  }
  for (const [title, ids] of idsByTier(
    retitled,
    r => r.newTitle,
    r => r.id,
  )) {
    await tx.horse.updateMany({ where: { id: { in: ids } }, data: { currentTitle: title } });
  }
  return rewarded;
}
