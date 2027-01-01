/**
 * Deciding a club's President vote (Equoria-bvddn.22, Equoria-eg6wa.1).
 *
 * The one place a vote is decided. The only club vote is for president (Q-DESK-1003), so its
 * `position` text is not read.
 *
 *   - Only current members who are not banned count, as voters and as candidates: a voter who left
 *     or is banned loses the vote (Q-DESK-1005), and if the leading candidate is gone the next
 *     most votes wins (Q-DESK-1006). A frozen player still counts.
 *   - One candidate with the most votes: outcome `won`, and the winner becomes president while the
 *     old president becomes a member (Q-DESK-911).
 *   - The top count is tied: outcome `runoff`, and a one-day round opens at once between the tied
 *     candidates, their statements carried over, repeating until someone wins (owner rulings
 *     2026-10-22 and 2026-10-23). Its winner is seated on every round it decides.
 *   - Nobody voted: a monthly vote changes nothing (Q-DESK-1007); a run-off opens another round
 *     with everyone still standing, even if only one is left (Q-DESK-1068).
 *   - Nobody left to elect: closed with no outcome.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';
import { sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { bannedUserIds } from '../../staff/index.mjs';
import { setClubPresidentTx } from './clubLeadership.mjs';
import { lockClubRowTx } from './clubLock.mjs';

/**
 * Lock everyone who voted or stands in this vote, before their bans are read (Equoria-xacn2). A
 * steward writes a ban under FOR UPDATE on the player's row (staffConductController runAction),
 * so one still being written is waited for and then seen. FOR KEY SHARE does not wait for the
 * money paths (FOR NO KEY UPDATE).
 */
async function lockVotePlayersTx(tx, electionId) {
  await tx.$queryRaw`
    SELECT "id" FROM "User" WHERE "id" IN (
      SELECT "voterId" FROM "ClubBallot" WHERE "electionId" = ${electionId}
      UNION
      SELECT "userId" FROM "ClubCandidate" WHERE "electionId" = ${electionId}
    )
    ORDER BY "id" FOR KEY SHARE`;
}

/**
 * Remove the ballots that no longer count, then list who can still win with their votes.
 *
 * @returns {Promise<Array<{ userId: string, id: number, statement: string, votes: number,
 *   isPresident: boolean, username: string }>>} by candidacy id
 */
async function countVotesTx(tx, { id: electionId, clubId }) {
  const members = await tx.clubMembership.findMany({
    where: { clubId },
    select: { userId: true, role: true },
  });
  const ballots = await tx.clubBallot.findMany({
    where: { electionId },
    select: { id: true, voterId: true, candidateId: true },
  });
  const candidates = await tx.clubCandidate.findMany({
    where: { electionId },
    select: { id: true, userId: true, statement: true, user: { select: { username: true } } },
    orderBy: { id: 'asc' },
  });

  const roles = new Map(members.map(m => [m.userId, m.role]));
  // Again, now behind the Club lock: a vote may have arrived since the first time.
  await lockVotePlayersTx(tx, electionId);
  const banned = await bannedUserIds(tx, [
    ...ballots.map(b => b.voterId),
    ...candidates.map(c => c.userId),
  ]);
  const counts = userId => roles.has(userId) && !banned.has(userId);

  const removed = ballots.filter(b => !counts(b.voterId)).map(b => b.id);
  if (removed.length > 0) {
    await tx.clubBallot.deleteMany({ where: { id: { in: removed } } });
  }

  const votes = new Map();
  for (const ballot of ballots.filter(b => counts(b.voterId))) {
    votes.set(ballot.candidateId, (votes.get(ballot.candidateId) ?? 0) + 1);
  }
  return candidates
    .filter(c => counts(c.userId))
    .map(({ user, ...c }) => ({
      ...c,
      username: user.username,
      votes: votes.get(c.id) ?? 0,
      isPresident: roles.get(c.userId) === 'president',
    }));
}

