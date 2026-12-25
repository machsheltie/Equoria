/**
 * Who owns a show's horses when it runs, and the clubs those players are in (Equoria-vc855,
 * Equoria-ay5wq).
 *
 * A player can be in several clubs, and leaving one deletes the membership, so neither the owner
 * nor the clubs at a past run can be worked out later. They are read once at the run and saved
 * together (rules/runOwner.mjs); a payout never reads them again.
 */

/**
 * The owner of each horse now, and every club of that owner, longest membership first
 * (Q-DESK-1064).
 *
 * One statement for the whole field, so all of it is true of one moment. Two would not be: under
 * Read Committed each sees what is committed when it starts, and a sale, a leave or a join
 * between them saves an owner beside clubs that player was never in while owning the horse. It
 * is raw SQL because Prisma loads a relation with a statement of its own.
 *
 * It takes no row lock, so it never waits for a player who is selling, joining or leaving, and
 * none waits for it.
 *
 * @param {object} tx - Prisma transaction client
 * @param {number[]} horseIds
 * @returns {Promise<Map<number, { runOwnerUserId: string|null, runOwnerClubIds: number[] }>>}
 *   one record for every horse asked. The clubs are always known here, so an empty list says "in
 *   no club"; a horse nobody owns, or that is gone, has a null owner and no clubs
 */
export async function runOwnersTx(tx, horseIds) {
  const owners = new Map(horseIds.map(id => [id, { runOwnerUserId: null, runOwnerClubIds: [] }]));
  if (owners.size === 0) {
    return owners;
  }
  const rows = await tx.$queryRaw`
    SELECT h."id" AS "horseId", h."userId" AS "runOwnerUserId",
           ARRAY(
             SELECT m."clubId" FROM "ClubMembership" m
             WHERE m."userId" = h."userId"
             ORDER BY m."joinedAt", m."id"
           ) AS "runOwnerClubIds"
    FROM "horses" h
    WHERE h."id" = ANY(${[...owners.keys()]}::int[])`;
  for (const { horseId, ...owner } of rows) {
    owners.set(horseId, owner);
  }
  return owners;
}
