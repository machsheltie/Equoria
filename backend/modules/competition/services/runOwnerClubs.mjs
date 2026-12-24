/**
 * The clubs of the players who own a show's horses when it runs (Equoria-ay5wq).
 *
 * A player can be in several clubs, and leaving one deletes the membership, so the clubs at a
 * past run cannot be worked out later. They are read once at the run and saved beside the owner
 * (rules/runOwner.mjs); a payout never reads them again.
 */

/**
 * Every club of each owner, longest membership first (Q-DESK-1064). One plain read for the
 * whole field: it locks no player, club or membership, so it never waits for a player who is
 * joining or leaving, and none waits for it.
 *
 * @param {object} tx - Prisma transaction client
 * @param {Array<string|null|undefined>} ownerIds - an unowned horse's null is skipped
 * @returns {Promise<Map<string, number[]>>} an owner in no club has no key
 */
export async function clubIdsByOwnerTx(tx, ownerIds) {
  const userIds = [...new Set(ownerIds.filter(Boolean))];
  const clubIdsByOwner = new Map();
  if (userIds.length === 0) {
    return clubIdsByOwner;
  }
  const memberships = await tx.clubMembership.findMany({
    where: { userId: { in: userIds } },
    select: { userId: true, clubId: true },
    orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
  });
  for (const { userId, clubId } of memberships) {
    clubIdsByOwner.set(userId, [...(clubIdsByOwner.get(userId) ?? []), clubId]);
  }
  return clubIdsByOwner;
}
