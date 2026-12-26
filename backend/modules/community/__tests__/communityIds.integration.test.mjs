/**
 * The form of what a community request names (Equoria-xyjb2): a number in a body is one whole
 * number, a number in an address is digits, a player name is text. Anything else answers 400 with
 * authored words. Real HTTP, real database.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, jest } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { callController, clubVoteFixture } from '../../../__tests__/helpers/clubVoteFixture.mjs';
import { pinThread } from '../controllers/forumController.mjs';

const origin = 'http://localhost:3000';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const hour = 60 * 60 * 1000;
/** Part of a sent value, so an answer or a log line that repeats it is caught. */
const marker = 'Zq9Sent';
const tooLarge = 99999999999;

const cleanup = createCleanupTracker();
const fixture = clubVoteFixture('TestFixture-xyjb2', cleanup);

let club;
let election;
let player;
let session;

beforeAll(async () => {
  ({ club, president: player } = await fixture.makeClub());
  election = await fixture.makeVote(club, [], {
    startsAt: new Date(Date.now() - hour),
    endsAt: new Date(Date.now() + hour),
  });
  const token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
  session = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
}, 60_000);

afterAll(() => cleanup.run(), 60_000);
afterEach(() => {
  jest.restoreAllMocks();
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

const send = (method, path, body) => {
  const agent = request(app);
  return agent[method](`/api/v1${path}`)
    .set('Origin', origin)
    .set('Cookie', session.cookieHeader)
    .set('X-CSRF-Token', session.csrfToken)
    .send(body);
};
const get = path => request(app).get(`/api/v1${path}`).set('Origin', origin).set('Cookie', session.cookieHeader);

function watchLog() {
  const spies = ['info', 'warn', 'error', 'debug'].map(level => jest.spyOn(logger, level));
  return () => spies.flatMap(spy => spy.mock.calls.map(call => JSON.stringify(call))).join('\n');
}

const expectRefusal = res => {
  expect(res.status).toBe(400);
  expect(res.body.success).toBe(false);
  expect(res.text).not.toContain(marker);
  expect(res.text).not.toContain(String(tooLarge));
};

const bodyNumbers = [
  ['club vote', value => send('post', `/clubs/elections/${election.id}/vote`, { candidateId: value })],
  ['Hall of Fame vote', value => send('post', '/hall-of-fame/votes', { candidateId: value })],
  ['Hall of Fame nomination', value => send('post', '/hall-of-fame/nominations', { horseId: value })],
];

describe.each(bodyNumbers)('the number in a %s', (_what, put) => {
  it.each([
    ['a list', [1]],
    ['a list of words', [marker]],
    ['text', '1'],
    ['zero', 0],
    ['too large', tooLarge],
  ])('is refused as %s', async (_form, value) => {
    const logged = watchLog();
    const res = await put(value);
    expectRefusal(res);
    expect((res.body.errors ?? []).filter(error => 'value' in error)).toEqual([]);
    expect(logged()).not.toContain(marker);
    expect(logged()).not.toContain(String(tooLarge));
  });
});

const addresses = [
  ['a club', id => get(`/clubs/${id}`)],
  ['joining a club', id => send('post', `/clubs/${id}/join`, {})],
  ['leaving a club', id => send('delete', `/clubs/${id}/leave`)],
  ['handing a club on', id => send('patch', `/clubs/${id}/transfer-leadership`, { newPresidentId: 'someone' })],
  ['a club’s votes', id => get(`/clubs/${id}/elections`)],
  ['a club’s past votes', id => get(`/clubs/${id}/vote-results`)],
  ['standing in a vote', id => send('post', `/clubs/elections/${id}/nominate`, {})],
  ['casting a vote', id => send('post', `/clubs/elections/${id}/vote`, { candidateId: 1 })],
  ['a vote’s results', id => get(`/clubs/elections/${id}/results`)],
  ['a thread', id => get(`/forum/threads/${id}`)],
  ['a reply', id => send('post', `/forum/threads/${id}/posts`, { content: 'Words' })],
  ['a thread view', id => send('post', `/forum/threads/${id}/view`, {})],
  ['a message', id => get(`/messages/${id}`)],
  ['marking a message read', id => send('patch', `/messages/${id}/read`, {})],
  ['a horse in the Hall of Fame', id => get(`/hall-of-fame/horses/${id}`)],
];

describe.each(addresses)('the address of %s', (_what, open) => {
  it.each(['0', String(tooLarge), '12abc'])('is refused with the number %s', async id => {
    const res = await open(id);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.text).not.toContain(id === '0' ? marker : id);
  });
});

// The pin route sits behind a staff check-in, so its controller is asked directly.
describe('the address of a thread to pin', () => {
  it.each(['0', String(tooLarge), '12abc'])('is refused with the number %s', async id => {
    const { status } = await callController(pinThread, {
      params: { id },
      body: { isPinned: true },
      user: { id: player.id, role: 'admin' },
    });
    expect(status).toBe(400);
  });
});

describe('a player name in the search box or a profile address', () => {
  it.each([
    ['search, twice', `/users/search?username=${marker}&username=${marker}`],
    ['search, keyed', `/users/search?username[a]=${marker}`],
    ['search, a zero character', `/users/search?username=${marker}%00`],
    ['profile, a zero character', `/users/public/${marker}%00`],
  ])('is refused: %s', async (_what, path) => {
    const logged = watchLog();
    const res = await get(path);
    expectRefusal(res);
    expect(
      logged()
        .split('\n')
        .filter(line => line.includes('[userRoutes')),
    ).toEqual([]);
  });
});

describe('a body that is not readable JSON', () => {
  const unreadable = `{"title":${marker}}`;

  it.each([
    ['a community route', '/api/v1/forum/threads'],
    ['the sign-in route', '/api/v1/auth/login'],
    ['any other route', '/api/v1/horses'],
  ])('is answered without it on %s', async (_what, path) => {
    const logged = watchLog();
    const res = await request(app)
      .post(path)
      .set('Origin', origin)
      .set('Content-Type', 'application/json')
      .send(unreadable);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: 'Invalid request body: malformed JSON' });
    expect(logged()).not.toContain('Zq9');
  });
});

describe('a well formed number', () => {
  it('still opens the club and the vote', async () => {
    expect((await get(`/clubs/${club.id}`)).status).toBe(200);
    expect((await get(`/clubs/elections/${election.id}/results`)).status).toBe(200);
    const res = await send('post', `/clubs/elections/${election.id}/vote`, {
      candidateId: 2147483647,
    });
    expect(res.body.message).toBe('Invalid candidate for this election');
  });

  it('nobody holds is looked for in the Hall of Fame', async () => {
    const res = await send('post', '/hall-of-fame/nominations', { horseId: 2147483647 });
    expect(res.status).toBe(404);
    expect(await prisma.hallOfFameNomination.count({ where: { horseId: 2147483647 } })).toBe(0);
  });
});
