/**
 * Friends: what each action does and refuses (Equoria-korit.1; Stacey's answers Q-DESK-1028 A and
 * Q-DESK-1030 A). Real routes and real database; the tests of a day that must be exact call the
 * service with the moment they need.
 *
 * Who may see what, blocks, the quiet no and the races are in
 * backend/__tests__/friendsAuthz.integration.test.mjs.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  accept,
  ask,
  daysAgo,
  decline,
  expectRefusal,
  friendFixtures,
  listOf,
  noticesOf,
  placeRow,
  remove,
  rowOf,
  withdraw,
} from '../../../__tests__/helpers/friendFixtures.mjs';
import { gameDateParts, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { askToBeFriends, friendListsOf } from '../services/friendships.mjs';

const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
let f;

beforeAll(() => {
  f = friendFixtures('frRules', cleanup);
});
afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});
afterAll(() => cleanup.run(), 60_000);

const two = async () => [await f.player(), await f.player()];
const lapsed = () => daysAgo(31);
const months = 'January February March April May June July August September October November December'.split(' ');

/** The answer "wait" for a request last made at `requestedAt`: the 30th Eastern day after it. */
function expectAskWait(res, requestedAt) {
  const canAskAt = startOfGameDayIndex(gameDayIndex(requestedAt) + 30);
  const { month, day } = gameDateParts(canAskAt);
  expect({ status: res.status, body: res.body }).toEqual({
    status: 409,
    body: {
      success: false,
      code: 'friendAskWait',
      message: `You can ask this player again on ${months[month - 1]} ${day}.`,
      canAskAt: canAskAt.toISOString(),
    },
  });
}

describe('asking', () => {
  it('a first ask waits for an answer: both lists show it and only the player asked gets a notice', async () => {
    const [me, other] = await two();
    const res = await ask(me, other);
    const row = await rowOf(me, other);
    expect(row).toMatchObject({ requestedById: me.id, status: 'pending', friendsSince: null });
    const askedAt = row.requestedAt.toISOString();
    expect({ status: res.status, body: res.body }).toEqual({
      status: 200,
      body: { success: true, data: { username: other.username, askedAt } },
    });
    expect(await listOf(me)).toEqual({ friends: [], received: [], sent: [{ username: other.username, askedAt }] });
    expect(await listOf(other)).toEqual({ friends: [], received: [{ username: me.username, askedAt }], sent: [] });
    expect(await noticesOf(other)).toEqual([{ type: 'friendRequest', payload: { username: me.username } }]);
    expect(await noticesOf(me)).toEqual([]);
  });

  it.each(['pending', 'declined'])(
    'asking someone whose own request is %s makes you friends at once, and they get the notice',
    async status => {
      const [me, other] = await two();
      await placeRow(other, me, status, daysAgo(2));
      const res = await ask(me, other);
      const row = await rowOf(me, other);
      expect(row).toMatchObject({ requestedById: other.id, status: 'friends' });
      const since = row.friendsSince.toISOString();
      expect({ status: res.status, body: res.body }).toEqual({
        status: 200,
        body: { success: true, data: { username: other.username, since } },
      });
      expect(await listOf(me)).toEqual({ friends: [{ username: other.username, since }], received: [], sent: [] });
      expect(await listOf(other)).toEqual({ friends: [{ username: me.username, since }], received: [], sent: [] });
      expect(await noticesOf(other)).toEqual([{ type: 'friendAccepted', payload: { username: me.username } }]);
      expect(await noticesOf(me)).toEqual([]);
    },
  );

  it.each(['pending', 'declined', 'withdrawn'])(
    'asking again within 30 days is refused with the same date while your request is %s',
    async status => {
      const [me, other] = await two();
      await placeRow(me, other, status, daysAgo(5));
      const before = await rowOf(me, other);
      expectAskWait(await ask(me, other), before.requestedAt);
      expectAskWait(await ask(me, other), before.requestedAt);
      expect(await rowOf(me, other)).toEqual(before);
      expect(await noticesOf(other)).toEqual([]);
    },
  );

  it('someone who took their own request back can be asked: it is your request now', async () => {
    const [me, other] = await two();
    await placeRow(other, me, 'withdrawn', daysAgo(2));
    expect((await ask(me, other)).status).toBe(200);
    expect(await rowOf(me, other)).toMatchObject({ requestedById: me.id, status: 'pending', friendsSince: null });
    expect((await listOf(me)).sent.map(entry => entry.username)).toEqual([other.username]);
  });

  it.each([
    ['yours', 'pending'],
    ['yours', 'declined'],
    ['yours', 'withdrawn'],
    ['theirs', 'pending'],
    ['theirs', 'declined'],
  ])('a request of %s that was %s and is over 30 days old counts for nothing', async (whose, status) => {
    const [me, other] = await two();
    await placeRow(...(whose === 'yours' ? [me, other] : [other, me]), status, lapsed());
    expect(await listOf(me)).toEqual({ friends: [], received: [], sent: [] });
    expect((await ask(me, other)).status).toBe(200);
    const row = await rowOf(me, other);
    expect(row).toMatchObject({ requestedById: me.id, status: 'pending', friendsSince: null });
    expect(Date.now() - row.requestedAt.getTime()).toBeLessThan(60_000);
    expect(await noticesOf(other)).toEqual([{ type: 'friendRequest', payload: { username: me.username } }]);
  });

  it('a friend cannot be asked again, however old the friendship', async () => {
    const [me, other] = await two();
    await placeRow(me, other, 'friends', daysAgo(400));
    expectRefusal(await ask(me, other), 'friendAlready');
    expectRefusal(await ask(other, me), 'friendAlready');
    expect((await listOf(me)).friends).toHaveLength(1);
  });
});

