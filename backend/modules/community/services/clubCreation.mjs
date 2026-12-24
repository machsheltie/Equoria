/**
 * Creating a club (Equoria-nsgsk, owner ruling chat-1224-club-founding, 2026-12-24: "No members can
 * found clubs. They should be created by me only.").
 *
 * The staff module's owner-only route is the one caller. It reaches this by port
 * (backend/app/routers.mjs), because community already imports staff.
 */

/**
 * Creates a club with no members and no president; its first monthly vote seats one
 * (clubMonthlyVote.mjs). It starts with the coins every club starts with (the column default).
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ name: string, type: string, category: string, description: string }} input checked by
 *   the caller
 * @returns {Promise<object|null>} the club, or null when the name is taken
 */
export async function createClubTx(tx, { name, type, category, description }) {
  // Serialise creates of one name, so a double click answers "already taken".
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`clubName:${name}`}))`;
  const taken = await tx.club.findUnique({ where: { name }, select: { id: true } });
  if (taken) {
    return null;
  }
  return tx.club.create({
    data: { name, type, category, description },
    select: { id: true, name: true, type: true, category: true, description: true },
  });
}
