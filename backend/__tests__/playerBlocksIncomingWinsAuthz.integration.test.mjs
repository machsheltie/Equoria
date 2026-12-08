/**
 * A block made against a player wins over that player's own mute or block of the
 * same person: real HTTP, real DB (Equoria-sj8f3, Codex REVISE at 8dcdf7ef0).
 * Security gate: file-name token `Authz`.
 *
 * Owner rulings pinned here:
 *  - Q-DESK-533 A (2026-12-08): a player opening a thread started by someone who
 *    blocked them sees "Thread not found", as built; nothing about the block.
 *  - Q-DESK-495 B: a thread whose writer the viewer muted or blocked answers only that
 *    it is hidden. That answer must not leak when the writer has also blocked the
 *    viewer: the viewer's earlier choice would reveal that the blocker's thread exists.
 *  - Q-DESK-488 B: a blocked player who writes is told "This player isn't taking your
 *    messages." When both players blocked each other, unblocking would not let the
 *    sender through, so that is what they are told, never to unblock.
 *  - Equoria-hs30i: the view counter's hour-long memory of a counted view never
 *    answers before the block check, so the 533 A answer holds there too.
 *
 * The rest of block and mute (one side only, stewards, unblock, reports) is pinned in
 * playerBlocksAuthz.integration.test.mjs.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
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
const noSuchThread = 2_000_000_000;

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('blockwins');

beforeAll(() => {
  const scope = () => ({ in: createdUserIds });
  // Direct messages do not cascade from users; blocks do.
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
  delete: url => request(app).delete(url),
};

/** PUT or DELETE through the real CSRF flow. */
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

// Far-future activity keeps these threads at the front of the list, after any pins.
const frontOfList = new Date('2099-01-01T00:00:00Z');

/** A published thread with its opening post by `author`. */
function threadBy(author) {
  return prisma.forumThread.create({
    data: {
      section: 'general',
      title: `TestFixture-blockwins-${uid()}`,
      authorId: author.id,
      lastActivityAt: frontOfList,
      posts: { create: [{ authorId: author.id, content: 'Opening words' }] },
    },
  });
}

const replyBy = (author, thread, content) =>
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

describe("The writer's block wins over the viewer's own mute or block of them", () => {
  it.each(['mute', 'block'])(
    'a writer who blocked the viewer stays missing to them after the viewer chose %s first',
    async kind => {
      const viewer = await makeUser('user');
      const writer = await makeUser('user');
      const host = await makeUser('user');
      const writerThread = await threadBy(writer);
      const hostThread = await threadBy(host);
      const writerReply = await replyBy(writer, hostThread, 'Words from the writer');
      expect((await setBlock(viewer, writer, kind)).status).toBe(200);
      expect((await setBlock(writer, viewer, 'block')).status).toBe(200);

      // The direct link answers exactly like a thread that does not exist.
      const missing = await get(`${forum}/threads/${noSuchThread}`, viewer);
      const direct = await get(`${forum}/threads/${writerThread.id}`, viewer);
      expect(missing.status).toBe(404);
      expect(direct.status).toBe(404);
      expect(direct.body).toEqual(missing.body);

      // The list, the posts and the "some posts are hidden" count say nothing either.
      expect(await threadIdsSeenBy(viewer)).not.toContain(writerThread.id);
      const inHost = await threadSeenBy(viewer, hostThread);
      expect(inHost.posts.map(p => p.id)).not.toContain(writerReply.id);
      expect(inHost.hiddenPostCount).toBe(0);

      // A reply answers like a reply to a missing thread, and saves nothing.
      const reply = await post(`${forum}/threads/${writerThread.id}/posts`, viewer, { content: 'Hello' });
      const replyToMissing = await post(`${forum}/threads/${noSuchThread}/posts`, viewer, { content: 'Hello' });
      expect(reply.status).toBe(404);
      expect(reply.body).toEqual(replyToMissing.body);
      expect(await prisma.forumPost.count({ where: { authorId: viewer.id } })).toBe(0);

      // Once the writer lifts their block, the viewer's own choice shows again.
      expect((await clearBlock(writer, viewer)).status).toBe(200);
      const after = await get(`${forum}/threads/${writerThread.id}`, viewer);
      expect(after.status).toBe(200);
      expect(after.body.data).toEqual({ threadHidden: true });
      expect((await threadSeenBy(viewer, hostThread)).hiddenPostCount).toBe(1);
    },
  );

  it("when both players blocked each other, the sender is told the other isn't taking their messages", async () => {
    const first = await makeUser('user');
    const second = await makeUser('user');
    expect((await setBlock(first, second, 'block')).status).toBe(200);
    expect((await setBlock(second, first, 'block')).status).toBe(200);

    const res = await post(messages, first, {
      recipientId: second.id,
      subject: 'Hello',
      content: 'Hello there',
    });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      success: false,
      code: 'messageBlockedByRecipient',
      message: "This player isn't taking your messages.",
    });
    expect(await prisma.directMessage.count({ where: { senderId: first.id } })).toBe(0);
  });
});

describe('The view counter answers after the block check (Equoria-hs30i)', () => {
  // Equoria-hs30i: the view counter remembers a counted view for an hour. That memory
  // must not answer before the block does, or a thread the viewer opened just before
  // its writer blocked them would answer differently from a missing one (Q-DESK-533 A).
  it('a thread the viewer opened answers like a missing one once its writer blocks them, within the remembered hour', async () => {
    const viewer = await makeUser('user');
    const writer = await makeUser('user');
    const writerThread = await threadBy(writer);
    const viewCountOf = async () =>
      (await prisma.forumThread.findUnique({ where: { id: writerThread.id }, select: { viewCount: true } })).viewCount;

    const firstView = await post(`${forum}/threads/${writerThread.id}/view`, viewer, {});
    expect(firstView.status).toBe(200);
    expect(await viewCountOf()).toBe(1);

    expect((await setBlock(writer, viewer, 'block')).status).toBe(200);

    const missing = await post(`${forum}/threads/${noSuchThread}/view`, viewer, {});
    const again = await post(`${forum}/threads/${writerThread.id}/view`, viewer, {});
    expect(missing.status).toBe(404);
    expect(again.status).toBe(404);
    expect(again.body).toEqual(missing.body);
    expect(await viewCountOf()).toBe(1);
  });

  it('a viewer nobody blocked is counted once an hour, as before', async () => {
    const viewer = await makeUser('user');
    const otherViewer = await makeUser('user');
    const writer = await makeUser('user');
    const writerThread = await threadBy(writer);
    const viewCountOf = async () =>
      (await prisma.forumThread.findUnique({ where: { id: writerThread.id }, select: { viewCount: true } })).viewCount;

    const first = await post(`${forum}/threads/${writerThread.id}/view`, viewer, {});
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ success: true });
    expect(await viewCountOf()).toBe(1);

    // The same viewer again within the hour: answered the same, not counted again.
    const again = await post(`${forum}/threads/${writerThread.id}/view`, viewer, {});
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ success: true });
    expect(await viewCountOf()).toBe(1);

    // Another viewer is counted.
    const other = await post(`${forum}/threads/${writerThread.id}/view`, otherViewer, {});
    expect(other.status).toBe(200);
    expect(await viewCountOf()).toBe(2);
  });
});
