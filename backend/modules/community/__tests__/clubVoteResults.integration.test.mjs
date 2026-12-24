/**
 * What a member reads about their club's President votes (Equoria-wy2jn), on the real database:
 * the finished monthly votes, their own part in the running one, and what voters are told when
 * nobody is left in a run-off.
 *
 * Past votes name the winner and the winner's votes only, never who voted for whom.
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { callController, clubVoteFixture } from '../../../__tests__/helpers/clubVoteFixture.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { getElectionResults, leaveClub, vote } from '../controllers/clubController.mjs';
import clubRoutes from '../routes/clubRoutes.mjs';
import { decideClubElection } from '../services/clubElectionDecision.mjs';

const hour = 60 * 60 * 1000;
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const f = clubVoteFixture('clubresults', cleanup);

const app = express();
app.use('/api/v1/clubs', clubRoutes);

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});
afterAll(async () => {
  await cleanup.run();
  await prisma.$disconnect();
});

const as = (player, id, body) => ({ params: { id: String(id) }, body, query: {}, user: { id: player.id } });
const running = () => ({ endsAt: new Date(Date.now() + hour) });

/** The past votes of a club as `player` reads them, through the real router and sign-in check. */
async function pastVotes(player, club, query = '') {
  const token = jwt.sign({ id: player.id, username: player.username }, process.env.JWT_SECRET, {
    expiresIn: '5m',
  });
  const res = await request(app)
    .get(`/api/v1/clubs/${club.id}/vote-results${query}`)
    .set('Authorization', `Bearer ${token}`);
  return { status: res.status, body: res.body };
}

const linesOf = body =>
  body.data.results.map(({ month, winnerName, votes, runoff }) => ({
    month,
    winnerName,
    votes,
    runoff,
  }));

/** A monthly vote that has ended and waits for its count; `month` orders it by its start. */
const monthly = (club, month, votes, extra = {}) =>
  f.makeVote(club, votes, {
    automaticMonth: month,
    startsAt: new Date(`${month}-01T05:09:00.000Z`),
    ...extra,
  });

const onlyRunoffOf = async election => {
  const [round] = await f.runoffsOf(election);
  return round;
};

describe('the finished President votes of a club', () => {
  it('lists one line per monthly vote, newest first, with the winner and their votes', async () => {
    const { club, president, a, b, c } = await f.makeClub('a', 'b', 'c');

    // October: won outright.
    const october = await monthly(club, '2026-10', [
      [a, [a, b, c]],
      [b, [president]],
    ]);
    expect(await decideClubElection(october.id, new Date())).toBe('won');

    // November: tied, then won in the run-off with one vote to none.
    const november = await monthly(club, '2026-11', [
      [b, [b, c]],
      [c, [a, president]],
    ]);
    expect(await decideClubElection(november.id, new Date())).toBe('runoff');
    const round = await onlyRunoffOf(november);
    await f.addVotes(round, c, [a]);
    expect(await decideClubElection(round.id, round.endsAt)).toBe('won');

    // December: nobody voted.
    const december = await monthly(club, '2026-12', [[a, []]]);
    expect(await decideClubElection(december.id, new Date())).toBe('none');

    // A vote somebody started by hand, before votes were monthly, is not listed.
    await f.makeVote(club, [[a, [a]]], { status: 'closed', outcome: 'won' });

    const { status, body } = await pastVotes(a, club);

    expect(status).toBe(200);
    expect(linesOf(body)).toEqual([
      { month: '2026-12', winnerName: null, votes: null, runoff: false },
      { month: '2026-11', winnerName: c.username, votes: 1, runoff: true },
      { month: '2026-10', winnerName: a.username, votes: 3, runoff: false },
    ]);
    expect(body.data.pageInfo).toEqual({ nextCursor: null, hasMore: false });
    // Winners and tallies only: no voter and no player id is sent.
    for (const player of [president, a, b, c]) {
      expect(JSON.stringify(body)).not.toContain(player.id);
    }

    const first = await pastVotes(a, club, '?limit=2');
    expect(linesOf(first.body).map(line => line.month)).toEqual(['2026-12', '2026-11']);
    expect(first.body.data.pageInfo.hasMore).toBe(true);
    const second = await pastVotes(
      a,
      club,
      `?limit=2&cursor=${encodeURIComponent(first.body.data.pageInfo.nextCursor)}`,
    );
    expect(linesOf(second.body).map(line => line.month)).toEqual(['2026-10']);
    expect(second.body.data.pageInfo).toEqual({ nextCursor: null, hasMore: false });

    const outsider = await f.makePlayer('outsider');
    expect((await pastVotes(outsider, club)).status).toBe(403);
  }, 60_000);

  it('leaves out a vote that is still running, or whose run-off is', async () => {
    const { club, a, b } = await f.makeClub('a', 'b');
    const october = await monthly(club, '2026-10', [[a, [a]]]);
    expect(await decideClubElection(october.id, new Date())).toBe('won');
    const november = await monthly(club, '2026-11', [
      [a, [a]],
      [b, [b]],
    ]);
    expect(await decideClubElection(november.id, new Date())).toBe('runoff');

    expect(linesOf((await pastVotes(a, club)).body).map(line => line.month)).toEqual(['2026-10']);

    const other = await f.makeClub('c');
    await monthly(other.club, '2026-11', [[other.c, [other.c]]], running());
    expect((await pastVotes(other.c, other.club)).body.data.results).toEqual([]);
  }, 60_000);
});

