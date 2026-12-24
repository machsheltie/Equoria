/**
 * A club with no president (Equoria-nsgsk, owner ruling chat-1224-club-founding, 2026-12-24). The
 * Owner creates every new club; it has no members and no president until its first monthly vote is
 * won. Everything a player can do with a club still works, except what only a president may do.
 *
 * Real HTTP and database, no mocks. Every row is this file's own.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { clubVoteFixture } from '../../../__tests__/helpers/clubVoteFixture.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import request from 'supertest';
import app from '../../../app.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { decideClubElection, openMonthlyPresidentVotes, payClubTreasuryWeeks } from '../index.mjs';

const ORIGIN = 'http://localhost:3000';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
let f;

// 00:09 Eastern on the 1st, the monthly vote job's own minute. Eastern is UTC-5 in winter.
const januaryFirst = new Date('2027-01-01T05:09:00.000Z');
const februaryFirst = new Date('2027-02-01T05:09:00.000Z');

beforeAll(() => {
  f = clubVoteFixture('nsgsknopres', cleanup);
});
afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});
afterAll(() => cleanup.run(), 60_000);

const tokenOf = player => generateTestToken({ id: player.id, email: player.email, role: 'user' });

const get = (path, player) =>
  request(app)
    .get(path)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${tokenOf(player)}`);

async function send(method, path, player, body = {}) {
  const token = tokenOf(player);
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  const call = request(app)[method](path);
  return call
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

/** Created on 24 December 2026, so its first vote is January's. */
async function christmasClub(...labels) {
  const made = await f.makeClubWithoutPresident(...labels);
  await prisma.club.update({
    where: { id: made.club.id },
    data: { createdAt: new Date('2026-12-24T17:00:00.000Z') },
  });
  return made;
}

const openVotes = (club, now) => openMonthlyPresidentVotes({ now, clubIds: [club.id] });
const newestVote = club =>
  prisma.clubElection.findFirst({
    where: { clubId: club.id },
    orderBy: { id: 'desc' },
    select: { id: true, position: true, status: true, endsAt: true, automaticMonth: true },
  });
const nobodyLeads = { presidents: [], leaderId: null };

describe('reading and joining a club with no president', () => {
  it('is in the club list, on its own page and in My Club, with no leader', async () => {
    const { club, member } = await f.makeClubWithoutPresident('member');

    const list = await get('/api/v1/clubs?limit=100', member);
    expect(list.status).toBe(200);
    const listed = list.body.data.clubs.find(c => c.id === club.id);
    expect(listed).toMatchObject({ name: club.name, leaderId: null, leader: null, memberCount: 1 });

    const page = await get(`/api/v1/clubs/${club.id}`, member);
    expect(page.status).toBe(200);
    expect(page.body.data.club).toMatchObject({ leaderId: null, leader: null });
    expect(page.body.data.club.members).toHaveLength(1);

    const mine = await get('/api/v1/clubs/mine', member);
    expect(mine.status).toBe(200);
    expect(mine.body.data.memberships).toHaveLength(1);
    expect(mine.body.data.memberships[0]).toMatchObject({ role: 'member', club: { id: club.id, leader: null } });

    const elections = await get(`/api/v1/clubs/${club.id}/elections`, member);
    expect(elections.status).toBe(200);
    expect(elections.body.data.elections).toEqual([]);
  });

  it('is joined by its first player as a plain member, who may leave again', async () => {
    const { club } = await f.makeClubWithoutPresident();
    const player = await f.makePlayer('first');

    const joined = await send('post', `/api/v1/clubs/${club.id}/join`, player);
    expect(joined.status).toBe(201);
    expect(joined.body.data.membership.role).toBe('member');
    expect(await f.leadershipOf(club)).toMatchObject(nobodyLeads);

    expect((await send('delete', `/api/v1/clubs/${club.id}/leave`, player)).status).toBe(200);
    expect(await prisma.club.count({ where: { id: club.id } })).toBe(1);
  });

  it('lets no member hold a show or hand the club over', async () => {
    const { club, a, b } = await f.makeClubWithoutPresident('a', 'b');

    const show = await send('post', '/api/v1/shows/club', a, {
      clubId: club.id,
      name: 'Nobody may hold this',
      discipline: 'Dressage',
      entryFee: 0,
      showType: 'parade',
    });
    expect(show.status).toBe(403);
    expect(show.body.code).toBe('notClubPresident');
    expect(await prisma.show.count({ where: { createdByClubId: club.id } })).toBe(0);

    const handover = await send('patch', `/api/v1/clubs/${club.id}/transfer-leadership`, a, {
      newPresidentId: b.id,
    });
    expect(handover.status).toBe(403);
    expect(await f.leadershipOf(club)).toMatchObject(nobodyLeads);
    const { treasuryBalance } = await prisma.club.findUnique({ where: { id: club.id } });
    expect(treasuryBalance).toBe(100_000);
  });

  it('is paid its weekly coins like any other club', async () => {
    const { club } = await christmasClub();
    const paid = await payClubTreasuryWeeks({ now: new Date('2026-12-28T06:00:00.000Z'), clubIds: [club.id] });
    expect(paid).toMatchObject({ clubsPaid: 1, coinsPaid: 10_000 });
  });
});

