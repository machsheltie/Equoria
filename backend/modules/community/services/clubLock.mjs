/**
 * The one lock on a club (Equoria-yu25a, Equoria-eg6wa.1).
 *
 * Every transaction that changes who leads a club, a candidacy, a ballot or a vote, and every
 * one that moves the club's coins, locks the Club row first. Order everywhere: User rows (money
 * paths, and the count of a vote for its voters and candidates), Club, ClubElection, ClubMembership, ClubCandidate and ClubBallot, notifications.
 */

/**
 * Lock a club's row (FOR NO KEY UPDATE, as the other money paths take theirs, so joining a club
 * never waits for it). No-op for a null id. Returns false when the club no longer exists.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number|null|undefined} clubId
 * @returns {Promise<boolean>}
 */
export async function lockClubRowTx(tx, clubId) {
  if (!clubId) {
    return false;
  }
  const rows = await tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${clubId} FOR NO KEY UPDATE`;
  return rows.length === 1;
}