describe("a member's own part in the running vote", () => {
  const read = async (player, election) =>
    (await callController(getElectionResults, as(player, election.id))).body.data.viewer;

  it('says whom they voted for and whether they stand, and nothing about anyone else', async () => {
    const { club, a, b, c } = await f.makeClub('a', 'b', 'c');
    const election = await f.makeVote(club, [[a, [b]]], running());
    const candidacy = await prisma.clubCandidate.findUnique({
      where: { electionIdUserId: { electionId: election.id, userId: a.id } },
    });

    expect(await read(a, election)).toEqual({ votedCandidateId: null, standing: true });
    expect(await read(b, election)).toEqual({ votedCandidateId: candidacy.id, standing: false });
    expect(await read(c, election)).toEqual({ votedCandidateId: null, standing: false });
  });

  it('forgets their vote when their candidate leaves, so they can vote again', async () => {
    const { club, a, b, c } = await f.makeClub('a', 'b', 'c');
    const election = await f.makeVote(
      club,
      [
        [a, [c]],
        [b, []],
      ],
      running(),
    );

    expect((await callController(leaveClub, as(a, club.id))).status).toBe(200);

    expect(await read(c, election)).toEqual({ votedCandidateId: null, standing: false });
  });
});

describe('the last candidates leaving a run-off', () => {
  it('tells their voters nobody is left, and the count leaves the president in place', async () => {
    const { club, president, a, b, x, y } = await f.makeClub('a', 'b', 'x', 'y');
    const first = await monthly(club, '2026-11', [
      [a, [x]],
      [b, [y]],
    ]);
    expect(await decideClubElection(first.id, new Date())).toBe('runoff');
    const round = await onlyRunoffOf(first);
    await f.addVotes(round, a, [x]);
    await f.addVotes(round, b, [y]);
    const told = async player => (await f.noticesOf(player)).map(n => n.payload);
    const [standingA, standingB] = round.candidates;

    // One still stands: x may vote again.
    expect((await callController(leaveClub, as(a, club.id))).status).toBe(200);
    expect(await told(x)).toEqual([
      { clubId: club.id, clubName: club.name, electionId: round.id, candidateName: a.username },
    ]);
    expect([standingA.userId, standingB.userId]).toEqual([a.id, b.id]);
    expect((await callController(vote, as(x, round.id, { candidateId: standingB.id }))).status).toBe(201);

    // The last one leaves: there is nobody to vote for, and the notice says so.
    expect((await callController(leaveClub, as(b, club.id))).status).toBe(200);
    const nobody = {
      clubId: club.id,
      clubName: club.name,
      electionId: round.id,
      candidateName: b.username,
      nobodyLeft: true,
    };
    expect((await told(x)).at(-1)).toEqual(nobody);
    expect(await told(y)).toEqual([nobody]);

    expect(await decideClubElection(round.id, round.endsAt)).toBe('none');
    expect((await f.leadershipOf(club)).presidents).toEqual([president.id]);
    expect(linesOf((await pastVotes(president, club)).body)).toEqual([
      { month: '2026-11', winnerName: null, votes: null, runoff: true },
    ]);
  }, 60_000);

  it('still says "vote again" in a monthly vote, where anyone can yet stand', async () => {
    const { club, a, x } = await f.makeClub('a', 'x');
    const election = await monthly(club, '2026-11', [[a, [x]]], running());

    expect((await callController(leaveClub, as(a, club.id))).status).toBe(200);

    expect((await f.noticesOf(x)).map(n => n.payload)).toEqual([
      { clubId: club.id, clubName: club.name, electionId: election.id, candidateName: a.username },
    ]);
  });
});
