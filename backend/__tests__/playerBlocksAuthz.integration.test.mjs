/**
 * Players block and mute other players: real HTTP, real DB, real event bus
 * (Equoria-10fyr, owner ruling BF-09B-10). Security gate: file-name token `Authz`.
 *
 * Rules pinned here:
 *  - a player mutes or blocks another player, changes one to the other, lists and
 *    clears them; never themself, a steward, or a player who does not exist, and a
 *    steward does not block or mute;
 *  - a mute or block hides that author's forum threads and posts from the player who
 *    made it, and from nobody else; the thread's author hears nothing of their reply;
 *  - nobody learns who muted them, and the blocker's list stays their own;
 *  - staff see the forum whole and reach every player, whatever rows exist.
 *
 * Equoria-sj8f3, Stacey's answers of 2026-12-07 (Q-DESK-488..495), which replace the
 * 10fyr defaults these tests first pinned:
 *  - 488 B: a blocked player who writes to the blocker is refused with "This player
 *    isn't taking your messages." and nothing is saved (was: saved withheld, shown as
 *    sent);
 *  - 490 B: a block works both ways: the blocked player stops seeing the blocker's
 *    threads and posts too, and can't reply in their threads (was: unchanged for them);
 *  - 491 A+: earlier messages stay readable and reportable on both sides, but neither
 *    side can reply;
 *  - 492 A: a message a block withheld stays undelivered after an unblock;
 *  - 493 A: stewards are never blocked or muted, either way round;
 *  - 495 B: a direct link to a thread whose writer the viewer muted or blocked answers
 *    only that it is hidden (was: its title and author with no posts).
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { subscribeUserEvents } from '../services/eventBus.mjs';
import {
  ORIGIN,
  cookiesFor,
  createUserFactory,
  get,
  post,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from '../modules/staff/__tests__/helpers/staffFixtures.mjs';

const blocks = '/api/v1/player-blocks';
const forum = '/api/v1/forum';
const messages = '/api/v1/messages';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('playersafety');

beforeAll(() => {
  const scope = () => ({ in: createdUserIds });
  // Direct messages do not cascade from users; reports and blocks do.
  cleanup.add(
    () =>
      prisma.directMessage.deleteMany({
        where: { OR: [{ senderId: scope() }, { recipientId: scope() }] },
      }),
    'direct messages',
  );
  cleanup.add(() => prisma.forumThread.deleteMany({ where: { authorId: scope() } }), 'threads');
  cleanup.add(() => prisma.forumPost.deleteMany({ where: { authorId: scope() } }), 'posts');
  cleanup.add(() => prisma.playerBlock.deleteMany({ where: { blockerId: scope() } }), 'blocks');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');
});

afterAll(() => cleanup.run(), 60_000);
beforeEach(() => startEmailCapture());
afterEach(() => stopEmailCapture());

const verbs = {
  put: url => request(app).put(url),
  patch: url => request(app).patch(url),
  delete: url => request(app).delete(url),
};

/** PUT, PATCH or DELETE through the real CSRF flow. */
async function send(method, url, user, body = {}) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: cookiesFor(user) });
  return verbs[method](url)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const setBlock = (player, target, kind) => send('put', `${blocks}/${target.id}`, player, { kind });
const clearBlock = (player, target) => send('delete', `${blocks}/${target.id}`, player);
const listBlocks = async player => {
  const res = await get(blocks, player);
  expect(res.status).toBe(200);
  return res.body.data.players;
};

// Far-future activity keeps these threads at the front of the list, after any pins.
const frontOfList = new Date('2099-01-01T00:00:00Z');

/** A published thread with its opening post by `author`. */
async function threadBy(author) {
  return prisma.forumThread.create({
    data: {
      section: 'general',
      title: `TestFixture-playersafety-${uid()}`,
      authorId: author.id,
      lastActivityAt: frontOfList,
      posts: { create: [{ authorId: author.id, content: 'Opening words' }] },
    },
  });
}

