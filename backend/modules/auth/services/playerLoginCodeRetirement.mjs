/**
 * Retire a player's outstanding sign-in codes (Equoria-7gsqq), the player side
 * of retireStaffCheckinCodesTx: every path that changes the password or the
 * verified email calls it inside its own transaction, so a code sent before the
 * change can never open a session after it.
 *
 * LOCK ORDER: call this AFTER the transaction's User row write. Sign-in locks
 * the User row before it touches a code row.
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {string} userId
 * @param {Date} [now]
 * @returns {Promise<number>} how many codes were retired
 */
export async function retirePlayerLoginCodesTx(tx, userId, now = new Date()) {
  const { count } = await tx.playerLoginCode.updateMany({
    where: { userId, usedAt: null, retiredAt: null },
    // Also expired, so the retention job deletes it on the usual schedule.
    data: { retiredAt: now, expiresAt: now },
  });
  return count;
}
