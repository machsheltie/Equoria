/**
 * When a steward becomes a player again, an old block counts again (Equoria-korit.3, Equoria-x2tx5;
 * Q-DESK-490 B: a block works both ways, Q-DESK-493 A: a steward's old block is ignored). So a
 * friendship or a request made while it was ignored ends with the role change, as it does when a
 * player blocks another.
 *
 * Real HTTP, real sign-in and staff check-in, real database. The races hold a real row lock.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  accept,
  expectRefusal,
  friendFixtures,
  friendUrl,
  listOf,
  placeRow,
  prepare,
  rowOf,
} from '../../../__tests__/helpers/friendFixtures.mjs';
import {
  checkIn,
  get,
  post,
  preparePost,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
} from './helpers/staffFixtures.mjs';

const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
const nothing = { friends: [], received: [], sent: [] };
let f;
let owner;

beforeAll(async () => {
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  // The log keeps its actor (onDelete Restrict), so it goes before the owner.
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: owner.id } }), 'action log');
  f = friendFixtures('demoteFr', cleanup);
  owner = await f.makeUser('owner');
  startEmailCapture();
  owner.device = await checkIn(owner);
  stopEmailCapture();
}, 60_000);
beforeEach(() => startEmailCapture());
afterEach(() => {
  stopEmailCapture();
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});
afterAll(() => cleanup.run(), 60_000);

const roleUrl = user => `${staffApi}/roles/${user.id}`;
const reason = 'stepped away';
const setRole = (user, role) => post(roleUrl(user), owner, { role, reason }, owner.device);
const prepareDemotion = user => preparePost(roleUrl(user), owner, { role: 'user', reason }, owner.device);

async function demote(user) {
  const res = await setRole(user, 'user');
  expect({ status: res.status, role: res.body.role }).toEqual({ status: 200, role: 'user' });
}

const block = (blocker, blocked, kind = 'block') =>
  prisma.playerBlock.create({ data: { blockerId: blocker.id, blockedId: blocked.id, kind } });

const roleOf = async user => (await prisma.user.findUnique({ where: { id: user.id } })).role;

/** Who stands on a player's Friends board. */
async function boardOf(user) {
  const res = await get('/api/v1/leaderboards/boards/playerXp?scope=friends', user);
  expect(res.status).toBe(200);
  return res.body.data.entries.map(entry => entry.ownerId).sort();
}

const ids = (...users) => users.map(user => user.id).sort();
const holdUsers =
  (...users) =>
  tx =>
    tx.$queryRaw`SELECT id FROM "User" WHERE id = ANY (${ids(...users)}) FOR NO KEY UPDATE`;

describe('a steward who becomes a player again', () => {
  it.each(['steward', 'player'])(
    'an old block by the %s ends their friendship on every list and board at once; other friends stay',
    async blocker => {
      // The board shows only those with XP.
      const steward = await f.makeUser('moderator', { xp: 20 });
      const [player, other] = [await f.player({ xp: 30 }), await f.player({ xp: 10 })];
      await (blocker === 'steward' ? block(steward, player) : block(player, steward));
      await placeRow(player, steward, 'friends');
      await placeRow(steward, other, 'friends');
      expect(await boardOf(player)).toEqual(ids(player, steward));
      expect(await boardOf(steward)).toEqual(ids(steward, player, other));

      await demote(steward);

      expect(await rowOf(player, steward)).toBeNull();
      expect(await listOf(player)).toEqual(nothing);
      expect((await listOf(steward)).friends.map(friend => friend.username)).toEqual([other.username]);
      expect(await boardOf(player)).toEqual([]);
      expect(await boardOf(steward)).toEqual(ids(steward, other));
    },
  );

  it.each([
    ['the blocker', 'withdrawn'],
    ['the blocked player', 'declined'],
  ])('a waiting request by %s becomes %s, as a new block would make it', async (asker, status) => {
    const steward = await f.makeUser('moderator');
    const player = await f.player();
    await block(steward, player);
    await (asker === 'the blocker' ? placeRow(steward, player, 'pending') : placeRow(player, steward, 'pending'));

    await demote(steward);

    expect(await rowOf(steward, player)).toMatchObject({ status });
    expect((await listOf(steward)).received).toEqual([]);
    expect((await listOf(player)).received).toEqual([]);
  });

  it('a mute changes nothing', async () => {
    const steward = await f.makeUser('moderator');
    const [friend, asker] = [await f.player(), await f.player()];
    await block(steward, friend, 'mute');
    await block(asker, steward, 'mute');
    await placeRow(friend, steward, 'friends');
    await placeRow(asker, steward, 'pending');
    const before = [await rowOf(friend, steward), await rowOf(asker, steward)];

    await demote(steward);

    expect([await rowOf(friend, steward), await rowOf(asker, steward)]).toEqual(before);
  });

  it('a block with someone still on the staff stays ignored until they too are a player', async () => {
    const [first, second] = [await f.makeUser('moderator'), await f.makeUser('moderator')];
    await block(first, second);
    await placeRow(first, second, 'friends');
    const before = await rowOf(first, second);

    await demote(first);
    expect(await rowOf(first, second)).toEqual(before);
    await demote(second);
    expect(await rowOf(first, second)).toBeNull();
  });

  it('a moderator who becomes an admin keeps the friendship: the block is still ignored', async () => {
    const steward = await f.makeUser('moderator');
    const player = await f.player();
    await block(player, steward);
    await placeRow(player, steward, 'friends');
    const before = await rowOf(player, steward);
    expect((await setRole(steward, 'admin')).status).toBe(200);
    expect(await rowOf(player, steward)).toEqual(before);
  });
});