const replyBy = (author, thread, content = 'A reply') =>
  prisma.forumPost.create({ data: { threadId: thread.id, authorId: author.id, content } });

const threadIdsSeenBy = async viewer => {
  const res = await get(`${forum}/threads?limit=100`, viewer);
  expect(res.status).toBe(200);
  return res.body.data.threads.map(t => t.id);
};

const threadSeenBy = async (viewer, thread) => {
  const res = await get(`${forum}/threads/${thread.id}`, viewer);
  expect(res.status).toBe(200);
  return res.body.data;
};

const dm = (from, to, subject = 'Hello') =>
  post(messages, from, { recipientId: to.id, subject, content: `${subject} there` });

const inboxIds = async player => {
  const res = await get(`${messages}/inbox?limit=100`, player);
  expect(res.status).toBe(200);
  return res.body.data.messages.map(m => m.id);
};

const unreadCount = async player => (await get(`${messages}/unread-count`, player)).body.data.count;

/** Collect the event-bus events a user would receive on their stream. */
function listenTo(user) {
  const seen = [];
  const stop = subscribeUserEvents(user.id, event => seen.push(event));
  return { seen, stop };
}

describe('A player blocks or mutes another player', () => {
  it('mutes, then blocks, lists them, then clears them, one entry per player', async () => {
    const player = await makeUser('user');
    const other = await makeUser('user');

    const muted = await setBlock(player, other, 'mute');
    expect(muted.status).toBe(200);
    expect(muted.body.data).toEqual({ userId: other.id, kind: 'mute' });
    expect(await listBlocks(player)).toEqual([
      expect.objectContaining({ userId: other.id, username: other.username, kind: 'mute' }),
    ]);

    expect((await setBlock(player, other, 'block')).status).toBe(200);
    const listed = await listBlocks(player);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ userId: other.id, kind: 'block' });
    expect(await prisma.playerBlock.count({ where: { blockerId: player.id } })).toBe(1);

    const cleared = await clearBlock(player, other);
    expect(cleared.status).toBe(200);
    expect(cleared.body.data).toEqual({ userId: other.id, kind: null });
    expect(await listBlocks(player)).toEqual([]);
    // Clearing again is harmless.
    expect((await clearBlock(player, other)).status).toBe(200);
  });

  it('refuses themself, an unknown player, an unknown kind and a steward; writes nothing', async () => {
    const player = await makeUser('user');
    const other = await makeUser('user');
    const steward = await makeUser('moderator');

    const self = await setBlock(player, player, 'block');
    const missing = await send('put', `${blocks}/no-such-player-${uid()}`, player, { kind: 'mute' });
    const oddKind = await setBlock(player, other, 'ignore');
    const noKind = await send('put', `${blocks}/${other.id}`, player, {});
    const stewardTarget = await setBlock(player, steward, 'mute');

    expect([self.status, missing.status, oddKind.status, noKind.status, stewardTarget.status]).toEqual([
      400, 404, 400, 400, 400,
    ]);
    expect([self.body.code, missing.body.code, oddKind.body.code, stewardTarget.body.code]).toEqual([
      'playerBlockSelf',
      'playerBlockPlayer',
      'playerBlockKind',
      'playerBlockStaff',
    ]);
    expect(await prisma.playerBlock.count({ where: { blockerId: player.id } })).toBe(0);
  });

  it('a steward does not block or mute', async () => {
    const steward = await makeUser('moderator');
    const player = await makeUser('user');
    const res = await setBlock(steward, player, 'block');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('playerBlockStaffActor');
    expect(await prisma.playerBlock.count({ where: { blockerId: steward.id } })).toBe(0);
  });

  it("a player's list is their own: the blocked player never sees the block", async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    await setBlock(blocker, blocked, 'block');
    expect(await listBlocks(blocked)).toEqual([]);
    const theirs = await get(blocks, blocked);
    expect(JSON.stringify(theirs.body)).not.toContain(blocker.id);
  });
});