describe('answering, withdrawing and removing', () => {
  it('accept: friends on both lists, and the asker gets the notice', async () => {
    const [asker, asked] = await two();
    await placeRow(asker, asked, 'pending', daysAgo(1));
    const res = await accept(asked, asker);
    const since = (await rowOf(asker, asked)).friendsSince.toISOString();
    expect({ status: res.status, body: res.body }).toEqual({
      status: 200,
      body: { success: true, data: { username: asker.username, since } },
    });
    expect((await listOf(asker)).friends).toEqual([{ username: asked.username, since }]);
    expect((await listOf(asked)).friends).toEqual([{ username: asker.username, since }]);
    expect(await noticesOf(asker)).toEqual([{ type: 'friendAccepted', payload: { username: asked.username } }]);
    expect(await noticesOf(asked)).toEqual([]);
    expectRefusal(await accept(asked, asker), 'friendAlready');
  });

  it('decline: the request leaves the list of the player asked, and nobody gets a notice', async () => {
    const [asker, asked] = await two();
    await placeRow(asker, asked, 'pending');
    const res = await decline(asked, asker);
    expect({ status: res.status, body: res.body }).toEqual({
      status: 200,
      body: { success: true, data: { username: asker.username } },
    });
    expect(await listOf(asked)).toEqual({ friends: [], received: [], sent: [] });
    expect(await noticesOf(asker)).toEqual([]);
    expect(await noticesOf(asked)).toEqual([]);
  });

  it('withdraw: the request leaves both lists', async () => {
    const [asker, asked] = await two();
    await placeRow(asker, asked, 'pending');
    const res = await withdraw(asker, asked);
    expect({ status: res.status, body: res.body }).toEqual({
      status: 200,
      body: { success: true, data: { username: asked.username } },
    });
    expect(await listOf(asker)).toEqual({ friends: [], received: [], sent: [] });
    expect(await listOf(asked)).toEqual({ friends: [], received: [], sent: [] });
    expect(await noticesOf(asked)).toEqual([]);
  });

  it.each(['asker', 'asked'])(
    'remove, by the one who was the %s: gone for both, untold, and either may ask again',
    async who => {
      const [asker, asked] = await two();
      await placeRow(asker, asked, 'friends', daysAgo(3));
      const [me, other] = who === 'asker' ? [asker, asked] : [asked, asker];
      const res = await remove(me, other);
      expect({ status: res.status, body: res.body }).toEqual({
        status: 200,
        body: { success: true, data: { username: other.username } },
      });
      expect(await rowOf(me, other)).toBeNull();
      expect((await listOf(other)).friends).toEqual([]);
      expect(await noticesOf(other)).toEqual([]);
      expect((await ask(me, other)).status).toBe(200);
    },
  );

  it('removing someone who is not a friend answers the same and touches no request', async () => {
    const [me, other] = await two();
    await placeRow(other, me, 'pending');
    const before = await rowOf(me, other);
    expect((await remove(me, other)).body).toEqual({ success: true, data: { username: other.username } });
    expect(await rowOf(me, other)).toEqual(before);
  });

  const [accepting, declining, withdrawing] = [accept, decline, withdraw];
  it.each([
    ['accept', accepting, 'asked', 'declined'],
    ['accept', accepting, 'asked', 'withdrawn'],
    ['accept', accepting, 'asked', 'lapsed'],
    ['accept', accepting, 'asked', 'none'],
    ['accept', accepting, 'asker', 'pending'],
    ['decline', declining, 'asked', 'declined'],
    ['decline', declining, 'asked', 'withdrawn'],
    ['decline', declining, 'asked', 'lapsed'],
    ['decline', declining, 'asked', 'none'],
    ['decline', declining, 'asked', 'friends'],
    ['decline', declining, 'asker', 'pending'],
    ['withdraw', withdrawing, 'asker', 'withdrawn'],
    ['withdraw', withdrawing, 'asker', 'lapsed'],
    ['withdraw', withdrawing, 'asker', 'none'],
    ['withdraw', withdrawing, 'asker', 'friends'],
    ['withdraw', withdrawing, 'asked', 'pending'],
  ])('%s: refused (%#) for the %s of a request that is %s', async (_name, action, who, status) => {
    const [asker, asked] = await two();
    if (status !== 'none') {
      const at = status === 'lapsed' ? lapsed() : new Date();
      await placeRow(asker, asked, status === 'lapsed' ? 'pending' : status, at);
    }
    const before = await rowOf(asker, asked);
    const [me, other] = who === 'asker' ? [asker, asked] : [asked, asker];
    expectRefusal(await action(me, other), 'friendRequestGone');
    expect(await rowOf(asker, asked)).toEqual(before);
  });
});

