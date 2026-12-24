/**
 * Leaving a club while its President vote is running (Equoria-oxpp5).
 *
 * Owner rulings: Q-DESK-912 (a candidate who leaves is withdrawn, the votes cast for them do not
 * count and those voters may vote again), 1005 (a voter who leaves loses their vote), 1010 (those
 * voters are told).
 *
 * Real database, real controllers, no mocks. The race tests hold one real row lock, start the
 * callers one at a time (each seen queued through pg_blocking_pids, not a timer), then release.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { callController, clubVoteFixture } from '../../../__tests__/helpers/clubVoteFixture.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { subscribeUserEvents } from '../../../services/eventBus.mjs';
import { leaveClub, nominate, vote } from '../controllers/clubController.mjs';
import { decideClubElection } from '../services/clubElectionDecision.mjs';
import { leaveMembership } from '../services/clubLeadership.mjs';

const hour = 60 * 60 * 1000;
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
let f;

beforeAll(() => {
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  f = clubVoteFixture('oxpp5', cleanup);
});

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(() => cleanup.run(), 60000);

const as = (player, id, body) => ({ params: { id: String(id) }, body, user: { id: player.id } });
const leave = (club, player) => callController(leaveClub, as(player, club.id));
const cast = (election, voter, candidateId) => callController(vote, as(voter, election.id, { candidateId }));
const stand = (election, player) => callController(nominate, as(player, election.id, { statement: 'me' }));
const running = () => ({ endsAt: new Date(Date.now() + hour) });
const left = { status: 200, body: { success: true } };

const candidacyOf = (election, player) =>
  prisma.clubCandidate.findUnique({
    where: { electionIdUserId: { electionId: election.id, userId: player.id } },
  });

/** Who stands in a vote, and who voted for whom. */
async function stateOf(election) {
  const candidates = await prisma.clubCandidate.findMany({
    where: { electionId: election.id },
    orderBy: { id: 'asc' },
  });
  const ballots = await prisma.clubBallot.findMany({ where: { electionId: election.id } });
  const names = new Map(candidates.map(c => [c.id, c.userId]));
  return {
    standing: candidates.map(c => c.userId),
    ballots: ballots.map(b => `${b.voterId}>${names.get(b.candidateId)}`).sort(),
  };
}
const votesFor = (candidate, ...voters) => voters.map(voter => `${voter.id}>${candidate.id}`).sort();

const reopened = (club, election, candidate) => ({
  type: 'clubVoteReopened',
  payload: {
    clubId: club.id,
    clubName: club.name,
    electionId: election.id,
    candidateName: candidate.username,
  },
});