describe('The forum hides a muted or blocked author from that player only', () => {
  it.each(['mute', 'block'])('a %s hides their threads and posts from the player alone', async kind => {
    const viewer = await makeUser('user');
    const reader = await makeUser('user');
    const hidden = await makeUser('user');
    const host = await makeUser('user');

    const theirThread = await threadBy(hidden);
    const hostThread = await threadBy(host);
    const theirReply = await replyBy(hidden, hostThread, 'Unkind words');
    const hostReply = await replyBy(host, hostThread, 'Kind words');
    expect((await setBlock(viewer, hidden, kind)).status).toBe(200);

    const viewerList = await threadIdsSeenBy(viewer);
    expect(viewerList).not.toContain(theirThread.id);
    expect(viewerList).toContain(hostThread.id);
    expect(await threadIdsSeenBy(reader)).toEqual(expect.arrayContaining([theirThread.id, hostThread.id]));

    const viewerThread = await threadSeenBy(viewer, hostThread);
    const viewerPostIds = viewerThread.posts.map(p => p.id);
    expect(viewerPostIds).toContain(hostReply.id);
    expect(viewerPostIds).not.toContain(theirReply.id);
    expect(viewerThread.hiddenPostCount).toBe(1);

    const readerThread = await threadSeenBy(reader, hostThread);
    expect(readerThread.posts.map(p => p.id)).toEqual(expect.arrayContaining([hostReply.id, theirReply.id]));
    expect(readerThread.hiddenPostCount).toBe(0);

    // Their own thread opened directly (Q-DESK-495 B, was: title and author with no
    // posts): the viewer is told only that it is hidden, nothing of what it holds.
    const directRes = await get(`${forum}/threads/${theirThread.id}`, viewer);
    expect(directRes.status).toBe(200);
    expect(directRes.body.data).toEqual({ threadHidden: true });
    expect(JSON.stringify(directRes.body)).not.toContain(theirThread.title);
    expect(JSON.stringify(directRes.body)).not.toContain(hidden.username);

    // Clearing brings everything back.
    await clearBlock(viewer, hidden);
    expect(await threadIdsSeenBy(viewer)).toContain(theirThread.id);
    expect((await threadSeenBy(viewer, hostThread)).posts.map(p => p.id)).toContain(theirReply.id);
  });

  // Q-DESK-490 B (was: "the blocked player's forum is unchanged and they may still
  // reply"): a block works both ways.
  it("a block works both ways: the blocked player stops seeing the blocker's threads and posts", async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    const reader = await makeUser('user');
    const host = await makeUser('user');
    const blockerThread = await threadBy(blocker);
    const hostThread = await threadBy(host);
    const blockerReply = await replyBy(blocker, hostThread, 'Words from the blocker');
    await setBlock(blocker, blocked, 'block');

    const blockedList = await threadIdsSeenBy(blocked);
    expect(blockedList).not.toContain(blockerThread.id);
    expect(blockedList).toContain(hostThread.id);
    const inHost = await threadSeenBy(blocked, hostThread);
    expect(inHost.posts.map(p => p.id)).not.toContain(blockerReply.id);
    // The blocked player did not choose this, so nothing says "you muted or blocked".
    expect(inHost.hiddenPostCount).toBe(0);

    // A direct link to the blocker's thread answers like a missing thread.
    const missing = await get(`${forum}/threads/${2_000_000_000}`, blocked);
    const direct = await get(`${forum}/threads/${blockerThread.id}`, blocked);
    expect(direct.status).toBe(404);
    expect(direct.body).toEqual(missing.body);

    // Everyone else still sees the blocker as before.
    expect(await threadIdsSeenBy(reader)).toContain(blockerThread.id);
    expect((await threadSeenBy(reader, hostThread)).posts.map(p => p.id)).toContain(blockerReply.id);

    // The blocker's list stays their own.
    expect(await listBlocks(blocked)).toEqual([]);

    // Unblocking brings it back for the blocked player too.
    await clearBlock(blocker, blocked);
    expect(await threadIdsSeenBy(blocked)).toContain(blockerThread.id);
  });

  it('neither side can reply in a thread hidden from them, and the view is not counted', async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    const muter = await makeUser('user');
    const muted = await makeUser('user');
    const blockerThread = await threadBy(blocker);
    const blockedThread = await threadBy(blocked);
    const mutedThread = await threadBy(muted);
    await setBlock(blocker, blocked, 'block');
    await setBlock(muter, muted, 'mute');

    const attempts = [
      [blocked, blockerThread],
      [blocker, blockedThread],
      [muter, mutedThread],
    ];
    for (const [player, thread] of attempts) {
      const reply = await post(`${forum}/threads/${thread.id}/posts`, player, { content: 'Hello' });
      expect(reply.status).toBe(404);
      const view = await post(`${forum}/threads/${thread.id}/view`, player, {});
      expect(view.status).toBe(404);
    }
    expect(
      await prisma.forumPost.count({
        where: { threadId: { in: [blockerThread.id, blockedThread.id, mutedThread.id] } },
      }),
    ).toBe(3);
    const views = await prisma.forumThread.findMany({
      where: { id: { in: [blockerThread.id, blockedThread.id, mutedThread.id] } },
      select: { viewCount: true },
    });
    expect(views.map(v => v.viewCount)).toEqual([0, 0, 0]);

    // A mute is one-way: the muted player still sees and answers the muter's threads.
    const muterThread = await threadBy(muter);
    expect(await threadIdsSeenBy(muted)).toContain(muterThread.id);
    expect((await post(`${forum}/threads/${muterThread.id}/posts`, muted, { content: 'Hi' })).status).toBe(201);
  });

  it("the thread's author hears nothing of a reply by a player they muted", async () => {
    const author = await makeUser('user');
    const muted = await makeUser('user');
    const friend = await makeUser('user');
    const thread = await threadBy(author);
    await setBlock(author, muted, 'mute');

    const ear = listenTo(author);
    try {
      expect((await post(`${forum}/threads/${thread.id}/posts`, muted, { content: 'Ahem' })).status).toBe(201);
      expect((await post(`${forum}/threads/${thread.id}/posts`, friend, { content: 'Hello' })).status).toBe(201);
    } finally {
      ear.stop();
    }
    const repliers = ear.seen.filter(e => e.type === 'forumReply').map(e => e.payload.replierId);
    expect(repliers).toEqual([friend.id]);
  });
});