describe('finding the player', () => {
  const actions = Object.entries({ ask, accept, decline, withdraw, remove });

  it.each(actions)('%s: no such player, a name too long, blank or unsavable, and yourself', async (_name, action) => {
    const me = await f.player();
    for (const username of ['frRulesNobody', 'x'.repeat(101), ' ', '\u0000', `${me.username}\u0000`]) {
      expectRefusal(await action(me, { username }), 'friendPlayer');
    }
    expectRefusal(await action(me, me), 'friendSelf');
  });

  it('of two names that differ only in capitals, the one written is asked', async () => {
    const me = await f.player();
    const name = `Moonrider${Date.now()}`;
    const upper = await f.player({ username: name });
    const lower = await f.player({ username: name.toLowerCase() });
    expect((await ask(me, lower)).status).toBe(200);
    expect(await rowOf(me, lower)).toMatchObject({ status: 'pending' });
    expect(await rowOf(me, upper)).toBeNull();
    expectRefusal(await ask(me, { username: name.toUpperCase() }), 'friendPlayer');
  });
});

describe('the 30 days are Eastern days', () => {
  // Asked at 3 PM Eastern; the clocks change on March 8 and on November 1, 2026.
  it.each([
    ['in summer', '2026-06-03T19:00:00Z', '2026-07-03T04:00:00Z'],
    ['when the clocks go forward', '2026-03-05T20:00:00Z', '2026-04-04T04:00:00Z'],
    ['when the clocks go back', '2026-10-28T19:00:00Z', '2026-11-27T05:00:00Z'],
    ['late in the evening, when it is tomorrow in UTC', '2026-06-04T03:30:00Z', '2026-07-03T04:00:00Z'],
  ])('%s: refused to the last moment of day 29, free from midnight of day 30', async (_label, asked, free) => {
    const [me, other] = await two();
    const midnight = new Date(free);
    const justBefore = new Date(midnight.getTime() - 1);
    await askToBeFriends(me.id, other.username, new Date(asked));

    await expect(askToBeFriends(me.id, other.username, justBefore)).rejects.toMatchObject({
      code: 'friendAskWait',
      canAskAt: midnight,
    });
    expect((await friendListsOf(me.id, justBefore)).sent).toHaveLength(1);
    expect((await friendListsOf(other.id, justBefore)).received).toHaveLength(1);

    expect((await friendListsOf(me.id, midnight)).sent).toEqual([]);
    expect((await friendListsOf(other.id, midnight)).received).toEqual([]);
    expect(await askToBeFriends(me.id, other.username, midnight)).toEqual({
      username: other.username,
      askedAt: midnight,
    });
  });

  it('a request stops counting toward the 20 at the same midnight', async () => {
    const [me, other] = await two();
    const midnight = new Date('2026-07-03T04:00:00Z');
    await f.fill(me, 20, 'pending', new Date('2026-06-03T19:00:00Z'));
    await expect(askToBeFriends(me.id, other.username, new Date(midnight.getTime() - 1))).rejects.toMatchObject({
      code: 'friendAsksFull',
    });
    await expect(askToBeFriends(me.id, other.username, midnight)).resolves.toMatchObject({ askedAt: midnight });
  });
});

