/**
 * groomConformationReadiness.mjs (Equoria-u5q75; moved from utils/competitionEntryRules.mjs)
 *
 * Owned by the grooms module so the shared entry-rules file imports nothing from
 * a module. The next-action suggestions (modules/users) read it through the grooms barrel.
 */

import { checkGroomMayWork } from '../rules/groomWorkRules.mjs';

/**
 * Which of these horses have a groom ready for a conformation entry (C11): an
 * active assignment, to a groom on `userId`'s staff, who may work now
 * (checkGroomMayWork). How long the groom has been assigned does not matter
 * (owner ruling 2026-10-29, q272, Equoria-roa3f). The same groom rules the entry
 * transaction applies (checkConformationEntryInTx), so a suggestion built on it
 * is one the entry will accept. Works with the prisma client or a tx client.
 *
 * @param {object} db
 * @param {number[]} horseIds
 * @param {string} userId
 * @returns {Promise<Set<number>>}
 */
export async function loadHorsesWithConformationGroom(db, horseIds, userId) {
  if (horseIds.length === 0) {
    return new Set();
  }
  const ready = await findReadyAssignments(db, { foalId: { in: horseIds } }, userId);
  return new Set(ready.map(row => row.foalId));
}

/** The active assignments matching `where` whose groom is on `userId`'s staff and may work, by groom id. */
async function findReadyAssignments(db, where, userId) {
  const rows = await db.groomAssignment.findMany({
    where: { ...where, userId, isActive: true },
    orderBy: { groomId: 'asc' },
    select: {
      id: true,
      foalId: true,
      groomId: true,
      groom: {
        select: { userId: true, name: true, retired: true, isActive: true, feeUnpaidSince: true },
      },
    },
  });
  return rows.filter(row => row.groom?.userId === userId && checkGroomMayWork(row.groom).allowed);
}

/**
 * Hold one ready groom of this horse for the rest of the caller's transaction
 * (Equoria-6y89o, owner ruling Q-DESK-549): true when the horse has one, and then
 * it still has one when the caller commits. The rule is
 * loadHorsesWithConformationGroom's, read again once the groom's row is locked.
 *
 * What the two locks shut out:
 * - The Groom row (FOR NO KEY UPDATE, the lock an update of it takes): a release,
 *   a retirement, an unpaid fee, a removed assignment and the undo of a time-back
 *   that makes the horse 21 again each write or lock it before they end anything.
 * - The Horse row (FOR KEY SHARE, the lock a row naming the horse takes anyway): a
 *   new or replacing assignment locks the horse FOR UPDATE first. That door does not
 *   touch the groom it replaces, so the horse is what orders it.
 * A sale is ordered by the seller's User row, which the caller already holds. A horse
 * retiring on its 21st birthday or at a foaling loses its staff under its own row only,
 * but the entry rules refuse a horse that old before this is asked.
 *
 * Lock order: Horse, then Groom, as the assignment and the show settlements take
 * them; several grooms in ascending id. Call it with the User and show rows held.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ horseId: number, userId: string }} input
 * @returns {Promise<boolean>}
 */
export async function holdReadyGroomTx(tx, { horseId, userId }) {
  await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horseId} FOR KEY SHARE`;
  for (const { id, groomId } of await findReadyAssignments(tx, { foalId: horseId }, userId)) {
    await tx.$queryRaw`SELECT "id" FROM "grooms" WHERE "id" = ${groomId} FOR NO KEY UPDATE`;
    if ((await findReadyAssignments(tx, { id }, userId)).length === 1) {
      return true;
    }
  }
  return false;
}
