/**
 * The winner of a club's President vote becomes president (Equoria-eg6wa.1).
 *
 * Owner rulings: Q-DESK-911 (the winner is president, the old president a member), 913 and 1004
 * (any current member may stand and vote, the president may stand again), 1005 (a voter who left
 * or is banned loses the vote), 1006 (if the winner is gone the next most votes wins), 1007
 * (nobody voted: nothing changes), 1068 (a run-off nobody votes in opens another), 1069 (a banned
 * president stays until a vote is won by someone else).
 *
 * Real database, real routes, no mocks. Each vote is decided by its id, so no other club's vote
 * is touched.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { callController, clubVoteFixture } from '../../../__tests__/helpers/clubVoteFixture.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';
import { subscribeUserEvents } from '../../../services/eventBus.mjs';
import { sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { nominate, vote } from '../controllers/clubController.mjs';
import { decideClubElection } from '../services/clubElectionDecision.mjs';
import { setClubPresidentTx } from '../services/clubLeadership.mjs';
import { lockClubRowTx } from '../services/clubLock.mjs';

const origin = 'http://localhost:3000';
const prefix = 'eg6wares';
const hour = 60 * 60 * 1000;
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const showIds = [];
let f;

beforeAll(() => {
  cleanup.add(() => releaseShowEscrow(showIds), 'releaseShowEscrow');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'show');
  f = clubVoteFixture(prefix, cleanup);
});

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(() => cleanup.run(), 60000);

const decide = (election, now = new Date()) => decideClubElection(election.id, now);

const conduct = (player, ...kinds) =>
  prisma.$transaction(
    kinds.map(kind =>
      prisma.conductRecord.create({
        data: {
          userId: player.id,
          kind,
          reason: 'club vote test',
          issuedById: player.id,
          issuedByRole: 'admin',
          ...(kind === 'freeze' && { freezeDays: 7, endsAt: new Date(Date.now() + 24 * hour) }),
        },
      }),
    ),
  );

async function send(method, path, player, body) {
  const token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  const agent = request(app);
  return agent[method](path)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const ledBy = player => ({ presidents: [player.id], leaderId: player.id });
const treasuryOf = async club => (await prisma.club.findUnique({ where: { id: club.id } })).treasuryBalance;

describe('a won vote', () => {
  it('makes the winner the one president, the old president a member, and tells both once', async () => {
    const { club, president, winner, voter } = await f.makeClub('winner', 'voter');
    const election = await f.makeVote(club, [
      [president, [president]],
      [winner, [winner, voter]],
    ]);
    const heard = [];
    const stop = [president, winner].map(player =>
      subscribeUserEvents(player.id, event => heard.push([player.id, event.type])),
    );

    expect(await decide(election)).toBe('won');
    stop.forEach(unsubscribe => unsubscribe());

    const after = await f.leadershipOf(club);
    expect(after).toMatchObject(ledBy(winner));
    expect(after.roles).toEqual({
      [president.id]: 'member',
      [winner.id]: 'president',
      [voter.id]: 'member',
    });
    const payload = { clubId: club.id, clubName: club.name, electionId: election.id };
    expect(await f.noticesOf(winner)).toEqual([{ type: 'clubVoteWon', payload }]);
    expect(await f.noticesOf(president)).toEqual([
      { type: 'clubPresidencyEnded', payload: { ...payload, newPresidentName: winner.username } },
    ]);
    expect(await f.noticesOf(voter)).toEqual([]);
    expect(heard).toEqual([
      [winner.id, 'clubVoteWon'],
      [president.id, 'clubPresidencyEnded'],
    ]);
  });

  it('moves every power of the president at once, and leaves the treasury as it was', async () => {
    const { club, president, winner } = await f.makeClub('winner');
    await prisma.club.update({ where: { id: club.id }, data: { treasuryBalance: 43_210 } });
    const election = await f.makeVote(club, [[winner, [winner]]]);
    const parade = player =>
      send('post', '/api/v1/shows/club', player, {
        clubId: club.id,
        name: `${prefix}-${club.id}-${player.username}`,
        discipline: 'Dressage',
        entryFee: 0,
        showType: 'parade',
      });

    expect(await decide(election)).toBe('won');
    expect(await treasuryOf(club)).toBe(43_210);

    // Spending the treasury.
    const refused = await parade(president);
    expect([refused.status, refused.body.code]).toEqual([403, 'notClubPresident']);
    expect(await treasuryOf(club)).toBe(43_210);
    const created = await parade(winner);
    showIds.push(...(created.body?.data?.show ? [created.body.data.show.id] : []));
    expect(created.status).toBe(201);
    expect(await treasuryOf(club)).toBeLessThan(43_210);

    // Handing the club over, and not being able to leave it.
    const handOver = (from, to) =>
      send('patch', `/api/v1/clubs/${club.id}/transfer-leadership`, from, {
        newPresidentId: to.id,
      });
    expect((await handOver(president, winner)).status).toBe(403);
    expect((await send('delete', `/api/v1/clubs/${club.id}/leave`, winner)).status).toBe(400);
    expect((await handOver(winner, president)).status).toBe(200);
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(president));
    expect((await send('delete', `/api/v1/clubs/${club.id}/leave`, winner)).status).toBe(200);
  });

  it('a president who wins again stays, and nobody is told', async () => {
    const { club, president, other } = await f.makeClub('other');
    const election = await f.makeVote(club, [
      [president, [president, other]],
      [other, []],
    ]);

    expect(await decide(election)).toBe('won');

    expect(await f.leadershipOf(club)).toMatchObject(ledBy(president));
    expect(await f.noticesOf(president)).toEqual([]);
    expect(await f.noticesOf(other)).toEqual([]);
  });
});

describe('the change of president itself', () => {
  it('is undone whole when the new president is not in the club', async () => {
    const { club, president } = await f.makeClub();
    const outsider = await f.makePlayer('outsider');

    await expect(
      prisma.$transaction(async tx => {
        await lockClubRowTx(tx, club.id);
        await setClubPresidentTx(tx, club.id, outsider.id);
      }),
    ).rejects.toThrow('is not a member');
    expect(await f.leadershipOf(club)).toEqual({
      ...ledBy(president),
      roles: { [president.id]: 'president' },
    });
  });
});

describe('who counts', () => {
  it.each([
    ['left the club', (club, player) => f.leaveClubNow(club, player)],
    ['is banned', (_club, player) => conduct(player, 'ban')],
    ['was banned, let back and banned again', (_c, p) => conduct(p, 'ban', 'lift', 'ban')],
  ])('the winner %s: the next most votes wins', async (_what, happen) => {
    const { club, president, first, second, a, b } = await f.makeClub('first', 'second', 'a', 'b');
    const election = await f.makeVote(club, [
      [president, []],
      [first, [president, a, b]],
      [second, [second]],
    ]);
    await happen(club, first);

    expect(await decide(election)).toBe('won');

    expect(await f.leadershipOf(club)).toMatchObject(ledBy(second));
    expect(await f.noticesOf(first)).toEqual([]);
  });

  it.each([
    ['is frozen', ['freeze']],
    ['was banned and let back', ['ban', 'lift']],
  ])('a winner who %s still wins', async (_what, kinds) => {
    const { club, president, first } = await f.makeClub('first');
    const election = await f.makeVote(club, [
      [president, []],
      [first, [first]],
    ]);
    await conduct(first, ...kinds);

    expect(await decide(election)).toBe('won');
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(first));
  });

  it('removes the votes of a voter who left and of one who is banned, which changes the winner', async () => {
    const { club, first, second, gone, banned, ...rest } = await f.makeClub(
      'first',
      'second',
      'gone',
      'banned',
      'voter',
    );
    const election = await f.makeVote(club, [
      [first, [gone, banned]],
      [second, [rest.voter]],
    ]);
    await f.leaveClubNow(club, gone);
    await conduct(banned, 'ban');

    expect(await decide(election)).toBe('won');

    expect(await f.leadershipOf(club)).toMatchObject(ledBy(second));
    const left = await prisma.clubBallot.findMany({ where: { electionId: election.id } });
    expect(left.map(ballot => ballot.voterId)).toEqual([rest.voter.id]);
  });

  it('a member who joined after the vote opened may stand and vote, and so may the president', async () => {
    const { club, president } = await f.makeClub();
    const endsAt = new Date(Date.now() + hour);
    const election = await f.makeVote(club, [], { endsAt });
    const late = await f.makePlayer('late');
    await prisma.clubMembership.create({ data: { clubId: club.id, userId: late.id } });
    const params = { id: String(election.id) };
    const stand = player => callController(nominate, { params, body: { statement: 'me' }, user: { id: player.id } });

    expect((await stand(president)).status).toBe(201);
    const standing = await stand(late);
    expect(standing.status).toBe(201);
    expect((await stand(late)).status).toBe(409);
    const candidateId = standing.body.data.candidate.id;
    const cast = () => callController(vote, { params, body: { candidateId }, user: { id: late.id } });
    expect((await cast()).status).toBe(201);
    expect(await cast()).toEqual({
      status: 409,
      body: { success: false, message: 'Already voted in this election' },
    });

    expect(await decide(election, endsAt)).toBe('won');
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(late));
  });
});

describe('nobody voted in a monthly vote', () => {
  it.each([0, 1, 2])('with %i candidates: the president stays and no run-off opens', async n => {
    const { club, president, a, b } = await f.makeClub('a', 'b');
    const election = await f.makeVote(
      club,
      [a, b].slice(0, n).map(player => [player, []]),
    );

    expect(await decide(election)).toBe('none');

    expect(await f.leadershipOf(club)).toMatchObject(ledBy(president));
    expect(await f.voteOf(election)).toMatchObject({
      status: 'closed',
      outcome: null,
      winnerCandidateId: null,
    });
    expect(await f.runoffsOf(election)).toEqual([]);
    expect(await f.noticesOf(a)).toEqual([]);
  });

  it('only the candidate who left had votes: the president stays', async () => {
    const { club, president, gone, other } = await f.makeClub('gone', 'other');
    const election = await f.makeVote(club, [
      [gone, [president, gone]],
      [other, []],
    ]);
    await f.leaveClubNow(club, gone);

    expect(await decide(election)).toBe('none');
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(president));
    expect(await f.runoffsOf(election)).toEqual([]);
  });
});

describe('a banned president', () => {
  it('with the most votes loses to the next', async () => {
    const { club, president, next, a, b } = await f.makeClub('next', 'a', 'b');
    const election = await f.makeVote(club, [
      [president, [a, b]],
      [next, [next]],
    ]);
    await conduct(president, 'ban');

    expect(await decide(election)).toBe('won');
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(next));
  });

  it('is still president when nobody else won', async () => {
    const { club, president } = await f.makeClub('other');
    const election = await f.makeVote(club, [[president, [president]]]);
    await conduct(president, 'ban');

    expect(await decide(election)).toBe('none');
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(president));
  });
});

describe('a run-off', () => {
  it('changes no role at the tie, and installs its winner once', async () => {
    const { club, president, a, b, c } = await f.makeClub('a', 'b', 'c');
    const election = await f.makeVote(club, [
      [a, [a]],
      [b, [b]],
      [c, []],
    ]);
    const now = new Date();

    expect(await decide(election, now)).toBe('runoff');

    expect(await f.leadershipOf(club)).toMatchObject(ledBy(president));
    expect(await f.noticesOf(president)).toEqual([]);
    const [round, ...more] = await f.runoffsOf(election);
    expect(more).toEqual([]);
    expect(round.candidates.map(x => [x.userId, x.statement])).toEqual([
      [a.id, `I am ${a.username}`],
      [b.id, `I am ${b.username}`],
    ]);
    const endsAt = sameGameClockDaysLater(now, 1);
    expect(round).toMatchObject({ clubId: club.id, status: 'open', startsAt: now, endsAt });

    await f.addVotes(round, b, [president, c]);
    expect(await decide(round, endsAt)).toBe('won');
    expect(await decide(round, endsAt)).toBeNull();

    expect(await f.leadershipOf(club)).toMatchObject(ledBy(b));
    expect((await f.noticesOf(b)).map(n => n.type)).toEqual(['clubVoteWon']);
    expect((await f.noticesOf(president)).map(n => n.type)).toEqual(['clubPresidencyEnded']);
  });

  it('nobody voted: another round, also with one candidate left; one vote then wins', async () => {
    const { club, president, a, b } = await f.makeClub('a', 'b');
    const first = await f.makeVote(club, [
      [a, [a]],
      [b, [b]],
    ]);
    const days = n => sameGameClockDaysLater(new Date(), n);
    expect(await decide(first)).toBe('runoff');
    const [second] = await f.runoffsOf(first);

    expect(await decide(second, days(1))).toBe('runoff');
    const [third] = await f.runoffsOf(second);
    expect(third.candidates.map(x => x.userId)).toEqual([a.id, b.id]);

    await f.leaveClubNow(club, a);
    expect(await decide(third, days(3))).toBe('runoff');
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(president));
    const [fourth] = await f.runoffsOf(third);
    expect(fourth.candidates.map(x => x.userId)).toEqual([b.id]);

    await f.addVotes(fourth, b, [b]);
    expect(await decide(fourth, days(5))).toBe('won');
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(b));
    // The winner is recorded on every round, back to the first vote.
    for (const round of [first, second, third, fourth]) {
      const { winnerCandidateId } = await f.voteOf(round);
      const seat = await prisma.clubCandidate.findUnique({
        where: { electionIdUserId: { electionId: round.id, userId: b.id } },
      });
      expect(winnerCandidateId).toBe(seat.id);
    }
  });

  it('with nobody left to elect closes, and the president stays', async () => {
    const { club, president, a, b } = await f.makeClub('a', 'b');
    const first = await f.makeVote(club, [
      [a, [a]],
      [b, [b]],
    ]);
    expect(await decide(first)).toBe('runoff');
    const [round] = await f.runoffsOf(first);
    await f.leaveClubNow(club, a);
    await conduct(b, 'ban');

    expect(await decide(round, sameGameClockDaysLater(new Date(), 1))).toBe('none');
    expect(await f.runoffsOf(round)).toEqual([]);
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(president));
  });
});

describe('when it is decided', () => {
  it('not before it ends, and once only', async () => {
    const { club, president, winner } = await f.makeClub('winner');
    const endsAt = new Date(Date.now() + hour);
    const election = await f.makeVote(club, [[winner, [winner]]], { endsAt });

    expect(await decide(election)).toBeNull();
    expect((await f.voteOf(election)).status).toBe('open');
    expect(await f.leadershipOf(club)).toMatchObject(ledBy(president));

    expect(await decide(election, endsAt)).toBe('won');
    expect(await decide(election, endsAt)).toBeNull();
    expect(await f.noticesOf(winner)).toHaveLength(1);
    expect(await f.noticesOf(president)).toHaveLength(1);
  });
});