describe("The Community hub's news of new threads hides a muted or blocked author", () => {
  const activity = '/api/v1/users/community/activity';

  /** A thread newer than any real one, so it leads the hub's short list of new threads. */
  const newestThreadBy = author =>
    prisma.forumThread.create({
      data: {
        section: 'general',
        title: `TestFixture-playersafety-${uid()}`,
        authorId: author.id,
        createdAt: frontOfList,
        lastActivityAt: frontOfList,
        posts: { create: [{ authorId: author.id, content: 'Opening words' }] },
      },
    });

  const threadIdsInActivityOf = async viewer => {
    const res = await get(activity, viewer);
    expect(res.status).toBe(200);
    return res.body.data.filter(item => item.type === 'forumPost').map(item => item.metadata.threadId);
  };

  it.each(['mute', 'block'])("a %s keeps their new thread out of that player's hub alone", async kind => {
    const viewer = await makeUser('user');
    const reader = await makeUser('user');
    const hidden = await makeUser('user');
    const theirThread = await newestThreadBy(hidden);
    expect((await setBlock(viewer, hidden, kind)).status).toBe(200);

    const viewerRes = await get(activity, viewer);
    expect(viewerRes.status).toBe(200);
    expect(viewerRes.body.data.map(item => item.metadata?.threadId)).not.toContain(theirThread.id);
    expect(JSON.stringify(viewerRes.body)).not.toContain(theirThread.title);
    expect(await threadIdsInActivityOf(reader)).toContain(theirThread.id);

    // Clearing brings it back.
    await clearBlock(viewer, hidden);
    expect(await threadIdsInActivityOf(viewer)).toContain(theirThread.id);
  });

  it("a block keeps the blocker's new thread out of the blocked player's hub too (Q-DESK-490 B)", async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    const theirThread = await newestThreadBy(blocker);
    expect((await setBlock(blocker, blocked, 'block')).status).toBe(200);

    const blockedRes = await get(activity, blocked);
    expect(blockedRes.status).toBe(200);
    expect(JSON.stringify(blockedRes.body)).not.toContain(theirThread.title);
  });

  it("a steward's hub shows every new thread, even with a block row from before their promotion", async () => {
    const steward = await makeUser('moderator');
    const player = await makeUser('user');
    const thread = await newestThreadBy(player);
    await prisma.playerBlock.create({
      data: { blockerId: steward.id, blockedId: player.id, kind: 'block' },
    });

    expect(await threadIdsInActivityOf(steward)).toContain(thread.id);
  });
});