describe('at the same moment', () => {
  /** Sends `first`, then `second` once the first is held up, and lets both go once both wait. */
  async function inOrder(lock, first, second) {
    const barrier = await holdLock(barrierClient, lock);
    const sent = [];
    try {
      sent.push(Promise.resolve(first()));
      await barrier.waitForQueued(1);
      sent.push(Promise.resolve(second()));
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
    }
    return Promise.all(sent);
  }

  async function waitingRequest() {
    const steward = await f.makeUser('moderator');
    const player = await f.player();
    await block(steward, player);
    await placeRow(player, steward, 'pending');
    return { steward, player };
  }

  it('a yes that arrives during the role change is refused', async () => {
    const { steward, player } = await waitingRequest();
    const demotion = await prepareDemotion(steward);
    const yes = await prepare('post', friendUrl(player, 'accept'), steward);

    const [demoted, accepted] = await inOrder(holdUsers(steward), demotion, yes);

    expect(demoted.status).toBe(200);
    expectRefusal(accepted, 'friendRequestGone');
    expect(await rowOf(steward, player)).toMatchObject({ status: 'declined' });
  });

  it('a role change that arrives during a yes ends the new friendship', async () => {
    const { steward, player } = await waitingRequest();
    const demotion = await prepareDemotion(steward);
    const yes = await prepare('post', friendUrl(player, 'accept'), steward);
    const holdRequest = tx => tx.$queryRaw`SELECT id FROM friendships WHERE "requestedById" = ${player.id} FOR UPDATE`;

    const [accepted, demoted] = await inOrder(holdRequest, yes, demotion);

    expect(accepted.status).toBe(200);
    expect(demoted.status).toBe(200);
    expect(await rowOf(steward, player)).toBeNull();
  });

  it('two stewards with an old block who both become players are not friends', async () => {
    const [first, second] = [await f.makeUser('moderator'), await f.makeUser('moderator')];
    await block(first, second);
    await placeRow(first, second, 'friends');
    const demotions = [await prepareDemotion(first), await prepareDemotion(second)];

    const answers = await inOrder(holdUsers(first, second), ...demotions);

    expect(answers.map(res => res.status)).toEqual([200, 200]);
    expect(await rowOf(first, second)).toBeNull();
  });

  it('a role change that fails changes no friendship and no request', async () => {
    const { steward, player } = await waitingRequest();
    const friend = await f.player();
    await block(friend, steward);
    await placeRow(friend, steward, 'friends');
    const before = [await rowOf(steward, player), await rowOf(steward, friend)];
    const demotion = await prepareDemotion(steward);

    // Someone else makes them an admin while this one waits for the account.
    const barrier = await holdLock(barrierClient, tx =>
      tx.user.update({ where: { id: steward.id }, data: { role: 'admin' } }),
    );
    const sent = Promise.resolve(demotion());
    try {
      await barrier.waitForQueued(1);
    } finally {
      await barrier.release();
    }

    expect((await sent).status).toBe(409);
    expect(await roleOf(steward)).toBe('admin');
    expect([await rowOf(steward, player), await rowOf(steward, friend)]).toEqual(before);
    // Still staff, so the yes still counts.
    expect((await accept(steward, player)).status).toBe(200);
  });
});
