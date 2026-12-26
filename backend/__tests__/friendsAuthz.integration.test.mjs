/**
 * Friends: who may see and do what, what a block does, the quiet no, and the races
 * (Equoria-korit.1). Real HTTP, real database. Security gate: file-name token `Authz`.
 *
 * Owner rulings pinned here:
 *  - Q-DESK-1030 A: the asker is never told of a no. No answer, date, count or notice may
 *    differ between a request that waits and one that was declined.
 *  - Q-DESK-490 B, 492 A: a block works both ways, and nothing comes back after an unblock.
 *  - Q-DESK-488 B, 533 A: a blocked player who asks is told plainly, and the other player's block
 *    decides the words when both blocked.
 *  - Q-DESK-489 A: a mute is for the forum only.  Q-DESK-493 A: a steward's old block is ignored.
 *
 * What each action does and refuses is in
 * modules/community/__tests__/friendships.integration.test.mjs.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { ORIGIN, cookiesFor, get } from '../modules/staff/__tests__/helpers/staffFixtures.mjs';
import { subscribeUserEvents } from '../services/eventBus.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import {
  accept,
  ask,
  blocksApi,
  clearBlock,
  daysAgo,
  decline,
  expectRefusal,
  friendFixtures,
  friendUrl,
  friendsApi,
  listOf,
  noticesOf,
  placeRow,
  prepare,
  remove,
  rowOf,
  setBlock,
  withdraw,
} from './helpers/friendFixtures.mjs';
import { createBarrierClient, holdLock } from './helpers/rowLockBarrier.mjs';

const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
let f;

beforeAll(() => {
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  f = friendFixtures('frAuthz', cleanup);
});
afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});
afterAll(() => cleanup.run(), 60_000);

const two = async () => [await f.player(), await f.player()];
const nothing = { friends: [], received: [], sent: [] };
const ok = async sent => expect((await sent).status).toBe(200);

describe('only a signed-in player, and only their own', () => {
  it('signed out: every address answers 401 and changes nothing', async () => {
    const [asker, asked] = await two();
    await placeRow(asker, asked, 'pending');
    const before = await rowOf(asker, asked);
    const signedOut = { token: 'none' };
    const calls = [
      () => request(app).get(friendsApi).set('Origin', ORIGIN),
      ...(await Promise.all(
        ['ask', 'accept', 'decline', 'withdraw'].map(action => prepare('post', friendUrl(asker, action), signedOut)),
      )),
      await prepare('delete', friendUrl(asker), signedOut),
    ];
    for (const call of calls) {
      expect((await call()).status).toBe(401);
    }
    expect(await rowOf(asker, asked)).toEqual(before);
  });

  it('a write without its CSRF token is refused', async () => {
    const [me, other] = await two();
    const res = await request(app).post(friendUrl(other, 'ask')).set('Origin', ORIGIN).set('Cookie', cookiesFor(me));
    expect(res.status).toBe(403);
    expect(await rowOf(me, other)).toBeNull();
  });

  it('a third player sees nothing of a request or a friendship, and can do nothing to either', async () => {
    const [asker, asked] = await two();
    const [friend, stranger] = await two();
    await placeRow(asker, asked, 'pending');
    await placeRow(asker, friend, 'friends');
    const before = [await rowOf(asker, asked), await rowOf(asker, friend)];
    expect(await listOf(stranger)).toEqual(nothing);
    for (const other of [asker, asked, friend]) {
      expectRefusal(await accept(stranger, other), 'friendRequestGone');
      expectRefusal(await decline(stranger, other), 'friendRequestGone');
      expectRefusal(await withdraw(stranger, other), 'friendRequestGone');
      await ok(remove(stranger, other));
    }
    expect([await rowOf(asker, asked), await rowOf(asker, friend)]).toEqual(before);
  });

  it('no answer, notice or live event carries an account id, a level, a status or a change date', async () => {
    const [me, other] = await two();
    const events = [];
    const stops = [me, other].map(player => subscribeUserEvents(player.id, event => events.push(event)));
    const answers = [];
    const keep = async sent => {
      const res = await sent;
      expect(res.status).toBe(200);
      answers.push(res.body);
    };
    const lists = async () => {
      await keep(get(friendsApi, me));
      await keep(get(friendsApi, other));
    };
    try {
      await keep(ask(me, other));
      await lists();
      await keep(decline(other, me));
      await keep(withdraw(me, other));
      await keep(ask(other, me));
      await keep(accept(me, other));
      await lists();
      await keep(remove(me, other));
    } finally {
      stops.forEach(stop => stop());
    }
    expect(events.map(({ type, payload }) => ({ type, payload }))).toEqual([
      { type: 'friendRequest', payload: { username: me.username } },
      { type: 'friendRequest', payload: { username: other.username } },
      { type: 'friendAccepted', payload: { username: me.username } },
    ]);
    const text = JSON.stringify(answers);
    expect(text).not.toMatch(/"(id|userId|level|status|updatedAt|requestedById)":/);
    expect(text).not.toContain(me.id);
    expect(text).not.toContain(other.id);
  });
});

describe('a block', () => {
  it.each(['asker', 'asked'])(
    'by the one who was the %s ends the friendship, and an unblock brings nothing back',
    async who => {
      const [asker, asked] = await two();
      await placeRow(asker, asked, 'friends', daysAgo(3));
      const [blocker, blocked] = who === 'asker' ? [asker, asked] : [asked, asker];
      await ok(setBlock(blocker, blocked));
      expect(await rowOf(asker, asked)).toBeNull();
      await ok(clearBlock(blocker, blocked));
      expect(await listOf(asker)).toEqual(nothing);
      expect(await listOf(asked)).toEqual(nothing);
      expect([...(await noticesOf(asker)), ...(await noticesOf(asked))]).toEqual([]);
    },
  );

  it('by the player asked: the request leaves their list for good, and the asker still sees it', async () => {
    const [asker, asked] = await two();
    await placeRow(asker, asked, 'pending', daysAgo(2));
    const seen = await listOf(asker);
    await ok(setBlock(asked, asker));
    expect(await listOf(asked)).toEqual(nothing);
    expect(await listOf(asker)).toEqual(seen);
    expectRefusal(await accept(asked, asker), 'friendRequestGone');
    await ok(clearBlock(asked, asker));
    expect(await listOf(asked)).toEqual(nothing);
    expect(await listOf(asker)).toEqual(seen);
    expect(await noticesOf(asker)).toEqual([]);
  });

  it.each(['pending', 'declined'])(
    'by the asker: their own %s request leaves both lists, and an unblock does not start its 30 days again',
    async status => {
      const [asker, asked] = await two();
      await placeRow(asker, asked, status, daysAgo(2));
      const { requestedAt } = await rowOf(asker, asked);
      await ok(setBlock(asker, asked));
      expect(await listOf(asker)).toEqual(nothing);
      expect(await listOf(asked)).toEqual(nothing);
      await ok(clearBlock(asker, asked));
      expect(await listOf(asker)).toEqual(nothing);
      expect((await ask(asker, asked)).body.code).toBe('friendAskWait');
      expect(await rowOf(asker, asked)).toMatchObject({ status: 'withdrawn', requestedAt });
    },
  );

  it('refuses an ask both ways, and the other player decides the words when both blocked', async () => {
    const [blocker, blocked] = await two();
    await ok(setBlock(blocker, blocked));
    expectRefusal(await ask(blocked, blocker), 'friendBlockedByOther');
    expectRefusal(await ask(blocker, blocked), 'friendYouBlocked');
    await ok(setBlock(blocked, blocker));
    expectRefusal(await ask(blocked, blocker), 'friendBlockedByOther');
    expectRefusal(await ask(blocker, blocked), 'friendBlockedByOther');
    expect(await rowOf(blocker, blocked)).toBeNull();
    expect([...(await noticesOf(blocker)), ...(await noticesOf(blocked))]).toEqual([]);
  });

  it('a blocked player can still take their request back', async () => {
    const [asker, asked] = await two();
    await placeRow(asker, asked, 'pending');
    await ok(setBlock(asked, asker));
    await ok(withdraw(asker, asked));
    expect(await listOf(asker)).toEqual(nothing);
  });

  it('a mute, or a block made into a mute, changes nothing', async () => {
    const [me, friend] = await two();
    const [asker, blockedBefore] = await two();
    await placeRow(me, friend, 'friends');
    await placeRow(asker, me, 'pending');
    await prisma.playerBlock.create({ data: { blockerId: me.id, blockedId: blockedBefore.id, kind: 'block' } });
    await placeRow(blockedBefore, me, 'pending');
    const before = [await rowOf(me, friend), await rowOf(asker, me), await rowOf(blockedBefore, me)];
    for (const other of [friend, asker, blockedBefore]) {
      await ok(setBlock(me, other, 'mute'));
    }
    expect([await rowOf(me, friend), await rowOf(asker, me), await rowOf(blockedBefore, me)]).toEqual(before);
    await ok(ask(me, asker));
    expect(await rowOf(me, asker)).toMatchObject({ status: 'friends' });
  });

  it('an old block between a player and someone who is a steward now is ignored, whichever way', async () => {
    // Both sign-ins still say "player": the roles count as they are stored now.
    const [player, promoted] = await two();
    const [blockedByPlayer, other] = await two();
    await prisma.playerBlock.createMany({
      data: [
        { blockerId: promoted.id, blockedId: player.id, kind: 'block' },
        { blockerId: player.id, blockedId: blockedByPlayer.id, kind: 'block' },
        { blockerId: other.id, blockedId: player.id, kind: 'block' },
      ],
    });
    await prisma.user.updateMany({
      where: { id: { in: [promoted.id, blockedByPlayer.id] } },
      data: { role: 'moderator' },
    });
    await ok(ask(player, promoted));
    await ok(ask(player, blockedByPlayer));
    await ok(accept(blockedByPlayer, player));
    expectRefusal(await ask(player, other), 'friendBlockedByOther');

    // No longer a steward: the block counts again, so the waiting request cannot be accepted.
    await prisma.user.update({ where: { id: promoted.id }, data: { role: 'user' } });
    expectRefusal(await accept(promoted, player), 'friendRequestGone');
  });
});

describe('the quiet no (Q-DESK-1030 A)', () => {
  const perCall = ['date', 'etag', 'set-cookie', 'x-request-id'];
  // Clocks and memory gauges of the server, which no two calls share.
  const gauges = /^x-(memory|processing-time|response-time|timestamp|resources)/;
  const isPerCall = name => perCall.includes(name) || /^(x-)?ratelimit/.test(name) || gauges.test(name);

  /** A whole answer, with the names, an id the asker sent, and the moment of a new ask taken out. */
  function plain(res, names, requestedAt) {
    let text = res.text;
    names.forEach((name, index) => {
      text = text.replaceAll(name, `player${index}`);
    });
    const body = JSON.parse(text, (key, value) =>
      key === 'askedAt' && value !== requestedAt.toISOString() ? 'just now' : value,
    );
    const headers = Object.fromEntries(
      Object.entries(res.headers).filter(([name]) => !isPerCall(name) && name !== 'content-length'),
    );
    return { status: res.status, headers, body };
  }

  const said = {
    'a no': async (asked, asker) => ok(decline(asked, asker)),
    'a block that was lifted': async (asked, asker) => {
      await ok(setBlock(asked, asker));
      await ok(clearBlock(asked, asker));
    },
    'a no, then a block that was lifted': async (asked, asker) => {
      await ok(decline(asked, asker));
      await ok(setBlock(asked, asker));
      await ok(clearBlock(asked, asker));
    },
  };
  const list = asker => get(friendsApi, asker);
  /** What the asker does to find out: each step's answer, and the answers it must have. */
  const attempts = {
    'looking and asking again': {
      codes: [200, 409, 200],
      steps: [list, ask, list],
    },
    'taking the request back': {
      codes: [200, 200, 409, 409],
      steps: [withdraw, list, ask, withdraw],
    },
    'blocking and unblocking': {
      codes: [200, 200, 403, 200, 200, 409, 409],
      steps: [(asker, asked) => setBlock(asker, asked), list, ask, clearBlock, list, ask, withdraw],
    },
    'answering or removing it themselves': {
      codes: [409, 409, 200, 200],
      steps: [accept, decline, remove, list],
    },
    'filling the 20': {
      before: asker => f.fill(asker, 19, 'pending', daysAgo(1)),
      codes: [409, 200, 200],
      steps: [(asker, asked, extra) => ask(asker, extra), withdraw, (asker, asked, extra) => ask(asker, extra)],
    },
  };

  const cases = Object.keys(said).flatMap(no => Object.keys(attempts).map(attempt => [no, attempt]));
  it.each(cases)('after %s, %s answers exactly as if it still waited', async (no, attempt) => {
    const { before, codes, steps } = attempts[attempt];
    const requestedAt = daysAgo(4);
    const outcomes = [];
    for (const wasDeclined of [false, true]) {
      const [asker, asked] = await two();
      const extra = await f.player();
      const others = before ? await before(asker) : [];
      await ok(ask(asker, asked));
      await prisma.friendship.updateMany({ where: { requestedById: asker.id }, data: { requestedAt } });
      const events = [];
      const stop = subscribeUserEvents(asker.id, event => events.push(event));
      const answers = [];
      try {
        const firstList = (await list(asker)).text;
        if (wasDeclined) {
          await said[no](asked, asker);
        }
        expect((await list(asker)).text).toBe(firstList);
        for (const step of steps) {
          answers.push(await step(asker, asked, extra));
        }
      } finally {
        stop();
      }
      expect(answers.map(res => res.status)).toEqual(codes);
      expect(events).toEqual([]);
      expect(await noticesOf(asker)).toEqual([]);
      // The block routes answer with the id the asker sent them.
      const names = [asked, asker, extra, ...others].map(player => player.username).concat(asked.id);
      outcomes.push(answers.map(res => plain(res, names, requestedAt)));
    }
    expect(outcomes[1]).toEqual(outcomes[0]);
  });

  it('a declined request keeps its place among several', async () => {
    const asker = await f.player();
    const asked = [await f.player(), await f.player(), await f.player()];
    for (const [index, player] of asked.entries()) {
      await placeRow(asker, player, 'pending', daysAgo(index + 1));
    }
    const before = await list(asker);
    await ok(decline(asked[1], asker));
    const after = await list(asker);
    expect(after.text).toBe(before.text);
    expect(after.headers.etag).toBe(before.headers.etag);
  });
});

