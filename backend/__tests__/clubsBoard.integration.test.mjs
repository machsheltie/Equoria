/**
 * The Clubs board of the Message Board (Equoria-qpt5q, owner ruling Q-DESK-909):
 * a sixth board, where clubs recruit and players look for one. Real HTTP, real DB.
 *
 *  - a thread can be started, listed and answered there, and stays off other boards;
 *  - a board that does not exist is still refused, and nothing is written;
 *  - a steward can remove a reply, or a whole thread, from it.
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
const staffPosts = '/api/v1/staff/forum/posts';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('clubsboard');

let recruiter;
let seeker;
let steward;
let stewardDevice;

beforeAll(async () => {
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => prisma.forumThread.deleteMany({ where: { authorId: scope() } }), 'threads');
  cleanup.add(() => prisma.forumPost.deleteMany({ where: { authorId: scope() } }), 'posts');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');

  recruiter = await makeUser('user');
  seeker = await makeUser('user');
  steward = await makeUser('moderator');
  startEmailCapture();
  try {
    stewardDevice = await checkIn(steward);
  } finally {
    stopEmailCapture();
  }
}, 120_000);

afterAll(() => cleanup.run(), 60_000);

const startThread = (section, title) =>
  post(`${forum}/threads`, recruiter, { section, title, content: 'Our club has open stalls.' });

const threadIdsOn = async section => {
  const res = await get(`${forum}/threads?section=${section}&limit=100`, seeker);
  expect(res.status).toBe(200);
  return res.body.data.threads.map(t => t.id);
};

/** A Clubs thread by the recruiter with one reply by the seeker, through the real routes. */
async function threadWithReply() {
  const created = await startThread('clubs', `TestFixture-clubsboard-${uid()}`);
  expect(created.status).toBe(201);
  const { thread } = created.body.data;
  const replied = await post(`${forum}/threads/${thread.id}/posts`, seeker, {
    content: 'May I join?',
  });
  expect(replied.status).toBe(201);
  const page = await get(`${forum}/threads/${thread.id}`, seeker);
  expect(page.status).toBe(200);
  return { thread, posts: page.body.data.posts };
}

describe('The Clubs board (Equoria-qpt5q, Q-DESK-909)', () => {
  it('takes a new thread, lists it on that board only, and takes a reply', async () => {
    const { thread, posts } = await threadWithReply();

    expect(thread.section).toBe('clubs');
    expect(await prisma.forumThread.findUnique({ where: { id: thread.id } })).toMatchObject({
      section: 'clubs',
      authorId: recruiter.id,
    });
    expect(await threadIdsOn('clubs')).toContain(thread.id);
    expect(await threadIdsOn('general')).not.toContain(thread.id);
    expect(posts.map(p => [p.author.id, p.content])).toEqual([
      [recruiter.id, 'Our club has open stalls.'],
      [seeker.id, 'May I join?'],
    ]);
  }, 60_000);

  it('still refuses a board that does not exist, and writes nothing', async () => {
    const title = `TestFixture-clubsboard-${uid()}`;
    const created = await startThread('politics', title);
    const listed = await get(`${forum}/threads?section=politics`, seeker);

    expect([created.status, listed.status]).toEqual([400, 400]);
    expect(await prisma.forumThread.count({ where: { title } })).toBe(0);
  }, 60_000);

  it('lets a steward remove a reply, then the whole thread', async () => {
    const { thread, posts } = await threadWithReply();
    const [opening, reply] = posts;
    const remove = id => post(`${staffPosts}/${id}/remove`, steward, { reason: 'Politics' }, stewardDevice);

    const replyGone = await remove(reply.id);
    expect(replyGone.status).toBe(200);
    expect(replyGone.body.removed).toBe('post');
    const page = await get(`${forum}/threads/${thread.id}`, seeker);
    expect(page.body.data.posts.map(p => p.id)).toEqual([opening.id]);

    const threadGone = await remove(opening.id);
    expect(threadGone.status).toBe(200);
    expect(threadGone.body.removed).toBe('thread');
    expect(await threadIdsOn('clubs')).not.toContain(thread.id);
  }, 60_000);
});