describe('Direct messages and blocks', () => {
  // Q-DESK-488 B (was: the message looked sent to them and was saved withheld).
  it("a blocked player who writes to the blocker is told the blocker isn't taking their messages", async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    await setBlock(blocker, blocked, 'block');
    const unreadBefore = await unreadCount(blocker);

    const ear = listenTo(blocker);
    let sent;
    try {
      sent = await dm(blocked, blocker, 'Are you there');
    } finally {
      ear.stop();
    }
    expect(sent.status).toBe(403);
    expect(sent.body).toEqual({
      success: false,
      code: 'messageBlockedByRecipient',
      message: "This player isn't taking your messages.",
    });
    // Nothing is saved, so nothing can arrive later; the blocker hears nothing.
    expect(await prisma.directMessage.count({ where: { senderId: blocked.id } })).toBe(0);
    expect(await unreadCount(blocker)).toBe(unreadBefore);
    expect(ear.seen.filter(e => e.type === 'message')).toEqual([]);

    // After an unblock their messages arrive again.
    await clearBlock(blocker, blocked);
    const later = await dm(blocked, blocker, 'Second try');
    expect(later.status).toBe(201);
    expect(await inboxIds(blocker)).toContain(later.body.data.message.id);
  });

  // Q-DESK-492 A: a message an earlier build saved withheld during a block stays
  // undelivered after the unblock.
  it('a message withheld during a block stays undelivered after an unblock', async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    await setBlock(blocker, blocked, 'block');
    const withheld = await prisma.directMessage.create({
      data: {
        senderId: blocked.id,
        recipientId: blocker.id,
        subject: 'Held back',
        content: 'Sent during the block',
        withheldFromRecipient: true,
      },
    });
    await clearBlock(blocker, blocked);

    expect(await inboxIds(blocker)).not.toContain(withheld.id);
    expect(await unreadCount(blocker)).toBe(0);
    expect((await get(`${messages}/conversations-count`, blocker)).body.data.count).toBe(0);
    expect((await get(`${messages}/${withheld.id}`, blocker)).status).toBe(404);
    expect((await send('patch', `${messages}/${withheld.id}/read`, blocker)).status).toBe(404);
    // The sender's copy carries no trace of the withholding.
    const detail = await get(`${messages}/${withheld.id}`, blocked);
    expect(detail.status).toBe(200);
    expect(JSON.stringify(detail.body)).not.toMatch(/withheld/i);
  });

  // Q-DESK-491 A+: earlier messages stay on both sides, but neither side can reply.
  it('earlier messages stay readable on both sides, and neither side can reply to them', async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    const fromBlocked = await dm(blocked, blocker, 'Rude words');
    const fromBlocker = await dm(blocker, blocked, 'Please stop');
    await setBlock(blocker, blocked, 'block');

    expect(await inboxIds(blocker)).toContain(fromBlocked.body.data.message.id);
    expect(await inboxIds(blocked)).toContain(fromBlocker.body.data.message.id);
    expect((await get(`${messages}/${fromBlocked.body.data.message.id}`, blocker)).status).toBe(200);
    expect((await get(`${messages}/${fromBlocker.body.data.message.id}`, blocked)).status).toBe(200);

    const replyFromBlocked = await dm(blocked, blocker, 'Re: Please stop');
    const replyFromBlocker = await dm(blocker, blocked, 'Re: Rude words');
    expect([replyFromBlocked.status, replyFromBlocker.status]).toEqual([403, 403]);
    expect(replyFromBlocked.body.code).toBe('messageBlockedByRecipient');
    expect(replyFromBlocker.body.code).toBe('messageRecipientBlocked');
    expect(
      await prisma.directMessage.count({
        where: { OR: [{ senderId: blocked.id }, { senderId: blocker.id }] },
      }),
    ).toBe(2);
  });

  it('the blocker cannot write to the player they blocked', async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    await setBlock(blocker, blocked, 'block');
    const res = await dm(blocker, blocked);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('messageRecipientBlocked');
    expect(await prisma.directMessage.count({ where: { senderId: blocker.id } })).toBe(0);
  });

  it('a mute stops no message', async () => {
    const muter = await makeUser('user');
    const muted = await makeUser('user');
    await setBlock(muter, muted, 'mute');
    const fromMuted = await dm(muted, muter);
    expect(fromMuted.status).toBe(201);
    expect(await inboxIds(muter)).toContain(fromMuted.body.data.message.id);
    expect((await dm(muter, muted)).status).toBe(201);
  });

  it('messages received before the block stay, so the blocker can still report them', async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    const before = await dm(blocked, blocker, 'Rude words');
    const id = before.body.data.message.id;
    await setBlock(blocker, blocked, 'block');

    expect(await inboxIds(blocker)).toContain(id);
    expect((await get(`${messages}/${id}`, blocker)).status).toBe(200);
    const report = await post(`${messages}/${id}/report`, blocker, { reason: 'rudeOrBullying' });
    expect(report.status).toBe(201);
  });
});