describe('at the same moment', () => {
  /** The lock on one player's friends, as every friend action and block takes it. */
  const friendLock = player => tx =>
    tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`friendList:${player.id}`}))`;

  /** Queue `first`, then `second`, behind the lock on `held`; release; return both answers. */
  async function inOrder(held, first, second) {
    const barrier = await holdLock(barrierClient, friendLock(held));
    const inFlight = [];
    try {
      // A supertest request is thenable, not a Promise; Promise.resolve starts it.
      inFlight.push(Promise.resolve(first()));
      await barrier.waitForQueued(1);
      inFlight.push(Promise.resolve(second()));
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
      await Promise.allSettled(inFlight);
    }
    return Promise.all(inFlight);
  }

  const byPost = (user, other, action) => prepare('post', friendUrl(other, action), user);
  const byBlock = (user, other) => prepare('put', `${blocksApi}/${other.id}`, user, { kind: 'block' });

  const orders = [true, false].flatMap(blockFirst => ['blocker', 'other'].map(held => [blockFirst, held]));

  describe.each([
    // What was there before, who acts against the block, and what they send.
    ['an ask', null, 'ask'],
    ['an ask that completes a pair', ['blocker', 'pending'], 'ask'],
    ['an ask of someone they turned down', ['blocker', 'declined'], 'ask'],
    ['an accept', ['blocker', 'pending'], 'accept'],
  ])('%s and a block', (_name, seed, action) => {
    it.each(orders)(
      'block first %s, held at the lock of the %s: a block, and nothing between them',
      async (blockFirst, held) => {
        const [blocker, other] = await two();
        if (seed) {
          await placeRow(blocker, other, seed[1]);
        }
        const acts = await byPost(other, blocker, action);
        const blocks = await byBlock(blocker, other);
        const lockOn = held === 'blocker' ? blocker : other;
        const answers = await inOrder(lockOn, ...(blockFirst ? [blocks, acts] : [acts, blocks]));
        const [blockAnswer, actAnswer] = blockFirst ? answers : [...answers].reverse();
        expect(blockAnswer.status).toBe(200);
        if (blockFirst) {
          expectRefusal(actAnswer, action === 'ask' ? 'friendBlockedByOther' : 'friendRequestGone');
        } else {
          expect(actAnswer.status).toBe(200);
        }
        expect(await prisma.playerBlock.count({ where: { blockerId: blocker.id, blockedId: other.id } })).toBe(1);
        expect(['pending', 'friends']).not.toContain((await rowOf(blocker, other))?.status);
        for (const player of [blocker, other]) {
          const { friends, received } = await listOf(player);
          expect({ friends, received }).toEqual({ friends: [], received: [] });
        }
      },
    );
  });

  const friendCount = player =>
    prisma.friendship.count({
      where: { status: 'friends', OR: [{ playerAId: player.id }, { playerBId: player.id }] },
    });

  it('two accepts by a player with 99 friends: exactly one succeeds', async () => {
    const [me, first] = await two();
    const second = await f.player();
    await f.fill(me, 99, 'friends');
    await placeRow(first, me, 'pending');
    await placeRow(second, me, 'pending');
    const [one, late] = await inOrder(me, await byPost(me, first, 'accept'), await byPost(me, second, 'accept'));
    expect(one.status).toBe(200);
    expectRefusal(late, 'friendListFull');
    expect(await friendCount(me)).toBe(100);
  });

  it('two players accept the same asker, who has 99 friends: exactly one succeeds', async () => {
    const [asker, first] = await two();
    const second = await f.player();
    await f.fill(asker, 99, 'friends');
    await placeRow(asker, first, 'pending');
    await placeRow(asker, second, 'pending');
    const [one, late] = await inOrder(
      asker,
      await byPost(first, asker, 'accept'),
      await byPost(second, asker, 'accept'),
    );
    expect(one.status).toBe(200);
    expectRefusal(late, 'friendOtherListFull');
    expect(await friendCount(asker)).toBe(100);
  });

  it('two asks by a player with 19 waiting: exactly one is made', async () => {
    const [me, first] = await two();
    const second = await f.player();
    await f.fill(me, 19, 'pending');
    const [one, late] = await inOrder(me, await byPost(me, first, 'ask'), await byPost(me, second, 'ask'));
    expect(one.status).toBe(200);
    expectRefusal(late, 'friendAsksFull');
    expect(await prisma.friendship.count({ where: { requestedById: me.id } })).toBe(20);
  });

  it.each(['first', 'second'])('both ask each other, held at the lock of the %s: one friendship', async held => {
    const [first, second] = await two();
    const [one, other] = await inOrder(
      held === 'first' ? first : second,
      await byPost(first, second, 'ask'),
      await byPost(second, first, 'ask'),
    );
    expect(one.body.data).toEqual({ username: second.username, askedAt: expect.any(String) });
    expect(other.body.data).toEqual({ username: first.username, since: expect.any(String) });
    expect(await rowOf(first, second)).toMatchObject({ status: 'friends', requestedById: first.id });
    expect(await noticesOf(second)).toEqual([{ type: 'friendRequest', payload: { username: first.username } }]);
    expect(await noticesOf(first)).toEqual([{ type: 'friendAccepted', payload: { username: second.username } }]);
  });

  it('a wait that outlasts the transaction answers "busy, try again" for an ask and a block, and saves nothing', async () => {
    const [me, other] = await two();
    const asks = await byPost(me, other, 'ask');
    const blocks = await byBlock(me, other);
    const barrier = await holdLock(barrierClient, friendLock(me));
    let inFlight = [];
    try {
      inFlight = [asks, blocks].map(call => Promise.resolve(call()));
      await barrier.waitForQueued(2);
      // Prisma ends an interactive transaction after 5 seconds.
      await new Promise(resolve => setTimeout(resolve, 5_500));
    } finally {
      await barrier.release();
      await Promise.allSettled(inFlight);
    }
    for (const res of await Promise.all(inFlight)) {
      expect({ status: res.status, body: res.body }).toEqual({
        status: 503,
        body: { success: false, message: 'The server is busy right now, please retry in a moment.' },
      });
    }
    expect(await rowOf(me, other)).toBeNull();
    expect(await prisma.playerBlock.count({ where: { blockerId: me.id } })).toBe(0);
    expect(await noticesOf(other)).toEqual([]);
  });
});
