/**
 * A forum viewer who hides a writer is shown one "last active" time per thread, and
 * nothing that writer does moves it (Equoria-qvwlv review-1 F1/F2/F3; owner rulings
 * BF-09B-10 and Q-DESK-490 B, 2026-12-07).
 *
 * The stored `ForumThread.lastActivityAt` differs from the posts' own times as it does
 * in play: createPost sets it just after writing the post, a moderator's acceptance
 * sets it later, and a removal never lowers it. So the posts here are written, accepted
 * and removed through the real routes, never by a fixture that sets the stored time.
 * The list (order and times) and the thread page's own time are both checked.
 *
 * Real HTTP, real auth and staff check-in, the equoria_test database; nothing is mocked.
 * (Cross-module: forum reads and staff moderation, so it lives in backend/__tests__.)
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import {
  checkIn,
  createUserFactory,
  get,
  post,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from '../modules/staff/__tests__/helpers/staffFixtures.mjs';

const forum = '/api/v1/forum';
const staffApi = '/api/v1/staff';
const section = 'services';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('forumlastactive');

let mod;

beforeAll(async () => {
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => prisma.forumThread.deleteMany({ where: { authorId: scope() } }), 'threads');
  cleanup.add(() => prisma.forumPost.deleteMany({ where: { authorId: scope() } }), 'posts');
  cleanup.add(() => prisma.playerBlock.deleteMany({ where: { blockerId: scope() } }), 'blocks');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');

  startEmailCapture();
  try {
    const user = await makeUser('moderator');
    mod = { user, device: await checkIn(user) };
  } finally {
    stopEmailCapture();
  }
}, 120_000);

afterAll(() => cleanup.run(), 60_000);

const minutesAgo = minutes => new Date(Date.now() - minutes * 60_000);

/** A published thread by `host`, opened at `at`; its opening post and stored time alike. */
const pastThreadBy = (host, at) =>
  prisma.forumThread.create({
    data: {
      section,
      title: `TestFixture-forumlastactive-${uid()}`,
      authorId: host.id,
      createdAt: at,
      lastActivityAt: at,
      posts: { create: [{ authorId: host.id, content: 'Opening words', createdAt: at }] },
    },
  });

async function replyThroughRoute(writer, thread) {
  const res = await post(`${forum}/threads/${thread.id}/posts`, writer, { content: 'A reply' });
  expect(res.status).toBe(201);
  return res.body.data.post;
}

async function removeThroughRoute(postId) {
  const res = await post(`${staffApi}/forum/posts/${postId}/remove`, mod.user, { reason: 'Rude' }, mod.device);
  expect(res.status).toBe(200);
}

/** What `viewer` is shown for these threads: list order and times, then each page's time. */
async function seenBy(viewer, ...threads) {
  const res = await get(`${forum}/threads?section=${section}&limit=100`, viewer);
  expect(res.status).toBe(200);
  const ids = threads.map(t => t.id);
  const list = res.body.data.threads.filter(t => ids.includes(t.id)).map(t => [t.id, t.lastActivityAt]);
  const pages = [];
  for (const t of threads) {
    const page = await get(`${forum}/threads/${t.id}`, viewer);
    expect(page.status).toBe(200);
    pages.push(page.body.data.thread.lastActivityAt);
  }
  return { list, pages };
}

const viewerMutes = ({ viewer, hiddenWriter }) =>
  prisma.playerBlock.create({
    data: { blockerId: viewer.id, blockedId: hiddenWriter.id, kind: 'mute' },
  });
const viewerBlocks = ({ viewer, hiddenWriter }) =>
  prisma.playerBlock.create({
    data: { blockerId: viewer.id, blockedId: hiddenWriter.id, kind: 'block' },
  });
// Q-DESK-490 B: a block works both ways, so the blocked player loses the blocker too.
const writerBlocksViewer = ({ viewer, hiddenWriter }) =>
  prisma.playerBlock.create({
    data: { blockerId: hiddenWriter.id, blockedId: viewer.id, kind: 'block' },
  });

describe.each([
  ['the viewer muted the writer', viewerMutes],
  ['the viewer blocked the writer', viewerBlocks],
  ['the writer blocked the viewer', writerBlocksViewer],
])("A hidden writer's reply and its removal leave the viewer's last active time alone (%s)", (_label, hide) => {
  it('an ordinary reply: the stored time, set just after the post is written, is never shown', async () => {
    const viewer = await makeUser('user');
    const hiddenWriter = await makeUser('user');
    const host = await makeUser('user');
    await hide({ viewer, hiddenWriter });
    const thread = await pastThreadBy(host, minutesAgo(180));
    const visible = await replyThroughRoute(host, thread);

    const before = await seenBy(viewer, thread);
    expect(before).toEqual({ list: [[thread.id, visible.createdAt]], pages: [visible.createdAt] });

    const hidden = await replyThroughRoute(hiddenWriter, thread);
    expect(await seenBy(viewer, thread)).toEqual(before);

    await removeThroughRoute(hidden.id);
    expect(await seenBy(viewer, thread)).toEqual(before);
  });

  it('an accepted held reply, then a hidden reply, then its removal: time and order hold still', async () => {
    const viewer = await makeUser('user');
    const reader = await makeUser('user');
    const hiddenWriter = await makeUser('user');
    const host = await makeUser('user');
    await hide({ viewer, hiddenWriter });
    const writtenAt = minutesAgo(120);
    const accepted = await pastThreadBy(host, minutesAgo(180));
    // Held rows are written directly: what holds a post (the review-word list) waits on
    // an owner ruling. Its acceptance goes through the real moderator route.
    const held = await prisma.forumPost.create({
      data: {
        threadId: accepted.id,
        authorId: host.id,
        content: 'Held reply',
        status: 'held',
        createdAt: writtenAt,
      },
    });
    const neighbour = await pastThreadBy(host, minutesAgo(60));
    const acceptance = await post(`${staffApi}/forum/held/${held.id}/accept`, mod.user, {}, mod.device);
    expect(acceptance.status).toBe(200);

    // Unchanged for a player who hides nobody: the acceptance bumps the thread to the top.
    const plain = await seenBy(reader, accepted, neighbour);
    expect(plain.list.map(([id]) => id)).toEqual([accepted.id, neighbour.id]);

    // The viewer counts the accepted reply from when it was written.
    const before = await seenBy(viewer, accepted, neighbour);
    expect(before).toEqual({
      list: [
        [neighbour.id, neighbour.createdAt.toISOString()],
        [accepted.id, writtenAt.toISOString()],
      ],
      pages: [writtenAt.toISOString(), neighbour.createdAt.toISOString()],
    });

    const hidden = await replyThroughRoute(hiddenWriter, accepted);
    expect(await seenBy(viewer, accepted, neighbour)).toEqual(before);

    await removeThroughRoute(hidden.id);
    expect(await seenBy(viewer, accepted, neighbour)).toEqual(before);
  });
});
