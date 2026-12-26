/**
 * Players, friendships and requests for the friends suites (Equoria-korit.1). Real rows, and the
 * real routes behind sign-in and CSRF; nothing is mocked. Every row made here goes with its
 * players (friendships, notices and blocks cascade).
 */

import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { expect } from '@jest/globals';
import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import {
  ORIGIN,
  cookiesFor,
  createUserFactory,
  get,
} from '../../modules/staff/__tests__/helpers/staffFixtures.mjs';
import { fetchCsrf } from '../../tests/helpers/csrfHelper.mjs';
import { settleScheduledPrunes } from '../../utils/notificationService.mjs';

export const friendsApi = '/api/v1/friends';
export const blocksApi = '/api/v1/player-blocks';
export const hour = 60 * 60 * 1000;
export const day = 24 * hour;
export const daysAgo = days => new Date(Date.now() - days * day);

/** Every refusal, word for word as the plan gives it (friendAskWait carries a date). */
export const refusals = Object.freeze({
  friendPlayer: [404, 'That player could not be found.'],
  friendSelf: [400, 'You cannot add yourself.'],
  friendBlockedByOther: [403, "This player isn't taking your friend requests."],
  friendYouBlocked: [403, 'You have blocked this player. Unblock them to ask.'],
  friendAlready: [409, 'You are already friends.'],
  friendRequestGone: [409, 'That request is no longer waiting.'],
  friendAsksFull: [409, 'You have 20 requests waiting. Withdraw one, or wait for an answer.'],
  friendListFull: [409, 'Your friends list is full.'],
  friendOtherListFull: [409, "This player's friends list is full."],
});

/** The whole answer must be this refusal and nothing more. */
export function expectRefusal(res, code) {
  const [status, message] = refusals[code];
  expect({ status: res.status, body: res.body }).toEqual({
    status,
    body: { success: false, code, message },
  });
}

/** A request ready to leave: its CSRF token is fetched now, so racing requests only race. */
export async function prepare(method, url, user, body = {}) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: cookiesFor(user) });
  const client = request(app);
  return () =>
    client[method](url)
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send(body);
}

const send = async (...call) => (await prepare(...call))();

export const friendUrl = (other, action) =>
  `${friendsApi}/${encodeURIComponent(other.username)}${action ? `/${action}` : ''}`;
const act = action => (user, other) => send('post', friendUrl(other, action), user);

export const ask = act('ask');
export const accept = act('accept');
export const decline = act('decline');
export const withdraw = act('withdraw');
export const remove = (user, other) => send('delete', friendUrl(other), user);
export const setBlock = (user, other, kind = 'block') =>
  send('put', `${blocksApi}/${other.id}`, user, { kind });
export const clearBlock = (user, other) => send('delete', `${blocksApi}/${other.id}`, user);

/** The three lists a player sees. */
export async function listOf(user) {
  const res = await get(friendsApi, user);
  expect(res.status).toBe(200);
  return res.body.data;
}

const pairOf = (a, b) =>
  a.id < b.id ? { playerAId: a.id, playerBId: b.id } : { playerAId: b.id, playerBId: a.id };

/** What is stored between two players, or null: who asked, how it stands, and both dates. */
export const rowOf = (a, b) =>
  prisma.friendship.findFirst({
    where: pairOf(a, b),
    select: { requestedById: true, status: true, requestedAt: true, friendsSince: true },
  });

/** Puts one row between two players, as if `asker` had asked at `requestedAt`. */
export const placeRow = (asker, other, status, requestedAt = new Date()) =>
  prisma.friendship.create({
    data: {
      ...pairOf(asker, other),
      requestedById: asker.id,
      status,
      requestedAt,
      friendsSince: status === 'friends' ? requestedAt : null,
    },
  });

/** The friend notices a player was sent, oldest first. */
export const noticesOf = user =>
  prisma.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'asc' },
    select: { type: true, payload: true },
  });

/** Players, and their removal at the end. */
export function friendFixtures(prefix, cleanup) {
  const { makeUser, createdUserIds } = createUserFactory(prefix);
  cleanup.add(() => settleScheduledPrunes(), 'notice prunes');
  cleanup.add(
    () => prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }),
    `${prefix} players`,
  );

  /** `count` players made in one statement; they never sign in. */
  async function crowd(count) {
    const people = Array.from({ length: count }, () => {
      const id = randomUUID();
      return { id, username: `${prefix}Crowd${id}` };
    });
    await prisma.user.createMany({
      data: people.map(person => ({
        ...person,
        email: `${person.id}@test.com`,
        password: 'not-a-real-hash',
        firstName: 'Crowd',
        lastName: 'Fixture',
      })),
    });
    createdUserIds.push(...people.map(person => person.id));
    return people;
  }

  /** Rows between `user` and `count` new players, all asked by `user`. */
  async function fill(user, count, status, requestedAt = new Date()) {
    const others = await crowd(count);
    await prisma.friendship.createMany({
      data: others.map(other => ({
        ...pairOf(user, other),
        requestedById: user.id,
        status,
        requestedAt,
        friendsSince: status === 'friends' ? requestedAt : null,
      })),
    });
    return others;
  }

  return { player: (extra = {}) => makeUser('user', extra), makeUser, crowd, fill };
}
