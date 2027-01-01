/**
 * The stewards' held and reported lists open when every row carries the widest text a post can
 * be (Equoria-55eo6), and "Show more" reaches every row once, oldest first. Real HTTP, real
 * database.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { postMaxLength, postTitleMaxLength } from '../../../constants/communityTextLimits.mjs';
import {
  checkIn,
  createUserFactory,
  get,
  post,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';

const api = '/api/v1/staff';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
/** The response middleware's limit, in UTF-16 units of the JSON it sends. */
const responseLimit = 10 * 1024 * 1024;
/** More rows than fit in one answer under that limit. */
const rowCount = 25;

/**
 * The widest text per counted character: a control character, which JSON writes as six (\u0001),
 * and a variation selector after it, which the length check does not count. Seven in all.
 */
const widest = length => '\u0001\uFE0F'.repeat(length);
const content = widest(postMaxLength);

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('forumlistsize');

let mod;
const heldIds = [];
const reportIds = [];
let firstPostId;

beforeAll(async () => {
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => prisma.forumReport.deleteMany({ where: { reporterId: scope() } }), 'reports');
  cleanup.add(() => prisma.forumThread.deleteMany({ where: { authorId: scope() } }), 'threads');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  startEmailCapture();
  const user = await makeUser('moderator');
  mod = { user, device: await checkIn(user) };
  stopEmailCapture();

  const author = await makeUser('user');
  const reporter = await makeUser('user');
  const thread = await prisma.forumThread.create({
    data: { section: 'general', title: widest(postTitleMaxLength), authorId: author.id },
  });
  for (let i = 0; i < rowCount; i += 1) {
    const row = await prisma.forumPost.create({
      data: { threadId: thread.id, authorId: author.id, content, status: 'held' },
      select: { id: true },
    });
    heldIds.push(row.id);
    const report = await prisma.forumReport.create({
      data: {
        postId: row.id,
        reporterId: reporter.id,
        reason: 'other',
        note: `${'\u0001'.repeat(499)}${uid().slice(0, 1)}`,
      },
      select: { id: true },
    });
    reportIds.push(report.id);
  }
  firstPostId = heldIds[0];
}, 120_000);

afterAll(() => cleanup.run(), 60_000);
beforeEach(() => startEmailCapture());
afterEach(() => {
  stopEmailCapture();
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

/** Follow the page's own "Show more" from just before `firstId` to the end. */
async function walk(path, key, firstId) {
  const ids = [];
  let after = firstId - 1;
  let pages = 0;
  while (after !== null) {
    // A fresh database numbers from 1, and `after=0` is no page: that one is asked for bare.
    const from = after > 0 ? `?after=${after}` : '';
    const res = await get(`${api}/forum/${path}${from}`, mod.user, mod.device);
    expect(res.status).toBe(200);
    expect(Number(res.headers['x-response-size'])).toBeLessThan(responseLimit);
    ids.push(...res.body[key].map(row => row.id));
    after = res.body.nextAfter;
    pages += 1;
    expect(pages).toBeLessThanOrEqual(rowCount);
  }
  return ids;
}

describe('Steward lists full of the widest posts (Equoria-55eo6)', () => {
  it('is a text the server takes and stores whole', async () => {
    const res = await post(
      `${api}/forum/posts/${firstPostId}/edit`,
      mod.user,
      { content, reason: 'widest text' },
      mod.device,
    );
    expect(res.status).toBe(200);
    expect(res.body.content).toBe(content);
  });

  it('opens the held list and reaches every held post once, oldest first', async () => {
    expect(await walk('held', 'posts', firstPostId)).toEqual(heldIds);
  }, 60_000);

  it('opens the reports list and reaches every report once, oldest first', async () => {
    expect(await walk('reports', 'reports', reportIds[0])).toEqual(reportIds);
  }, 60_000);

  it('opens the thread at a reported post, and removes it there (Equoria-1g867)', async () => {
    // The lists above are read; the same posts are now everyone's to see.
    await prisma.forumPost.updateMany({
      where: { id: { in: heldIds } },
      data: { status: 'published' },
    });
    const { threadId } = await prisma.forumPost.findUniqueOrThrow({
      where: { id: firstPostId },
      select: { threadId: true },
    });
    const openAt = id => get(`/api/v1/forum/threads/${threadId}?post=${id}`, mod.user, mod.device);
    const before = await openAt(heldIds[12]);
    expect(before.status).toBe(200);
    expect(Number(before.headers['x-response-size'])).toBeLessThan(responseLimit);
    expect(before.body.data.posts[0].id).toBe(heldIds[12]);

    const removed = await post(
      `${api}/forum/posts/${heldIds[12]}/remove`,
      mod.user,
      { reason: 'widest text' },
      mod.device,
    );
    expect(removed.status).toBe(200);
    const after = await openAt(heldIds[12]);
    expect(after.status).toBe(200);
    expect(after.body.data.posts[0].id).toBe(heldIds[13]);
    expect(after.body.data.postCount).toBe(rowCount - 1);
  }, 60_000);
});
