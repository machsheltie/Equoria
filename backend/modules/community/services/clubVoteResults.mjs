/**
 * What a member reads about their club's President votes (Equoria-wy2jn). Reads only, no lock.
 *
 * A past vote is a monthly vote with its run-offs, told as one line: the month, the winner and the
 * winner's votes in the round that decided it. Nothing says how any member voted. Votes started by
 * hand, before votes were monthly, are not listed.
 */
import prisma from '../../../../packages/database/prismaClient.mjs';
import { findKeysetPage } from '../../../utils/paginationHelper.mjs';

const winnerSelect = {
  select: { user: { select: { username: true } }, _count: { select: { ballots: true } } },
};

/**
 * A monthly vote whose run-off is still running is not finished. Only one vote runs per club at a
 * time and no monthly vote opens while one does, so it can only be the newest. It is left out in
 * the list's own query: a count landing between two reads cannot show it as ended with no winner.
 */
async function finishedMonthlyVotes(clubId) {
  const where = { clubId, automaticMonth: { not: null }, status: 'closed' };
  const newest = await prisma.clubElection.findFirst({
    where: { clubId, automaticMonth: { not: null } },
    orderBy: { automaticMonth: 'desc' },
    select: { id: true },
  });
  if (!newest) {
    return where;
  }
  return {
    ...where,
    NOT: {
      id: newest.id,
      outcome: 'runoff',
      winnerCandidateId: null,
      club: { elections: { some: { runoffOfId: { not: null }, status: { not: 'closed' } } } },
    },
  };
}

/**
 * The won run-off rounds that decided the tied votes among `votes` (newest first). The first one
 * won after a tied monthly vote began is its decider, as no other vote can start in between.
 */
async function decidingRounds(clubId, votes) {
  const tied = votes.filter(v => v.outcome === 'runoff' && v.winnerCandidate);
  if (tied.length === 0) {
    return [];
  }
  return prisma.clubElection.findMany({
    where: {
      clubId,
      runoffOfId: { not: null },
      outcome: 'won',
      startsAt: { gt: tied.at(-1).startsAt },
    },
    select: { startsAt: true, winnerCandidate: winnerSelect },
    orderBy: { startsAt: 'asc' },
  });
}

/**
 * Whether a vote that elected nobody left a president in place. A club the Owner created has none
 * until its first vote is won (Equoria-nsgsk), so before that there was nobody to stay. A club that
 * has a president but never held a vote with a winner has had one since it was founded.
 */
async function presidentAtEachVote(clubId) {
  const [club, firstWon] = await Promise.all([
    prisma.club.findUnique({ where: { id: clubId }, select: { leaderId: true } }),
    prisma.clubElection.findFirst({
      where: { clubId, outcome: 'won' },
      orderBy: { startsAt: 'asc' },
      select: { startsAt: true },
    }),
  ]);
  return vote => (firstWon ? firstWon.startsAt < vote.startsAt : Boolean(club?.leaderId));
}

/**
 * One page of a club's finished monthly votes, newest first.
 *
 * @param {number} clubId
 * @param {{ limit: number, cursor?: string, skip?: number }} page
 * @returns {Promise<{ results: Array<{ electionId: number, month: string,
 *   winnerName: string | null, votes: number | null, runoff: boolean,
 *   presidentStayed: boolean }>, pageInfo: object }>}
 */
export async function listPresidentVoteResults(clubId, { limit, cursor, skip }) {
  const { items, pageInfo } = await findKeysetPage(args => prisma.clubElection.findMany(args), {
    where: await finishedMonthlyVotes(clubId),
    sort: [
      { key: 'startsAt', dir: 'desc', type: 'date' },
      { key: 'id', dir: 'desc', type: 'int' },
    ],
    limit,
    cursor,
    skip,
    extra: {
      select: {
        id: true,
        startsAt: true,
        automaticMonth: true,
        outcome: true,
        winnerCandidate: winnerSelect,
      },
    },
  });
  const rounds = await decidingRounds(clubId, items);
  const hadPresident = items.some(vote => !vote.winnerCandidate)
    ? await presidentAtEachVote(clubId)
    : () => false;
  const results = items.map(vote => {
    const runoff = vote.outcome === 'runoff';
    const decided = runoff
      ? rounds.find(round => round.startsAt > vote.startsAt)?.winnerCandidate
      : vote.winnerCandidate;
    const winner = vote.winnerCandidate;
    return {
      electionId: vote.id,
      month: vote.automaticMonth,
      winnerName: winner?.user.username ?? null,
      votes: winner ? (decided?._count.ballots ?? null) : null,
      runoff,
      presidentStayed: !winner && hadPresident(vote),
    };
  });
  return { results, pageInfo };
}

/**
 * The reader's own part in one vote: whom they voted for and whether they stand.
 *
 * @returns {Promise<{ votedCandidateId: number | null, standing: boolean }>}
 */
export async function viewerInVote(electionId, userId) {
  const [ballot, candidacy] = await Promise.all([
    prisma.clubBallot.findUnique({
      where: { electionIdVoterId: { electionId, voterId: userId } },
      select: { candidateId: true },
    }),
    prisma.clubCandidate.findUnique({
      where: { electionIdUserId: { electionId, userId } },
      select: { id: true },
    }),
  ]);
  return { votedCandidateId: ballot?.candidateId ?? null, standing: candidacy !== null };
}
