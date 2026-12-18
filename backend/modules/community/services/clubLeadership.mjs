/**
 * Club leadership transfer write (Equoria-17hnd).
 *
 * The controller's president check is only a fast path: two transfers from the
 * same president can both pass it. The authoritative check runs here, INSIDE
 * the transaction, under a row lock on the caller's membership row (the one
 * row every transfer from this president writes). The loser blocks on the
 * lock, then sees it is no longer president and is refused instead of
 * creating a second president.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';

export const leadershipTransferred = 'transferred';
export const leadershipChanged = 'leadershipChanged';

/**
 * @returns {Promise<'transferred'|'leadershipChanged'>}
 */
export function transferPresidency({ clubId, userId, newPresidentId }) {
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      const [locked] = await tx.$queryRaw`
        SELECT role FROM "ClubMembership"
        WHERE "clubId" = ${clubId} AND "userId" = ${userId} FOR UPDATE
      `;
      if (!locked || locked.role !== 'president') {
        return leadershipChanged;
      }
      await tx.clubMembership.update({
        where: { clubIdUserId: { clubId, userId } },
        data: { role: 'member' },
      });
      await tx.clubMembership.update({
        where: { clubIdUserId: { clubId, userId: newPresidentId } },
        data: { role: 'president' },
      });
      await tx.club.update({ where: { id: clubId }, data: { leaderId: newPresidentId } });
      return leadershipTransferred;
    }),
    { message: 'Club service is busy right now, please retry in a moment.' },
  );
}
