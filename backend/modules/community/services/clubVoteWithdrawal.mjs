/**
 * What a member takes out of the club's running President votes when they leave
 * (Equoria-oxpp5).
 *
 * Their own vote stops counting (Q-DESK-1005). If they stand, they are withdrawn, the votes cast
 * for them are removed so those voters may vote again (Q-DESK-912), and each of those voters is
 * told (Q-DESK-1010). A vote that is closed or past its end is history and is not touched.
 * In a run-off nobody new may stand, so when the last candidate goes the notice says that nobody
 * is left (`nobodyLeft`) and not that they may vote again (Equoria-wy2jn).
 *
 * Leaving is the only way a player stops being a member. A ban is not leaving: the count passes a
 * banned voter or candidate over (clubElectionDecision.mjs). Anything that later removes a
 * membership in another way has to call this too.
 *
 * The caller holds the Club lock (lockClubRowTx), which every vote and candidacy is written
 * behind, so none can arrive between the removals here.
 */
import { createNotificationTx } from '../../../utils/notificationService.mjs';

/**
 * @param {import('@prisma/client').Prisma.TransactionClient} tx
 * @param {{ clubId: number, userId: string, now: Date }} leaver `now` as read behind the lock
 * @returns {Promise<Array<{ userId: string, type: string, payload: object }>>} the notices
 *   written, to publish after the commit
 */
export async function withdrawFromRunningVotesTx(tx, { clubId, userId, now }) {
  const election = { clubId, status: { not: 'closed' }, endsAt: { gt: now } };
  // Their own vote first, so that a vote for themself is not one of the voters to tell.
  await tx.clubBallot.deleteMany({ where: { voterId: userId, candidate: { election } } });

  const candidacies = await tx.clubCandidate.findMany({
    where: { userId, election },
    select: {
      id: true,
      electionId: true,
      user: { select: { username: true } },
      election: { select: { runoffOfId: true, club: { select: { name: true } } } },
      ballots: { select: { voterId: true } },
    },
    orderBy: { id: 'asc' },
  });
  if (candidacies.length === 0) {
    return [];
  }
  const ids = candidacies.map(candidacy => candidacy.id);
  await tx.clubBallot.deleteMany({ where: { candidateId: { in: ids } } });
  await tx.clubCandidate.deleteMany({ where: { id: { in: ids } } });
  const stillStanding = await tx.clubCandidate.findMany({
    where: { electionId: { in: candidacies.map(candidacy => candidacy.electionId) } },
    select: { electionId: true },
  });
  const contested = new Set(stillStanding.map(candidate => candidate.electionId));

  const members = await tx.clubMembership.findMany({
    where: { clubId },
    select: { userId: true },
  });
  const stillMembers = new Set(members.map(member => member.userId));
  const notices = candidacies.flatMap(candidacy => {
    const payload = {
      clubId,
      clubName: candidacy.election.club.name,
      electionId: candidacy.electionId,
      candidateName: candidacy.user.username,
      ...(candidacy.election.runoffOfId !== null && !contested.has(candidacy.electionId)
        ? { nobodyLeft: true }
        : {}),
    };
    return candidacy.ballots
      .filter(ballot => stillMembers.has(ballot.voterId))
      .map(ballot => ({ userId: ballot.voterId, type: 'clubVoteReopened', payload }));
  });
  for (const { userId: voterId, type, payload } of notices) {
    await createNotificationTx(tx, voterId, type, payload);
  }
  return notices;
}
