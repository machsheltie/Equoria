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
 *  - a blocked player's new direct messages to the blocker are withheld: sent as
 *    usual on their side, never received (inbox, counts, the message, the nudge),
 *    even after an unblock; messages received before the block stay;
 *  - the blocker cannot write to the player they blocked; a mute stops no message;
 *  - nobody learns who blocked or muted them: the blocked player's responses carry no
 *    trace of it;
 *  - staff see the forum whole and reach every player, whatever rows exist.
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

    // Their own thread opened directly: its posts are hidden from the viewer too.
    const direct = await threadSeenBy(viewer, theirThread);
    expect(direct.posts).toEqual([]);
    expect(direct.hiddenPostCount).toBe(1);

    // Clearing brings everything back.
    await clearBlock(viewer, hidden);
    expect(await threadIdsSeenBy(viewer)).toContain(theirThread.id);
    expect((await threadSeenBy(viewer, hostThread)).posts.map(p => p.id)).toContain(theirReply.id);
  });

  it("the blocked player's forum is unchanged and they may still reply", async () => {
    const blocker = await makeUser('user');
    const blocked = await makeUser('user');
    const thread = await threadBy(blocker);
    await setBlock(blocker, blocked, 'block');

    expect(await threadIdsSeenBy(blocked)).toContain(thread.id);
    const seen = await threadSeenBy(blocked, thread);
    expect(seen.posts).toHaveLength(1);
    expect(seen.hiddenPostCount).toBe(0);

    const reply = await post(`${forum}/threads/${thread.id}/posts`, blocked, { content: 'Hi' });
    expect(reply.status).toBe(201);
    expect(JSON.stringify(reply.body)).not.toMatch(/block|withheld|mute/i);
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
  it("a blocked player's new messages never reach the blocker, even after an unblock", async () => {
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
    // The sender sees an ordinary send.
    expect(sent.status).toBe(201);
    expect(sent.body.data.message).not.toHaveProperty('withheldFromRecipient');
    const id = sent.body.data.message.id;
    expect((await prisma.directMessage.findUnique({ where: { id } })).withheldFromRecipient).toBe(true);

    // The blocker receives nothing: no inbox row, count, message, read or nudge.
    expect(await inboxIds(blocker)).not.toContain(id);
    expect(await unreadCount(blocker)).toBe(unreadBefore);
    expect((await get(`${messages}/conversations-count`, blocker)).body.data.count).toBe(0);
    expect((await get(`${messages}/${id}`, blocker)).status).toBe(404);
    expect((await send('patch', `${messages}/${id}/read`, blocker)).status).toBe(404);
    expect(ear.seen.filter(e => e.type === 'message')).toEqual([]);

    // The sender's own boxes look ordinary and carry no trace of the block.
    const sentBox = await get(`${messages}/sent?limit=100`, blocked);
    const mine = sentBox.body.data.messages.find(m => m.id === id);
    expect(mine).toBeDefined();
    expect(mine).not.toHaveProperty('withheldFromRecipient');
    const detail = await get(`${messages}/${id}`, blocked);
    expect(detail.status).toBe(200);
    expect(detail.body.data.message).not.toHaveProperty('withheldFromRecipient');
    expect(JSON.stringify([sentBox.body, detail.body])).not.toMatch(/withheld/i);

    // Unblocking does not release it; a message after the unblock arrives.
    await clearBlock(blocker, blocked);
    expect(await inboxIds(blocker)).not.toContain(id);
    const later = await dm(blocked, blocker, 'Second try');
    expect(await inboxIds(blocker)).toContain(later.body.data.message.id);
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