describe('a candidate who leaves while the vote is running', () => {
  it('is withdrawn, their votes are dropped, and those voters are told once and vote again', async () => {
    const { club, president, leaver, other, a, b, c, gone } = await f.makeClub(
      'leaver',
      'other',
      'a',
      'b',
      'c',
      'gone',
    );
    const election = await f.makeVote(
      club,
      [
        [leaver, [a, b, gone, leaver]],
        [other, [c]],
      ],
      running(),
    );
    // Out of the club already, so no longer a voter to tell.
    await f.leaveClubNow(club, gone);
    const heard = [];
    const stop = [leaver, a, b, c, gone].map(player =>
      subscribeUserEvents(player.id, event => heard.push(`${player.id}:${event.type}`)),
    );

    expect(await leave(club, leaver)).toEqual(left);
    stop.forEach(unsubscribe => unsubscribe());

    expect(await stateOf(election)).toEqual({ standing: [other.id], ballots: votesFor(other, c) });
    expect(await f.noticesOf(a)).toEqual([reopened(club, election, leaver)]);
    expect(await f.noticesOf(b)).toEqual([reopened(club, election, leaver)]);
    for (const player of [president, leaver, other, c, gone]) {
      expect(await f.noticesOf(player)).toEqual([]);
    }
    expect(heard.sort()).toEqual([`${a.id}:clubVoteReopened`, `${b.id}:clubVoteReopened`].sort());

    const { id: otherId } = await candidacyOf(election, other);
    expect((await cast(election, a, otherId)).status).toBe(201);
    expect((await cast(election, b, otherId)).status).toBe(201);
    expect((await cast(election, c, otherId)).status).toBe(409);

    // Back in the club they may stand afresh, with none of the old votes.
    expect((await leave(club, leaver)).status).toBe(404);
    await prisma.clubMembership.create({ data: { clubId: club.id, userId: leaver.id } });
    expect((await stand(election, leaver)).status).toBe(201);
    expect((await stateOf(election)).ballots).toEqual(votesFor(other, a, b, c));
    expect(await f.noticesOf(a)).toHaveLength(1);
  }, 60_000);

  it('takes their own vote with them, and the candidate they chose keeps the others', async () => {
    const { club, leaver, other, a } = await f.makeClub('leaver', 'other', 'a');
    const election = await f.makeVote(club, [[other, [leaver, a]]], running());

    expect(await leave(club, leaver)).toEqual(left);

    expect(await stateOf(election)).toEqual({ standing: [other.id], ballots: votesFor(other, a) });
    expect(await f.noticesOf(a)).toEqual([]);
    expect(await f.noticesOf(leaver)).toEqual([]);
  });

  it('does not touch a finished vote, one past its end, or a vote in another club', async () => {
    const { club, president, leaver, a } = await f.makeClub('leaver', 'a');
    const elsewhere = await f.makeClub('b');
    await prisma.clubMembership.create({ data: { clubId: elsewhere.club.id, userId: leaver.id } });
    const votes = [[leaver, [a, leaver]]];
    const counted = await f.makeVote(club, votes, { status: 'closed' });
    const ended = await f.makeVote(club, votes);
    const other = await f.makeVote(elsewhere.club, [[leaver, [elsewhere.b, leaver]]], running());
    const before = await Promise.all([counted, ended, other].map(stateOf));

    expect(await leave(club, leaver)).toEqual(left);

    expect(await Promise.all([counted, ended, other].map(stateOf))).toEqual(before);
    expect(await f.noticesOf(a)).toEqual([]);
    expect(await f.noticesOf(elsewhere.b)).toEqual([]);
    // Ended but not yet counted: they are no longer a member, so they cannot be installed.
    expect(await decideClubElection(ended.id, new Date())).toBe('none');
    expect((await f.leadershipOf(club)).leaderId).toBe(president.id);
  });

  it('is withdrawn from a run-off too, and the other candidate wins with one vote', async () => {
    const { club, leaver, other, a, b } = await f.makeClub('leaver', 'other', 'a', 'b');
    const tied = [
      [leaver, [a]],
      [other, [b]],
    ];
    const first = await f.makeVote(club, tied, { status: 'closed', outcome: 'runoff' });
    const round = await f.makeVote(
      club,
      [
        [leaver, [a]],
        [other, []],
      ],
      {
        runoffOfId: first.id,
        ...running(),
      },
    );
    const firstBefore = await stateOf(first);

    expect(await leave(club, leaver)).toEqual(left);

    expect(await stateOf(first)).toEqual(firstBefore);
    expect(await f.noticesOf(a)).toEqual([reopened(club, round, leaver)]);
    const { id: otherId } = await candidacyOf(round, other);
    expect((await cast(round, a, otherId)).status).toBe(201);
    const { endsAt } = await f.voteOf(round);
    expect(await decideClubElection(round.id, endsAt)).toBe('won');
    expect((await f.leadershipOf(club)).presidents).toEqual([other.id]);
  });

  it('a president, refused the leave, keeps the candidacy and its votes', async () => {
    const { club, president, a } = await f.makeClub('a');
    const election = await f.makeVote(club, [[president, [a, president]]], running());
    const before = await stateOf(election);

    expect((await leave(club, president)).status).toBe(400);
    // The same refusal behind the lock, for a player made president a moment ago.
    expect(await leaveMembership({ clubId: club.id, userId: president.id })).toBe('isPresident');

    expect(await stateOf(election)).toEqual(before);
    expect(await f.noticesOf(a)).toEqual([]);
  });

  it('a leave that cannot tell the voters changes nothing', async () => {
    const { club, leaver, a } = await f.makeClub('leaver', 'a');
    const election = await f.makeVote(club, [[leaver, [a, leaver]]], running());
    const before = await stateOf(election);
    // Writing a's notice needs a's row, so the leave waits there and is cancelled.
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${a.id} FOR UPDATE`,
    );
    let failed;
    try {
      const leaving = leave(club, leaver);
      await barrier.waitForQueued(1);
      const [pid] = await blockedSessionPids(barrierClient, barrier.pid);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
      failed = await leaving;
    } finally {
      await barrier.release();
    }

    expect(failed.status).toBe(500);
    expect((await f.leadershipOf(club)).roles[leaver.id]).toBe('member');
    expect(await stateOf(election)).toEqual(before);
    expect(await f.noticesOf(a)).toEqual([]);

    expect(await leave(club, leaver)).toEqual(left);
    expect(await f.noticesOf(a)).toHaveLength(1);
  }, 60_000);
});

describe('a leave against another write on the same club', () => {
  const clubRow = club => tx => tx.$queryRaw`SELECT "id" FROM "Club" WHERE "id" = ${club.id} FOR NO KEY UPDATE`;

  /** Queue `first`, then `second`, behind the Club row; release; return what each answered. */
  async function inOrder(club, first, second) {
    const barrier = await holdLock(barrierClient, clubRow(club));
    const inFlight = [];
    try {
      inFlight.push(Promise.allSettled([first()]));
      await barrier.waitForQueued(1);
      inFlight.push(Promise.allSettled([second()]));
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
      await Promise.all(inFlight);
    }
    return (await Promise.all(inFlight)).map(([settled]) => {
      if (settled.status === 'rejected') {
        throw settled.reason;
      }
      return settled.value;
    });
  }

  const setup = async () => {
    const made = await f.makeClub('leaver', 'other', 'voter');
    const { club, leaver, other } = made;
    const election = await f.makeVote(
      club,
      [
        [leaver, []],
        [other, []],
      ],
      running(),
    );
    const [{ id: leaverId }, { id: otherId }] = await Promise.all(
      [leaver, other].map(player => candidacyOf(election, player)),
    );
    return { ...made, election, leaverId, otherId };
  };

  it('a vote for the leaver, in first: it is removed and the voter told', async () => {
    const { club, leaver, other, voter, election, leaverId } = await setup();

    const [voted, gone] = await inOrder(
      club,
      () => cast(election, voter, leaverId),
      () => leave(club, leaver),
    );

    expect([voted.status, gone]).toEqual([201, left]);
    expect(await stateOf(election)).toEqual({ standing: [other.id], ballots: [] });
    expect(await f.noticesOf(voter)).toEqual([reopened(club, election, leaver)]);
  }, 60_000);

  it('a vote for the leaver, after them: refused, and no vote is left behind', async () => {
    const { club, leaver, other, voter, election, leaverId } = await setup();

    const [gone, refused] = await inOrder(
      club,
      () => leave(club, leaver),
      () => cast(election, voter, leaverId),
    );

    expect(gone).toEqual(left);
    expect(refused).toEqual({
      status: 400,
      body: { success: false, message: 'Invalid candidate for this election' },
    });
    expect(await stateOf(election)).toEqual({ standing: [other.id], ballots: [] });
    expect(await f.noticesOf(voter)).toEqual([]);
  }, 60_000);

  it("the leaver's own vote, in first, leaves with them", async () => {
    const s = await setup();

    const [voted, gone] = await inOrder(
      s.club,
      () => cast(s.election, s.leaver, s.otherId),
      () => leave(s.club, s.leaver),
    );

    expect([voted.status, gone]).toEqual([201, left]);
    expect(await stateOf(s.election)).toEqual({ standing: [s.other.id], ballots: [] });
  }, 60_000);

  it("the leaver's own vote, after they left, is refused", async () => {
    const s = await setup();

    const [gone, refused] = await inOrder(
      s.club,
      () => leave(s.club, s.leaver),
      () => cast(s.election, s.leaver, s.otherId),
    );

    expect([gone, refused.status]).toEqual([left, 404]);
    expect(await stateOf(s.election)).toEqual({ standing: [s.other.id], ballots: [] });
  }, 60_000);

  it("the leaver's candidacy, sent with the leave, is never left standing", async () => {
    for (const standFirst of [true, false]) {
      const { club, leaver, voter } = await f.makeClub('leaver', 'voter');
      const election = await f.makeVote(club, [], running());
      const standing = () => stand(election, leaver);
      const leaving = () => leave(club, leaver);

      const answers = await inOrder(club, standFirst ? standing : leaving, standFirst ? leaving : standing);

      expect(answers.map(answer => answer.status)).toEqual(standFirst ? [201, 200] : [200, 404]);
      expect(await stateOf(election)).toEqual({ standing: [], ballots: [] });
      expect(await f.noticesOf(voter)).toEqual([]);
    }
  }, 60_000);

  it('the same leave sent twice tells each voter once', async () => {
    const { club, leaver, voter, election, leaverId } = await setup();
    expect((await cast(election, voter, leaverId)).status).toBe(201);

    const answers = await inOrder(
      club,
      () => leave(club, leaver),
      () => leave(club, leaver),
    );

    expect(answers.map(answer => answer.status)).toEqual([200, 404]);
    expect(await f.noticesOf(voter)).toHaveLength(1);
  }, 60_000);

  it('a count begun first closes the vote, and the leave then changes none of it', async () => {
    const { club, leaver, other, voter, election } = await setup();
    await f.addVotes(election, leaver, [leaver]);
    await f.addVotes(election, other, [other, voter]);
    const before = await stateOf(election);
    const { endsAt } = await f.voteOf(election);

    const [outcome, gone] = await inOrder(
      club,
      () => decideClubElection(election.id, endsAt),
      () => leave(club, leaver),
    );

    expect([outcome, gone]).toEqual(['won', left]);
    expect(await stateOf(election)).toEqual(before);
  }, 60_000);
});