// Equoria-r3i5m: a post the reporter cannot see answers like a missing one, and a
// block or mute is one more way not to see a post.
describe('A post hidden from a player by a block or mute cannot be reported by them', () => {
  const reportPostAs = (player, postId) =>
    post(`${forum}/posts/${postId}/report`, player, { reason: 'rudeOrBullying' });
  const missingPost = 2_000_000_000;
  const reportsOn = postId => prisma.forumReport.count({ where: { postId } });

  it("the blocked player reporting the blocker's post is told it could not be found; nothing is filed", async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    const hostThread = await threadBy(await makeUser('user'));
    const blockerReply = await replyBy(blocker, hostThread, 'Words from the blocker');
    await setBlock(blocker, blocked, 'block');

    const missing = await reportPostAs(blocked, missingPost);
    expect(missing.status).toBe(404);
    const res = await reportPostAs(blocked, blockerReply.id);
    expect(res.status).toBe(missing.status);
    expect(res.body).toEqual(missing.body);
    expect(await reportsOn(blockerReply.id)).toBe(0);
  });

  it("the blocker reporting the blocked player's post is told it could not be found; nothing is filed", async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    const hostThread = await threadBy(await makeUser('user'));
    const blockedReply = await replyBy(blocked, hostThread, 'Words from the blocked player');
    await setBlock(blocker, blocked, 'block');

    const missing = await reportPostAs(blocker, missingPost);
    const res = await reportPostAs(blocker, blockedReply.id);
    expect(res.status).toBe(404);
    expect(res.body).toEqual(missing.body);
    expect(await reportsOn(blockedReply.id)).toBe(0);
  });

  it("another player can still report the blocker's post", async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    const reader = await makeUser('user');
    const hostThread = await threadBy(await makeUser('user'));
    const blockerReply = await replyBy(blocker, hostThread, 'Words from the blocker');
    await setBlock(blocker, blocked, 'block');

    const res = await reportPostAs(reader, blockerReply.id);
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ postId: blockerReply.id, reportedByMe: true });
    expect(await reportsOn(blockerReply.id)).toBe(1);
  });

  it("a post in the blocker's own thread is missing to the blocked player too, whoever wrote it", async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    const blockerThread = await threadBy(blocker);
    const otherReply = await replyBy(await makeUser('user'), blockerThread, 'Words from a third player');
    await setBlock(blocker, blocked, 'block');

    const missing = await reportPostAs(blocked, missingPost);
    const res = await reportPostAs(blocked, otherReply.id);
    expect(res.status).toBe(404);
    expect(res.body).toEqual(missing.body);
    expect(await reportsOn(otherReply.id)).toBe(0);
  });

  it("a mute hides the muted player's post from the muter alone, so only the muter cannot report it", async () => {
    const muter = await makeUser('user');
    const muted = await makeUser('user');
    const hostThread = await threadBy(await makeUser('user'));
    const mutedReply = await replyBy(muted, hostThread, 'Words from the muted player');
    const muterReply = await replyBy(muter, hostThread, 'Words from the muter');
    await setBlock(muter, muted, 'mute');

    const missing = await reportPostAs(muter, missingPost);
    const res = await reportPostAs(muter, mutedReply.id);
    expect(res.status).toBe(404);
    expect(res.body).toEqual(missing.body);
    expect(await reportsOn(mutedReply.id)).toBe(0);

    // A mute is one-way: the muted player still sees, and may report, the muter's post.
    expect((await reportPostAs(muted, muterReply.id)).status).toBe(201);
  });

  it("a steward reports a player's post even with a block row from before their promotion", async () => {
    const steward = await makeUser('moderator');
    const player = await makeUser('user');
    const hostThread = await threadBy(await makeUser('user'));
    const playerReply = await replyBy(player, hostThread, 'Words from a player');
    await prisma.playerBlock.create({
      data: { blockerId: player.id, blockedId: steward.id, kind: 'block' },
    });

    expect((await reportPostAs(steward, playerReply.id)).status).toBe(201);
  });
});

