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
  const rows = await db.groomAssignment.findMany({
    where: { foalId: { in: horseIds }, userId, isActive: true },
    select: {
      foalId: true,
      groom: {
        select: { userId: true, name: true, retired: true, isActive: true, feeUnpaidSince: true },
      },
    },
  });
  const ready = new Set();
  for (const row of rows) {
    if (row.groom?.userId === userId && checkGroomMayWork(row.groom).allowed) {
      ready.add(row.foalId);
    }
  }
  return ready;
}
