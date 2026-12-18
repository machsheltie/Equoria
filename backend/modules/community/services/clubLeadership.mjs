/**
 * Club leadership transfer write (Equoria-17hnd).
 *
 * The controller's president check is only a fast path: two transfers from the
 * same president can both pass it. The authoritative check runs here, INSIDE
 * the transaction, under a row lock on the caller's membership row (the one
 * row every transfer from this president writes). The loser blocks on the
 * lock, then sees it is no longer president and is refused instead of
 * creating a second president.
 *
 * Equoria-x7ty9: the transfer then locks the TARGET's membership row too and
 * re-checks it, and leaving takes that same row lock before it re-checks the
 * member's role. Lock order is always president row, then target row (a leave
 * only ever takes its own row), so the two cannot deadlock, and the club can
 * never end up with zero presidents or a half-applied transfer.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';

export const leadershipTransferred = 'transferred';
export const leadershipChanged = 'leadershipChanged';
export const leadershipTargetLeft = 'targetLeft';
export const membershipLeft = 'left';
export const membershipMissing = 'notMember';
export const membershipIsPresident = 'isPresident';

/**
 * @returns {Promise<'transferred'|'leadershipChanged'|'targetLeft'>}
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
      const [targetRow] = await tx.$queryRaw`
        SELECT id FROM "ClubMembership"
        WHERE "clubId" = ${clubId} AND "userId" = ${newPresidentId} FOR UPDATE
      `;
      if (!targetRow) {
        return leadershipTargetLeft;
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

/**
 * Leave a club. The role is read under the member's own row lock (the lock a
 * transfer to this member takes), so a transfer that committed first is seen
 * and the president is never deleted.
 *
 * @returns {Promise<'left'|'notMember'|'isPresident'>}
 */
export function leaveMembership({ clubId, userId }) {
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      const [locked] = await tx.$queryRaw`
        SELECT role FROM "ClubMembership"
        WHERE "clubId" = ${clubId} AND "userId" = ${userId} FOR UPDATE
      `;
      if (!locked) {
        return membershipMissing;
      }
      if (locked.role === 'president') {
        return membershipIsPresident;
      }
      await tx.clubMembership.delete({ where: { clubIdUserId: { clubId, userId } } });
      return membershipLeft;
    }),
    { message: 'Club service is busy right now, please retry in a moment.' },
  );
}
