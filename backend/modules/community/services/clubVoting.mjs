/**
 * Standing and voting in a club's President vote (Equoria-eg6wa.1).
 *
 * Both writes run behind the Club row lock the count takes (clubElectionDecision.mjs), and read
 * whether the vote is open only once they hold it. A vote is therefore either in before the count
 * or refused, never accepted and left out.
 *
 * Any current member may stand and vote, also one who joined after the vote opened, and the
 * president may stand again (Q-DESK-1004, Q-DESK-913).
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { lockClubRowTx } from './clubLock.mjs';

export const votingDone = 'done';
export const voteNotFound = 'notFound';
export const voteNotOpen = 'notOpen';
export const voteIsRunoff = 'isRunoff';
export const alreadyStanding = 'alreadyStanding';
export const candidateNotInVote = 'candidateNotInVote';
export const alreadyVoted = 'alreadyVoted';

const busyMessage = { message: 'Club service is busy right now, please retry in a moment.' };

/**
 * Derives effective election status from startsAt/endsAt at read-time without writing to the DB.
 * A manually-closed election is always closed regardless of dates.
 */
export function resolveElectionStatus(election) {
  if (election.status === 'closed') {
    return 'closed';
  }
  const now = new Date();
  if (election.endsAt <= now) {
    return 'closed';
  }
  if (election.startsAt <= now) {
    return 'open';
  }
  return 'upcoming';
}

/**
 * Run `work(tx, election)` behind the Club lock, on the vote as it is once the lock is held.
 *
 * CWE-639 (Equoria-w386, Equoria-c1cv): the vote is read scoped to the player's membership, so
 * a player outside the club cannot tell a vote from one that does not exist.
 */
async function withLockedVote(electionId, userId, work) {
  // A vote never moves to another club, so its club can be read before the lock.
  const found = await prisma.clubElection.findUnique({
    where: { id: electionId },
    select: { clubId: true },
  });
  if (!found) {
    return { outcome: voteNotFound };
  }
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      if (!(await lockClubRowTx(tx, found.clubId))) {
        return { outcome: voteNotFound };
      }
      const election = await tx.clubElection.findFirst({
        where: { id: electionId, club: { members: { some: { userId } } } },
      });
      if (!election) {
        return { outcome: voteNotFound };
      }
      if (resolveElectionStatus(election) !== 'open') {
        return { outcome: voteNotOpen };
      }
      return work(tx, election);
    }),
    busyMessage,
  );
}

/**
 * Stand for president.
 *
 * @param {{ electionId: number, userId: string, statement: string }} input
 * @returns {Promise<{ outcome: string, candidate?: object }>}
 */
export function standForPresident({ electionId, userId, statement }) {
  return withLockedVote(electionId, userId, async (tx, election) => {
    // Equoria-bvddn.22: a run-off is between the tied candidates only.
    if (election.runoffOfId !== null) {
      return { outcome: voteIsRunoff };
    }
    const existing = await tx.clubCandidate.findUnique({
      where: { electionIdUserId: { electionId, userId } },
    });
    if (existing) {
      return { outcome: alreadyStanding };
    }
    const candidate = await tx.clubCandidate.create({ data: { electionId, userId, statement } });
    return { outcome: votingDone, candidate };
  });
}

/**
 * Vote for a candidate.
 *
 * @param {{ electionId: number, voterId: string, candidateId: number }} input
 * @returns {Promise<{ outcome: string, ballot?: object }>}
 */
export async function castBallot({ electionId, voterId, candidateId }) {
  try {
    return await withLockedVote(electionId, voterId, async tx => {
      const candidate = await tx.clubCandidate.findUnique({ where: { id: candidateId } });
      if (!candidate || candidate.electionId !== electionId) {
        return { outcome: candidateNotInVote };
      }
      const ballot = await tx.clubBallot.create({ data: { electionId, candidateId, voterId } });
      return { outcome: votingDone, ballot };
    });
  } catch (error) {
    // One ballot per voter is the database's rule. Caught out here: inside, the refused insert has
    // already aborted the transaction.
    if (error.code === 'P2002') {
      return { outcome: alreadyVoted };
    }
    throw error;
  }
}