describe('the first President vote of a club with no president', () => {
  it('opens on the next 1st, and its winner becomes president with nobody replaced', async () => {
    const { club, a, b, c } = await christmasClub('a', 'b', 'c');
    expect(await openVotes(club, new Date('2026-12-25T05:09:00.000Z'))).toEqual({ opened: 0, skipped: 0 });
    expect(await openVotes(club, januaryFirst)).toEqual({ opened: 1, skipped: 0 });
    const vote = await newestVote(club);
    expect(vote).toMatchObject({ position: 'President', status: 'open', automaticMonth: '2027-01' });
    await f.addCandidate(vote, a, [b, c]);
    await f.addCandidate(vote, b, [a]);

    expect(await decideClubElection(vote.id, vote.endsAt)).toBe('won');

    expect(await f.leadershipOf(club)).toEqual({
      presidents: [a.id],
      leaderId: a.id,
      roles: { [a.id]: 'president', [b.id]: 'member', [c.id]: 'member' },
    });
    const payload = { clubId: club.id, clubName: club.name, electionId: vote.id };
    expect(await f.noticesOf(a)).toEqual([{ type: 'clubVoteWon', payload }]);
    expect(await f.noticesOf(b)).toEqual([]);

    const page = await get(`/api/v1/clubs/${club.id}`, c);
    expect(page.body.data.club.leader).toEqual({ id: a.id, username: a.username });
  });

  it('settles a tie by a run-off, like every other vote', async () => {
    const { club, a, b } = await christmasClub('a', 'b');
    await openVotes(club, januaryFirst);
    const vote = await newestVote(club);
    await f.addCandidate(vote, a, [a]);
    await f.addCandidate(vote, b, [b]);
    expect(await decideClubElection(vote.id, vote.endsAt)).toBe('runoff');
    expect(await f.leadershipOf(club)).toMatchObject(nobodyLeads);

    const [round] = await f.runoffsOf(vote);
    await f.addVotes(round, b, [a]);
    expect(await decideClubElection(round.id, round.endsAt)).toBe('won');
    expect(await f.leadershipOf(club)).toMatchObject({ presidents: [b.id], leaderId: b.id });
  });

  it.each([
    ['nobody stands', false],
    ['somebody stands but nobody votes', true],
  ])('leaves the club without a president when %s, and opens again next month', async (_what, stands) => {
    const { club, a } = await christmasClub('a');
    await openVotes(club, januaryFirst);
    const vote = await newestVote(club);
    if (stands) {
      await f.addCandidate(vote, a);
    }

    expect(await decideClubElection(vote.id, vote.endsAt)).toBe('none');

    expect(await f.leadershipOf(club)).toMatchObject(nobodyLeads);
    expect(await f.noticesOf(a)).toEqual([]);
    expect(await openVotes(club, februaryFirst)).toEqual({ opened: 1, skipped: 0 });
  });

  it('opens and closes in a club with no members at all', async () => {
    const { club } = await christmasClub();
    expect(await openVotes(club, januaryFirst)).toEqual({ opened: 1, skipped: 0 });
    const vote = await newestVote(club);
    expect(await decideClubElection(vote.id, vote.endsAt)).toBe('none');
    expect(await f.leadershipOf(club)).toMatchObject(nobodyLeads);
  });
});

describe('what a past vote says about the president', () => {
  const linesFor = async (club, player) => {
    const res = await get(`/api/v1/clubs/${club.id}/vote-results`, player);
    expect(res.status).toBe(200);
    return res.body.data.results.map(({ month, winnerName, presidentStayed }) => ({
      month,
      winnerName,
      presidentStayed,
    }));
  };
  const finished = (club, month, votes) =>
    f.makeVote(club, votes, { automaticMonth: month, startsAt: new Date(`${month}-01T05:09:00.000Z`) });

  it('never says a president stayed before the club had one', async () => {
    const { club, a } = await f.makeClubWithoutPresident('a');
    const september = await finished(club, '2026-09', []);
    expect(await decideClubElection(september.id, new Date())).toBe('none');
    expect(await linesFor(club, a)).toEqual([{ month: '2026-09', winnerName: null, presidentStayed: false }]);

    const october = await finished(club, '2026-10', [[a, [a]]]);
    expect(await decideClubElection(october.id, new Date())).toBe('won');
    const november = await finished(club, '2026-11', []);
    expect(await decideClubElection(november.id, new Date())).toBe('none');

    expect(await linesFor(club, a)).toEqual([
      { month: '2026-11', winnerName: null, presidentStayed: true },
      { month: '2026-10', winnerName: a.username, presidentStayed: false },
      { month: '2026-09', winnerName: null, presidentStayed: false },
    ]);
  });

  it('says so in a club a player founded, which always had one', async () => {
    const { club, president } = await f.makeClub();
    const october = await finished(club, '2026-10', []);
    expect(await decideClubElection(october.id, new Date())).toBe('none');
    expect(await linesFor(club, president)).toEqual([{ month: '2026-10', winnerName: null, presidentStayed: true }]);
  });
});
