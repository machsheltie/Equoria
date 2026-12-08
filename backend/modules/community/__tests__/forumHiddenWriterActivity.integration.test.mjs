/**
 * The forum's thread list tells a player nothing about writers hidden from them
 * (Equoria-qvwlv; owner rulings BF-09B-10 and Q-DESK-490 B, 2026-12-07).
 *
 * The thread page already leaves out the posts of a player the viewer muted or
 * blocked, and of a player who blocked the viewer. The list must agree with it: a
 * hidden writer's reply in someone else's thread neither raises that thread's reply
 * count nor bumps it up the list (nor moves its "last active" time) for that viewer.
 * Everyone else sees the thread exactly as before.
 *
 * Real HTTP, real auth, the equoria_test database; nothing is mocked.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const forum = '/api/v1/forum';
const section = 'services';
const cleanup = createCleanupTracker();
const createdUserIds = [];
const uid = () => randomBytes(5).toString('hex');

async function makeUser(role) {
  const suffix = `${uid()}${uid()}`;
  const row = await prisma.user.create({
    data: {
      email: `forumhiddenactivity-${suffix}@test.com`,
      username: `forumhiddenactivity${suffix}`,
      password: 'not-a-real-hash',
      firstName: 'Forum',
      lastName: 'Fixture',
      role,
      emailVerified: true,
    },
  });
  createdUserIds.push(row.id);
  return { ...row, token: generateTestToken({ id: row.id, email: row.email, role }) };
}

const get = (url, user) => request(app).get(url).set('Authorization', `Bearer ${user.token}`);

// Far-future times keep these threads ahead of every other fixture in the section.
const opened = new Date('2101-01-01T00:00:00.000Z');
const visibleReplyAt = new Date('2101-01-02T00:00:00.000Z');
const hiddenReplyAt = new Date('2101-01-03T00:00:00.000Z');
const acceptedAt = new Date('2101-01-04T00:00:00.000Z');

beforeAll(() => {
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => prisma.forumThread.deleteMany({ where: { authorId: scope() } }), 'threads');
  cleanup.add(() => prisma.forumPost.deleteMany({ where: { authorId: scope() } }), 'posts');
  cleanup.add(() => prisma.playerBlock.deleteMany({ where: { blockerId: scope() } }), 'blocks');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');
});

afterAll(() => cleanup.run(), 60_000);

/** A published thread by `host`, opened at `opened`, with its opening post. */
function threadBy(host, lastActivityAt = opened) {
  return prisma.forumThread.create({
    data: {
      section,
      title: `TestFixture-forumhiddenactivity-${uid()}`,
      authorId: host.id,
      createdAt: opened,
      lastActivityAt,
      posts: { create: [{ authorId: host.id, content: 'Opening words', createdAt: opened }] },
    },
  });
}

/** A published reply, bumping the thread as createPost does. */
async function replyAt(writer, thread, at) {
  await prisma.forumPost.create({
    data: { threadId: thread.id, authorId: writer.id, content: 'A reply', createdAt: at },
  });
  await prisma.forumThread.update({ where: { id: thread.id }, data: { lastActivityAt: at } });
}

const listFor = async (viewer, query = {}) => {
  const res = await get(`${forum}/threads`, viewer).query({ section, limit: 100, ...query });
  expect(res.status).toBe(200);
  return res.body.data;
};

/** Only these threads, in the order the list gave them. */
const onlyThese = (threads, ...mine) => {
  const ids = mine.map(t => t.id);
  return threads.filter(t => ids.includes(t.id));
};

/**
 * Two threads by a third player. `quiet` gets a visible reply on day 2; `busy` gets
 * only the hidden writer's reply, on day 3. The hidden setup is made by `hide`.
 */
async function scene(hide) {
  const viewer = await makeUser('user');
  const reader = await makeUser('user');
  const hiddenWriter = await makeUser('user');
  const host = await makeUser('user');
  const quiet = await threadBy(host);
  const busy = await threadBy(host);
  await replyAt(host, quiet, visibleReplyAt);
  await replyAt(hiddenWriter, busy, hiddenReplyAt);
  await hide({ viewer, hiddenWriter });
  return { viewer, reader, hiddenWriter, host, quiet, busy };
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
])('A hidden writer leaves no trace in the thread list (%s)', (_label, hide) => {
  it('counts no reply by the hidden writer and does not bump the thread for that viewer', async () => {
    const { viewer, quiet, busy } = await scene(hide);

    const [first, second] = onlyThese((await listFor(viewer)).threads, quiet, busy);
    // The busy thread's only new post is hidden: the quiet thread is the newer one here.
    expect([first.id, second.id]).toEqual([quiet.id, busy.id]);
    expect(first.replyCount).toBe(2);
    expect(first.lastActivityAt).toBe(visibleReplyAt.toISOString());
    expect(second.replyCount).toBe(1);
    expect(second.lastActivityAt).toBe(opened.toISOString());
  });

  it('keeps the same order across cursor pages', async () => {
    const { viewer, quiet, busy } = await scene(hide);
    const seen = [];
    let cursor = null;
    for (let page = 0; page < 20 && seen.length < 2; page += 1) {
      const data = await listFor(viewer, { limit: 1, ...(cursor ? { cursor } : {}) });
      seen.push(...onlyThese(data.threads, quiet, busy).map(t => t.id));
      if (!data.pageInfo.hasMore) {
        break;
      }
      cursor = data.pageInfo.nextCursor;
    }
    expect(seen).toEqual([quiet.id, busy.id]);
  });

  it('changes nothing for a player who hides nobody', async () => {
    const { reader, quiet, busy } = await scene(hide);

    const [first, second] = onlyThese((await listFor(reader)).threads, quiet, busy);
    expect([first.id, second.id]).toEqual([busy.id, quiet.id]);
    expect(first.replyCount).toBe(2);
    expect(first.lastActivityAt).toBe(hiddenReplyAt.toISOString());
    expect(second.replyCount).toBe(2);
    expect(second.lastActivityAt).toBe(visibleReplyAt.toISOString());
  });
});

describe('A viewer who hides someone, in a thread that writer never posted in', () => {
  // Review-1 F1 changed this contract: the stored time (here a later acceptance) was
  // shown only while the thread held no hidden post, so it jumped back the moment a
  // hidden writer replied. Every thread this viewer sees now follows one rule: the
  // newest published post they can see, by when it was written.
  it('uses the same rule as every other thread: the newest visible post, by when it was written', async () => {
    const viewer = await makeUser('user');
    const hiddenWriter = await makeUser('user');
    const host = await makeUser('user');
    await viewerMutes({ viewer, hiddenWriter });
    // Accepting a held reply bumps the stored time at acceptance, after it was written.
    const accepted = await threadBy(host, acceptedAt);
    await prisma.forumPost.create({
      data: { threadId: accepted.id, authorId: host.id, content: 'Held, then accepted', createdAt: visibleReplyAt },
    });

    const [row] = onlyThese((await listFor(viewer)).threads, accepted);
    expect(row.lastActivityAt).toBe(visibleReplyAt.toISOString());
    expect(row.replyCount).toBe(2);
  });
});
