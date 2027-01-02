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
 *
 * Equoria-eg6wa.1: both lock the Club row before any membership row, as the count of a
 * President vote does (clubElectionDecision.mjs), so a transfer, a leave and a count of one
 * club queue. Who is president changes only in setClubPresidentTx; the database refuses a
 * second one (ClubMembership_one_president_per_club).
 *
 * Equoria-qay8x: a club is not handed to a banned player, in the vote's sense of banned
 * (bannedUserIds). The transfer holds the target's User row FOR KEY SHARE, taken before the Club
 * lock as clubLock.mjs orders, so a ban still being written is waited for and then seen.
 *
 * Equoria-oxpp5: leaving also takes the member out of the club's running President votes
 * (clubVoteWithdrawal.mjs), in the same transaction.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import { finalizeNotificationAfterCommit } from '../../../utils/notificationService.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { bannedUserIds } from '../../staff/index.mjs';
import { lockClubRowTx } from './clubLock.mjs';
import { withdrawFromRunningVotesTx } from './clubVoteWithdrawal.mjs';

export const leadershipTransferred = 'transferred';
export const leadershipChanged = 'leadershipChanged';
export const leadershipTargetLeft = 'targetLeft';
export const leadershipTargetBanned = 'targetBanned';
export const membershipLeft = 'left';
export const membershipMissing = 'notMember';
export const membershipIsPresident = 'isPresident';

/**
 * Make one member the club's only president; whoever was president becomes a member. The role and
 * Club.leaderId change together. The caller holds the Club lock (lockClubRowTx).
 *
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {number} clubId
 * @param {string} userId a current member of the club
 * @returns {Promise<string[]>} the players who stopped being president
 */
export async function setClubPresidentTx(tx, clubId, userId) {
  const others = { clubId, role: 'president', userId: { not: userId } };
  const replaced = await tx.clubMembership.findMany({ where: others, select: { userId: true } });
  // Demote first: the one-president index is checked on every statement.
  await tx.clubMembership.updateMany({ where: others, data: { role: 'member' } });
  const installed = await tx.clubMembership.updateMany({
    where: { clubId, userId },
    data: { role: 'president' },
  });
  if (installed.count !== 1) {
    throw new Error(`Club ${clubId}: the new president is not a member, so nothing was changed`);
  }
  await tx.club.update({ where: { id: clubId }, data: { leaderId: userId }, select: { id: true } });
  return replaced.map(row => row.userId);
}

/**
 * @returns {Promise<'transferred'|'leadershipChanged'|'targetLeft'|'targetBanned'>}
 */
export function transferPresidency({ clubId, userId, newPresidentId }) {
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      // A steward writes a ban under FOR UPDATE on this row (staffConductController runAction).
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${newPresidentId} FOR KEY SHARE`;
      if (!(await lockClubRowTx(tx, clubId))) {
        return leadershipChanged;
      }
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
      if ((await bannedUserIds(tx, [newPresidentId])).has(newPresidentId)) {
        return leadershipTargetBanned;
      }
      await setClubPresidentTx(tx, clubId, newPresidentId);
      return leadershipTransferred;
    }),
    { message: 'Club service is busy right now, please retry in a moment.' },
  );
}

/**
 * Leave a club. The role is read under the member's own row lock (the lock a
 * transfer to this member takes), so a transfer that committed first is seen
 * and the president is never deleted. A member who may leave is first taken out
 * of the club's running votes, and the voters that frees are told, all or nothing.
 *
 * @returns {Promise<'left'|'notMember'|'isPresident'>}
 */
export async function leaveMembership({ clubId, userId }) {
  const { outcome, notices = [] } = await withRetryableTxMapping(
    prisma.$transaction(async tx => {
      if (!(await lockClubRowTx(tx, clubId))) {
        return { outcome: membershipMissing };
      }
      const [locked] = await tx.$queryRaw`
        SELECT role FROM "ClubMembership"
        WHERE "clubId" = ${clubId} AND "userId" = ${userId} FOR UPDATE
      `;
      if (!locked) {
        return { outcome: membershipMissing };
      }
      if (locked.role === 'president') {
        return { outcome: membershipIsPresident };
      }
      // Whether a vote is still running is read behind the lock, as a voter reads it.
      const told = await withdrawFromRunningVotesTx(tx, { clubId, userId, now: new Date() });
      await tx.clubMembership.delete({ where: { clubIdUserId: { clubId, userId } } });
      return { outcome: membershipLeft, notices: told };
    }),
    { message: 'Club service is busy right now, please retry in a moment.' },
  );

  for (const notice of notices) {
    finalizeNotificationAfterCommit(notice.userId, notice.type, notice.payload);
  }
  return outcome;
}