describe('Staff see everything and reach everyone', () => {
  it('a steward reads every post, even with a block row from before their promotion', async () => {
    const steward = await makeUser('moderator');
    const player = await makeUser('user');
    const thread = await threadBy(player);
    const reply = await replyBy(player, thread);
    // A row made while the steward was a player.
    await prisma.playerBlock.create({
      data: { blockerId: steward.id, blockedId: player.id, kind: 'block' },
    });

    expect(await threadIdsSeenBy(steward)).toContain(thread.id);
    const seen = await threadSeenBy(steward, thread);
    expect(seen.posts.map(p => p.id)).toContain(reply.id);
    expect(seen.hiddenPostCount).toBe(0);

    // A player's message to the steward is never withheld either.
    const help = await dm(player, steward, 'Need a hand');
    expect(help.status).toBe(201);
    expect(await inboxIds(steward)).toContain(help.body.data.message.id);
  });

  it("a steward's posts and messages reach a player who blocked them before their promotion", async () => {
    const player = await makeUser('user');
    const steward = await makeUser('moderator');
    const thread = await threadBy(steward);
    await prisma.playerBlock.create({
      data: { blockerId: player.id, blockedId: steward.id, kind: 'block' },
    });

    expect(await threadIdsSeenBy(player)).toContain(thread.id);
    expect((await threadSeenBy(player, thread)).posts).toHaveLength(1);
    const notice = await dm(steward, player, 'A note from the stewards');
    expect(notice.status).toBe(201);
    expect(await inboxIds(player)).toContain(notice.body.data.message.id);
  });

  // Q-DESK-490 B with 493 A: the two-way block never reaches a steward either.
  it("a steward's old block row hides nothing from the player on the other end", async () => {
    const steward = await makeUser('moderator');
    const player = await makeUser('user');
    const thread = await threadBy(steward);
    await prisma.playerBlock.create({
      data: { blockerId: steward.id, blockedId: player.id, kind: 'block' },
    });

    expect(await threadIdsSeenBy(player)).toContain(thread.id);
    expect((await threadSeenBy(player, thread)).posts).toHaveLength(1);
    expect((await post(`${forum}/threads/${thread.id}/posts`, player, { content: 'Thanks' })).status).toBe(201);
    const help = await dm(player, steward, 'A question');
    expect(help.status).toBe(201);
  });

  // 10fyr review-2 M-B: a reply's nudge follows each user's live role too.
  it("a thread's author hears a steward's reply, even with a block row from before the promotion", async () => {
    const author = await makeUser('user');
    const steward = await makeUser('moderator');
    const thread = await threadBy(author);
    await prisma.playerBlock.create({
      data: { blockerId: author.id, blockedId: steward.id, kind: 'block' },
    });

    const ear = listenTo(author);
    try {
      const reply = await post(`${forum}/threads/${thread.id}/posts`, steward, { content: 'Steward here' });
      expect(reply.status).toBe(201);
    } finally {
      ear.stop();
    }
    expect(ear.seen.filter(e => e.type === 'forumReply').map(e => e.payload.replierId)).toEqual([steward.id]);
  });

  // Equoria-z13w4 (10fyr review-2 M-B, the other way round): the thread's author is the
  // one promoted. A steward sees and hears everyone, so their old block row of the
  // replier no longer silences the reply's nudge.
  it("a thread's author promoted to steward hears a reply from a player they blocked before", async () => {
    const author = await makeUser('user');
    const player = await makeUser('user');
    const thread = await threadBy(author);
    await prisma.playerBlock.create({
      data: { blockerId: author.id, blockedId: player.id, kind: 'block' },
    });
    await prisma.user.update({ where: { id: author.id }, data: { role: 'moderator' } });

    const ear = listenTo(author);
    try {
      const reply = await post(`${forum}/threads/${thread.id}/posts`, player, { content: 'Thank you' });
      expect(reply.status).toBe(201);
    } finally {
      ear.stop();
    }
    expect(ear.seen.filter(e => e.type === 'forumReply').map(e => e.payload.replierId)).toEqual([player.id]);
  });

  it('a post or message says whether its writer is a steward (so no block is offered), never the role', async () => {
    const player = await makeUser('user');
    const steward = await makeUser('moderator');
    const other = await makeUser('user');
    const thread = await threadBy(other);
    const stewardReply = await replyBy(steward, thread, 'A word from the stewards');

    const posts = (await threadSeenBy(player, thread)).posts;
    const authorOf = postId => posts.find(p => p.id === postId).author;
    expect(authorOf(stewardReply.id)).toEqual({ id: steward.id, username: steward.username, isSteward: true });
    const opening = posts.find(p => p.id !== stewardReply.id);
    expect(opening.author).toEqual({ id: other.id, username: other.username, isSteward: false });

    const notice = await dm(steward, player, 'A note from the stewards');
    expect(notice.status).toBe(201);
    const opened = await get(`${messages}/${notice.body.data.message.id}`, player);
    expect(opened.status).toBe(200);
    expect(opened.body.data.message.sender).toEqual({
      id: steward.id,
      username: steward.username,
      isSteward: true,
    });
    expect(opened.body.data.message.recipient).toEqual({
      id: player.id,
      username: player.username,
      isSteward: false,
    });
    expect(JSON.stringify(opened.body)).not.toMatch(/"role"|moderator/);
  });
});