describe('20 requests waiting', () => {
  it('waiting and declined ones count; withdrawn, lapsed and received ones do not', async () => {
    const [me, first, second] = [...(await two()), await f.player()];
    await f.fill(me, 9, 'pending');
    await f.fill(me, 10, 'declined');
    await f.fill(me, 3, 'withdrawn');
    await f.fill(me, 3, 'pending', lapsed());
    await f.fill(me, 3, 'friends');
    await placeRow(await f.player(), me, 'pending');
    expect((await ask(me, first)).status).toBe(200);
    expectRefusal(await ask(me, second), 'friendAsksFull');
    expect(await rowOf(me, second)).toBeNull();
    expect(await noticesOf(second)).toEqual([]);

    expect((await withdraw(me, first)).status).toBe(200);
    expect((await ask(me, second)).status).toBe(200);
  });

  it('do not stop you from completing a pair', async () => {
    const [me, other] = await two();
    await f.fill(me, 20, 'pending');
    await placeRow(other, me, 'pending');
    expect((await ask(me, other)).status).toBe(200);
    expect(await rowOf(me, other)).toMatchObject({ status: 'friends' });
  });
});

describe('100 friends', () => {
  it.each([
    ['accept', accept],
    ['ask', ask],
  ])('%s: the hundredth is taken, the next refused whoever is full', async (_name, action) => {
    const [full, tenth, late] = [...(await two()), await f.player()];
    await f.fill(full, 99, 'friends');
    await placeRow(tenth, full, 'pending');
    await placeRow(late, full, 'pending');
    await placeRow(full, await f.player(), 'pending');
    expect((await action(full, tenth)).status).toBe(200);

    const before = await rowOf(full, late);
    expectRefusal(await action(full, late), 'friendListFull');
    expect(await rowOf(full, late)).toEqual(before);

    const askedByFull = await f.player();
    await placeRow(full, askedByFull, 'pending');
    expectRefusal(await action(askedByFull, full), 'friendOtherListFull');
    expect(await noticesOf(full)).toEqual([]);
    expect(
      await prisma.friendship.count({
        where: { status: 'friends', OR: [{ playerAId: full.id }, { playerBId: full.id }] },
      }),
    ).toBe(100);
  });
});

describe('the lists', () => {
  it('friends by name whatever the capitals; requests with the newest first', async () => {
    const me = await f.player();
    const tail = Date.now();
    const [ash, Bay, cob] = [
      await f.player({ username: `ash${tail}` }),
      await f.player({ username: `Bay${tail}` }),
      await f.player({ username: `cob${tail}` }),
    ];
    await placeRow(me, cob, 'friends', daysAgo(1));
    await placeRow(Bay, me, 'friends', daysAgo(2));
    await placeRow(me, ash, 'friends', daysAgo(3));
    const [old, fresh] = await two();
    await placeRow(me, fresh, 'pending', daysAgo(1));
    await placeRow(me, old, 'pending', daysAgo(9));
    const lists = await listOf(me);
    expect(lists.friends.map(friend => friend.username)).toEqual([ash, Bay, cob].map(player => player.username));
    expect(lists.sent.map(entry => entry.username)).toEqual([fresh.username, old.username]);
  });

  it('the newest 50 requests received', async () => {
    const me = await f.player();
    const crowd = await f.crowd(52);
    const start = Date.now() - 60_000;
    for (const [index, asker] of crowd.entries()) {
      await placeRow(asker, me, 'pending', new Date(start + index));
    }
    const { received } = await listOf(me);
    expect(received.map(entry => entry.username)).toEqual(
      crowd
        .slice(2)
        .reverse()
        .map(asker => asker.username),
    );
  });
});