/** Close this round as tied and open the next one-day round between `tied`. */
async function openRunoffTx(tx, election, tied, now) {
  await tx.clubElection.update({ where: { id: election.id }, data: { outcome: 'runoff' } });
  await tx.clubElection.create({
    data: {
      clubId: election.clubId,
      position: election.position,
      status: 'open',
      startsAt: now,
      endsAt: sameGameClockDaysLater(now, 1),
      runoffOfId: election.id,
      candidates: {
        create: tied.map(c => ({ userId: c.userId, statement: c.statement })),
      },
    },
  });
}

/** Record the winner on this round and on every tied round it decides, back to the first vote. */
async function seatWinnerTx(tx, election, winner) {
  await tx.clubElection.update({
    where: { id: election.id },
    data: { outcome: 'won', winnerCandidateId: winner.id },
  });
  let decidedId = election.runoffOfId;
  while (decidedId !== null) {
    const seat = await tx.clubCandidate.findFirst({
      where: { electionId: decidedId, userId: winner.userId },
      select: { id: true },
    });
    const decided = await tx.clubElection.update({
      where: { id: decidedId },
      data: { winnerCandidateId: seat?.id ?? null },
      select: { runoffOfId: true },
    });
    decidedId = decided.runoffOfId;
  }
}

/** Make the winner president. Returns the notices to write: none when nothing changed hands. */
async function installWinnerTx(tx, election, winner) {
  const replaced = await setClubPresidentTx(tx, election.clubId, winner.userId);
  const payload = {
    clubId: election.clubId,
    clubName: election.club.name,
    electionId: election.id,
  };
  return [
    ...(winner.isPresident ? [] : [{ userId: winner.userId, type: 'clubVoteWon', payload }]),
    ...replaced.map(userId => ({
      userId,
      type: 'clubPresidencyEnded',
      payload: { ...payload, newPresidentName: winner.username },
    })),
  ];
}

/**
 * Close one due vote and decide it, in one transaction. The Club lock puts callers in a line and
 * the close is a guarded claim, so a second caller finds nothing to do: one change of president,
 * one run-off and one notice each, however often this runs.
 *
 * @param {number} electionId
 * @param {Date} now
 * @returns {Promise<null|'won'|'runoff'|'none'>} null when not due, already decided or gone
 */
export async function decideClubElection(electionId, now) {
  // A vote never moves to another club, so its club can be read before the lock.
  const found = await prisma.clubElection.findUnique({
    where: { id: electionId },
    select: { clubId: true },
  });
  if (!found) {
    return null;
  }

  const { outcome, notices } = await prisma.$transaction(async tx => {
    const nothing = { outcome: null, notices: [] };
    // Users before the Club, the order clubLock.mjs names.
    await lockVotePlayersTx(tx, electionId);
    if (!(await lockClubRowTx(tx, found.clubId))) {
      return nothing;
    }
    const claim = await tx.clubElection.updateMany({
      where: { id: electionId, status: { not: 'closed' }, endsAt: { lte: now } },
      data: { status: 'closed' },
    });
    if (claim.count === 0) {
      return nothing;
    }

    const election = await tx.clubElection.findUnique({
      where: { id: electionId },
      select: {
        id: true,
        clubId: true,
        position: true,
        runoffOfId: true,
        club: { select: { name: true } },
      },
    });
    const standing = await countVotesTx(tx, election);
    const topVotes = Math.max(0, ...standing.map(c => c.votes));
    const nobodyVoted = topVotes === 0;
    if (standing.length === 0 || (nobodyVoted && election.runoffOfId === null)) {
      return { outcome: 'none', notices: [] };
    }

    const leaders = standing.filter(c => c.votes === topVotes);
    if (nobodyVoted || leaders.length > 1) {
      await openRunoffTx(tx, election, leaders, now);
      return { outcome: 'runoff', notices: [] };
    }

    const [winner] = leaders;
    await seatWinnerTx(tx, election, winner);
    const toTell = await installWinnerTx(tx, election, winner);
    for (const { userId, type, payload } of toTell) {
      await createNotificationTx(tx, userId, type, payload);
    }
    return { outcome: 'won', notices: toTell };
  });

  for (const { userId, type, payload } of notices) {
    finalizeNotificationAfterCommit(userId, type, payload);
  }
  return outcome;
}
