/**
 * GET /api/v1/forum/threads/:id a page at a time (Equoria-1g867).
 *
 * A page is limited by count (50 posts) and by the size of its texts, so a thread opens
 * whatever players post. Paging either way shows every post once, in one order, also when a
 * post is added or removed between two pages. Hidden, muted, blocked and held posts and the
 * viewer's report marks are right on every page. Real HTTP, real auth, real database.
 *
 * GET /api/v1/clubs/:id answers a club's members a page at a time too, by count alone: each
 * member once, in the order they joined, and a member of a later page can become president.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { walkPages } from '../../../__tests__/helpers/keysetWalk.mjs';
import { postMaxLength } from '../../../constants/communityTextLimits.mjs';
import { findThreadPostPage } from '../services/threadPostPages.mjs';

const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
/** The response middleware's limit, in UTF-16 units of the JSON it sends. */
const responseLimit = 10 * 1024 * 1024;
const opened = new Date('2026-05-01T08:00:00.000Z');
const minute = i => new Date(opened.getTime() + i * 60_000);

const cleanup = createCleanupTracker();
const userIds = [];
const clubIds = [];

async function makeUser() {
  const suffix = randomBytes(8).toString('hex');
  const row = await prisma.user.create({
    data: {
      email: `threadpages-${suffix}@test.com`,
      username: `threadpages${suffix}`,
      password: 'not-a-real-hash',
      firstName: 'Thread',
      lastName: 'Pages',
      emailVerified: true,
    },
  });
  userIds.push(row.id);
  return { ...row, token: generateTestToken({ id: row.id, email: row.email, role: 'user' }) };
}

/** A thread and its posts, oldest first. Each post: `{ by?, at?, status?, content? }`. */
async function makeThread(writer, posts) {
  const thread = await prisma.forumThread.create({
    data: {
      section: 'general',
      title: 'TestFixture-ThreadPages',
      authorId: writer.id,
      createdAt: opened,
      lastActivityAt: opened,
    },
  });
  const ids = [];
  for (const [i, { by = writer, at = minute(i), status, content = `post ${i}` }] of posts.entries()) {
    const row = await prisma.forumPost.create({
      data: { threadId: thread.id, authorId: by.id, content, createdAt: at, status },
      select: { id: true },
    });
    ids.push(row.id);
  }
  return { id: thread.id, ids };
}

const plain = count => Array.from({ length: count }, () => ({}));

async function open(thread, viewer, query = {}) {
  const res = await request(app)
    .get(`/api/v1/forum/threads/${thread.id}`)
    .set('Authorization', `Bearer ${viewer.token}`)
    .query(query);
  return res;
}

async function page(thread, viewer, query) {
  const res = await open(thread, viewer, query);
  expect({ status: res.status, message: res.body.message }).toEqual({
    status: 200,
    message: undefined,
  });
  expect(Number(res.headers['x-response-size'])).toBeLessThan(responseLimit);
  return res.body.data;
}

const idsOf = data => data.posts.map(p => p.id);

const forward = (thread, viewer, { limit, ...rest } = {}) =>
  walkPages({
    fetchPage: cursor => page(thread, viewer, { limit, cursor }),
    idsOf,
    pageInfoOf: data => data.pageInfo,
    maxPages: 80,
    ...rest,
  });

/** From the newest page back to the first: the ids in reading order, and the page sizes. */
async function backward(thread, viewer, { limit, ...rest } = {}) {
  const walk = await walkPages({
    fetchPage: before => page(thread, viewer, { limit, ...(before ? { before } : { at: 'newest' }) }),
    idsOf: data => idsOf(data).reverse(),
    pageInfoOf: ({ pageInfo }) => ({
      nextCursor: pageInfo.previousCursor,
      hasMore: pageInfo.hasPrevious,
    }),
    maxPages: 80,
    ...rest,
  });
  return { ...walk, ids: walk.ids.reverse() };
}

let writer;
let reader;

beforeAll(async () => {
  const scope = () => ({ in: userIds });
  cleanup.add(() => prisma.forumReport.deleteMany({ where: { reporterId: scope() } }), 'reports');
  cleanup.add(() => prisma.forumThread.deleteMany({ where: { authorId: scope() } }), 'threads');
  cleanup.add(() => prisma.forumPost.deleteMany({ where: { authorId: scope() } }), 'posts');
  cleanup.add(() => prisma.playerBlock.deleteMany({ where: { blockerId: scope() } }), 'blocks');
  // The memberships go with their club.
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'clubs');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');
  writer = await makeUser();
  reader = await makeUser();
}, 60_000);

afterEach(() => expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes));
afterAll(() => cleanup.run(), 60_000);

describe('a thread full of the longest posts', () => {
  let full;

  beforeAll(async () => {
    const filled = letter => ({ content: letter.repeat(postMaxLength) });
    full = await makeThread(writer, [
      {},
      // JSON writes a control character as six units; a variation selector is not counted.
      ...Array.from({ length: 50 }, () => filled('\u0001')),
      ...Array.from({ length: 4 }, () => filled('\u0001\uFE0F')),
      ...Array.from({ length: 4 }, () => filled('\u{1F40E}\uFE0F')),
    ]);
  }, 120_000);

  it('opens, and pages forward to every post once', async () => {
    const { ids, sizes } = await forward(full, reader);
    expect(ids).toEqual(full.ids);
    // Fewer than 50 to a page, and still a next page: the size ended it, not the count.
    expect(Math.max(...sizes)).toBeLessThan(50);
  }, 120_000);

  it('pages backward from the newest to every post once', async () => {
    expect((await backward(full, reader)).ids).toEqual(full.ids);
  }, 120_000);

  it('opens at one post in the middle with the posts after it', async () => {
    const data = await page(full, reader, { post: full.ids[30] });
    const shown = idsOf(data);
    expect(shown.length).toBeGreaterThan(1);
    expect(shown).toEqual(full.ids.slice(30, 30 + shown.length));
    expect(data.pageInfo).toMatchObject({ hasMore: true, hasPrevious: true });
  }, 60_000);

  it('measures the texts without reading them', async () => {
    // Letters in no order, so that the database cannot shorten the text it stores apart.
    const long = await makeThread(
      writer,
      Array.from({ length: 5 }, () => ({ content: randomBytes(45_000).toString('base64') })),
    );
    // The page's own query, noted down on its way to the database.
    const sent = [];
    const client = {
      forumPost: prisma.forumPost,
      $queryRaw: (...query) => {
        sent.push(Prisma.sql(...query));
        return prisma.$queryRaw(...query);
      },
    };
    const where = { threadId: long.id };
    const { posts } = await findThreadPostPage(client, { where, include: {}, limit: 50 });
    expect(posts.map(p => p.id)).toEqual(long.ids);
    expect(sent).toHaveLength(1);

    const blocksFor = async query => {
      const explain = Prisma.sql`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query}`;
      const [row] = await prisma.$queryRaw(explain);
      const { Plan: plan } = row['QUERY PLAN'][0];
      return plan['Shared Hit Blocks'] + plan['Shared Read Blocks'];
    };
    const reading = Prisma.sql`
      SELECT id, md5(content) FROM "ForumPost" WHERE id IN (${Prisma.join(long.ids)})`;
    await blocksFor(sent[0]);
    const measured = await blocksFor(sent[0]);
    const read = await blocksFor(reading);
    // Five texts of 60,000 letters are 36 blocks of 8 kB.
    expect(read - measured).toBeGreaterThanOrEqual(30);
  });

  it('shows a post larger than a whole page alone', async () => {
    const thread = await makeThread(writer, [{}, { content: 'a'.repeat(1_100_000) }, {}]);
    expect(await forward(thread, reader)).toMatchObject({ ids: thread.ids, sizes: [1, 1, 1] });
    expect(await backward(thread, reader)).toMatchObject({ ids: thread.ids, sizes: [1, 1, 1] });
  });
});

describe('the pages of an ordinary thread', () => {
  let long;

  beforeAll(async () => {
    // Posts 20 to 44 share one moment.
    long = await makeThread(
      writer,
      Array.from({ length: 120 }, (_, i) => ({ at: minute(i >= 20 && i < 45 ? 20 : i) })),
    );
  }, 60_000);

  it('holds fifty posts, and the count of all of them', async () => {
    const data = await page(long, reader);
    expect(idsOf(data)).toEqual(long.ids.slice(0, 50));
    expect(data.postCount).toBe(120);
    expect(data.pageInfo).toMatchObject({
      hasMore: true,
      hasPrevious: false,
      previousCursor: null,
    });
  });

  it('opens at the newest when asked to', async () => {
    const data = await page(long, reader, { at: 'newest' });
    expect(idsOf(data)).toEqual(long.ids.slice(70));
    expect(data.postCount).toBe(120);
    expect(data.pageInfo).toMatchObject({ hasMore: false, nextCursor: null, hasPrevious: true });
  });

  it('gives one order both ways, with posts of the same moment cut across pages', async () => {
    expect((await forward(long, reader, { limit: 7 })).ids).toEqual(long.ids);
    expect((await backward(long, reader, { limit: 7 })).ids).toEqual(long.ids);
  }, 60_000);

  it('reads on in both directions from a page in the middle', async () => {
    const middle = await page(long, reader, { post: long.ids[30], limit: 10 });
    expect(idsOf(middle)).toEqual(long.ids.slice(30, 40));
    const later = await page(long, reader, { cursor: middle.pageInfo.nextCursor, limit: 10 });
    expect(idsOf(later)).toEqual(long.ids.slice(40, 50));
    const earlier = await page(long, reader, { before: middle.pageInfo.previousCursor, limit: 10 });
    expect(idsOf(earlier)).toEqual(long.ids.slice(20, 30));
    // And the page that follows the earlier one is the middle one again.
    const again = await page(long, reader, { cursor: earlier.pageInfo.nextCursor, limit: 10 });
    expect(idsOf(again)).toEqual(idsOf(middle));
  });

  it.each([
    ['a cursor', { cursor: 'nonsense' }],
    ['a cursor back', { before: 'c1:nonsense' }],
    ['a post', { post: 'seven' }],
    ['a post number', { post: '0' }],
    ['a post number past the database limit', { post: '2147483648' }],
    ['two posts', { post: ['1', '2'] }],
  ])('refuses %s it cannot read', async (_what, query) => {
    expect((await open(long, reader, query)).status).toBe(400);
  });
});

describe('a thread that changes between two pages', () => {
  it('skips and repeats nothing when posts are removed and added', async () => {
    const thread = await makeThread(writer, plain(12));
    let added;
    const change = async () => {
      // The page's own last post, which its cursor points at, and one not read yet.
      await prisma.forumPost.deleteMany({ where: { id: { in: [thread.ids[4], thread.ids[7]] } } });
      const row = await prisma.forumPost.create({
        data: { threadId: thread.id, authorId: reader.id, content: 'new', createdAt: minute(99) },
      });
      added = row.id;
    };
    const { ids } = await forward(thread, reader, { limit: 5, afterFirstPage: change });
    expect(ids).toEqual([...thread.ids.filter((_, i) => i !== 7), added]);
  });

  it('skips and repeats nothing on the way back', async () => {
    const thread = await makeThread(writer, plain(12));
    const change = async () => {
      await prisma.forumPost.deleteMany({ where: { id: { in: [thread.ids[7], thread.ids[3]] } } });
      await prisma.forumPost.create({
        data: { threadId: thread.id, authorId: reader.id, content: 'new', createdAt: minute(99) },
      });
    };
    const { ids } = await backward(thread, reader, { limit: 5, afterFirstPage: change });
    expect(ids).toEqual(thread.ids.filter((_, i) => i !== 3));
  });

  it('answers as the start of the thread when every earlier post is gone', async () => {
    const thread = await makeThread(writer, plain(8));
    const { pageInfo } = await page(thread, reader, { post: thread.ids[4], limit: 2 });
    await prisma.forumPost.deleteMany({ where: { id: { in: thread.ids.slice(0, 4) } } });
    const earlier = await page(thread, reader, { before: pageInfo.previousCursor, limit: 2 });
    expect(earlier.posts).toEqual([]);
    expect(earlier.pageInfo).toMatchObject({
      hasPrevious: false,
      previousCursor: null,
      hasMore: true,
    });
    const next = await page(thread, reader, { cursor: earlier.pageInfo.nextCursor, limit: 2 });
    expect(idsOf(next)).toEqual(thread.ids.slice(4, 6));
  });

  it('answers as the end of the thread when every later post is gone', async () => {
    const thread = await makeThread(writer, plain(8));
    const { pageInfo } = await page(thread, reader, { limit: 4 });
    await prisma.forumPost.deleteMany({ where: { id: { in: thread.ids.slice(4) } } });
    const later = await page(thread, reader, { cursor: pageInfo.nextCursor, limit: 2 });
    expect(later.posts).toEqual([]);
    expect(later.pageInfo).toMatchObject({ hasMore: false, nextCursor: null, hasPrevious: true });
    const back = await page(thread, reader, { before: later.pageInfo.previousCursor, limit: 2 });
    expect(idsOf(back)).toEqual(thread.ids.slice(2, 4));
  });
});

describe('what a viewer may not see, on every page', () => {
  let muted;
  let blocked;
  let blocker;
  let thread;
  let shown;
  const own = { held: 21, reported: 20 };

  beforeAll(async () => {
    [muted, blocked, blocker] = [await makeUser(), await makeUser(), await makeUser()];
    await prisma.playerBlock.createMany({
      data: [
        { blockerId: reader.id, blockedId: muted.id, kind: 'mute' },
        { blockerId: reader.id, blockedId: blocked.id, kind: 'block' },
        { blockerId: blocker.id, blockedId: reader.id, kind: 'block' },
      ],
    });
    const posts = plain(24);
    for (const start of [2, 14]) {
      posts[start] = { by: muted };
      posts[start + 1] = { by: blocked };
      posts[start + 2] = { by: blocker };
      posts[start + 3] = { status: 'held' };
    }
    posts[own.held] = { by: reader, status: 'held' };
    posts[23] = { by: blocker };
    thread = await makeThread(writer, posts);
    const hidden = [2, 3, 4, 5, 14, 15, 16, 17, 23];
    shown = thread.ids.filter((_, i) => !hidden.includes(i));
    await prisma.forumReport.create({
      data: { postId: thread.ids[own.reported], reporterId: reader.id, reason: 'rudeOrBullying' },
    });
  }, 60_000);

  it('leaves the same posts out of every page, both ways', async () => {
    expect((await forward(thread, reader, { limit: 4 })).ids).toEqual(shown);
    expect((await backward(thread, reader, { limit: 4 })).ids).toEqual(shown);
  });

  it("keeps the viewer's own held post and own report mark on a later page", async () => {
    const { posts } = await page(thread, reader, { at: 'newest', limit: 5 });
    const byId = new Map(posts.map(p => [p.id, p]));
    expect(byId.get(thread.ids[own.held])).toMatchObject({ status: 'held', reportedByMe: false });
    expect(byId.get(thread.ids[own.reported])).toMatchObject({ reportedByMe: true });
    expect(byId.get(thread.ids[22])).toMatchObject({
      reportedByMe: false,
      author: { id: writer.id, username: writer.username, isSteward: false },
    });
  });

  it('says the same about the whole thread on every page', async () => {
    for (const query of [{}, { at: 'newest' }, { post: thread.ids[10] }]) {
      const data = await page(thread, reader, { ...query, limit: 3 });
      expect(data).toMatchObject({
        postCount: shown.length,
        // The mute's and the block's two each. The one who blocked the viewer is not told of.
        hiddenPostCount: 4,
        horseCard: null,
      });
      // The newest published post this viewer is shown, not the blocker's after it.
      expect(data.thread.lastActivityAt).toBe(minute(22).toISOString());
    }
  });

  it('opens at the next post, saying no more, when the linked one cannot be shown', async () => {
    const other = await makeThread(writer, plain(1));
    const gone = await makeThread(writer, [{}, {}, {}]);
    await prisma.forumPost.delete({ where: { id: gone.ids[1] } });
    expect(idsOf(await page(gone, reader, { post: gone.ids[1] }))).toEqual([gone.ids[2]]);

    for (const i of [14, 15, 16, 17]) {
      const data = await page(thread, reader, { post: thread.ids[i], limit: 2 });
      expect(idsOf(data)).toEqual([thread.ids[18], thread.ids[19]]);
      expect(Object.keys(data).sort()).toEqual(
        Object.keys(await page(thread, reader, { post: thread.ids[18], limit: 2 })).sort(),
      );
    }
    // No shown post follows: a hidden one, another thread's and one that never was.
    const newest = await page(thread, reader, { at: 'newest', limit: 2 });
    for (const post of [thread.ids[23], other.ids[0], 2147483647]) {
      expect(await page(thread, reader, { post, limit: 2 })).toEqual(newest);
    }
  });
});

describe('a block made while the thread is open', () => {
  it('ends the reading of a thread whose writer blocks the viewer', async () => {
    const [host, guest] = [await makeUser(), await makeUser()];
    const thread = await makeThread(host, plain(4));
    const { pageInfo } = await page(thread, guest, { limit: 2 });
    await prisma.playerBlock.create({
      data: { blockerId: host.id, blockedId: guest.id, kind: 'block' },
    });
    const res = await open(thread, guest, { cursor: pageInfo.nextCursor });
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Thread not found');
  });

  it('answers only that the thread is hidden when the viewer blocks its writer', async () => {
    const [host, guest] = [await makeUser(), await makeUser()];
    const thread = await makeThread(host, plain(4));
    const { pageInfo } = await page(thread, guest, { limit: 2 });
    await prisma.playerBlock.create({
      data: { blockerId: guest.id, blockedId: host.id, kind: 'block' },
    });
    const data = await page(thread, guest, { cursor: pageInfo.nextCursor });
    expect(data).toEqual({ threadHidden: true });
  });
});

describe("a club's members", () => {
  /** A club its president opened, with `count` more members; `joinedAt(i)` is when each joined. */
  async function makeClub(count, joinedAt = minute) {
    const president = await makeUser();
    const club = await prisma.club.create({
      data: {
        name: `TestFixture-MemberPages-${randomBytes(6).toString('hex')}`,
        type: 'discipline',
        category: 'Dressage',
        description: 'Member pages test club',
        leaderId: president.id,
      },
    });
    clubIds.push(club.id);
    const people = Array.from({ length: count }, () => {
      const suffix = randomBytes(8).toString('hex');
      return {
        id: randomUUID(),
        email: `memberpages-${suffix}@test.com`,
        username: `memberpages${suffix}`,
        password: 'not-a-real-hash',
        firstName: 'Member',
        lastName: 'Pages',
      };
    });
    await prisma.user.createMany({ data: people });
    userIds.push(...people.map(p => p.id));
    const rows = await prisma.clubMembership.createManyAndReturn({
      data: [
        { clubId: club.id, userId: president.id, role: 'president', joinedAt: opened },
        ...people.map((p, i) => ({
          clubId: club.id,
          userId: p.id,
          role: 'member',
          joinedAt: joinedAt(i + 1),
        })),
      ],
    });
    const inOrder = rows.sort((a, b) => a.joinedAt - b.joinedAt || a.id - b.id);
    return { ...club, president, ids: inOrder.map(m => m.id) };
  }

  const ask = (clubId, query = {}) =>
    request(app).get(`/api/v1/clubs/${clubId}`).set('Authorization', `Bearer ${reader.token}`).query(query);

  async function members(club, query) {
    const res = await ask(club.id, query);
    expect({ status: res.status, message: res.body.message }).toEqual({
      status: 200,
      message: undefined,
    });
    return res.body.data;
  }

  const walk = (club, limit, rest = {}) =>
    walkPages({
      fetchPage: cursor => members(club, { limit, cursor }),
      idsOf: data => data.club.members.map(m => m.id),
      pageInfoOf: data => data.pageInfo,
      ...rest,
    });

  it('come a hundred at a time, each once, in the order they joined', async () => {
    const club = await makeClub(119);
    const { ids, sizes } = await walk(club);
    expect(sizes).toEqual([100, 20]);
    expect(ids).toEqual(club.ids);
  }, 60_000);

  it('are never more than a hundred to a page, whatever is asked for', async () => {
    const club = await makeClub(100);
    expect((await members(club, { limit: 5000 })).club.members).toHaveLength(100);
  }, 60_000);

  it('have no next page when they fit one', async () => {
    const club = await makeClub(2);
    const data = await members(club);
    expect(data.club.members.map(m => m.id)).toEqual(club.ids);
    expect(data.pageInfo).toEqual({ nextCursor: null, hasMore: false });
  });

  it('keep one order when many joined at the same moment', async () => {
    const club = await makeClub(7, () => opened);
    const { ids, sizes } = await walk(club, 3);
    expect(sizes).toEqual([3, 3, 2]);
    expect(ids).toEqual(club.ids);
  });

  it('are neither skipped nor repeated when one leaves and one joins between two pages', async () => {
    const club = await makeClub(7);
    const joiner = await makeUser();
    let joinedId;
    const { ids } = await walk(club, 3, {
      afterFirstPage: async () => {
        // The last row of the first page, which the next page starts after.
        await prisma.clubMembership.delete({ where: { id: club.ids[2] } });
        const joined = await prisma.clubMembership.create({
          data: { clubId: club.id, userId: joiner.id, role: 'member' },
        });
        joinedId = joined.id;
      },
    });
    expect(ids).toEqual([...club.ids, joinedId]);
  });

  it('come with the same club on every page', async () => {
    const club = await makeClub(4);
    const first = await members(club, { limit: 3 });
    const second = await members(club, { limit: 3, cursor: first.pageInfo.nextCursor });
    const { members: firstMembers, ...clubOnFirst } = first.club;
    const { members: secondMembers, ...clubOnSecond } = second.club;
    expect([firstMembers.length, secondMembers.length]).toEqual([3, 2]);
    expect(clubOnFirst).toMatchObject({ id: club.id, leader: { id: club.president.id } });
    expect(clubOnSecond).toEqual(clubOnFirst);
  });

  it('refuse a page marker the game did not make, and a club that is not there', async () => {
    const club = await makeClub(1);
    const refused = await ask(club.id, { cursor: 'not-a-marker' });
    expect(refused.status).toBe(400);
    expect(refused.body.message).toBe('Invalid cursor');
    expect((await ask(2147483647)).status).toBe(404);
  });

  it('let a member of a later page become president', async () => {
    const club = await makeClub(5);
    const first = await members(club, { limit: 3 });
    const second = await members(club, { limit: 3, cursor: first.pageInfo.nextCursor });
    const chosen = second.club.members.at(-1);
    expect(first.club.members.map(m => m.id)).not.toContain(chosen.id);

    const { token } = club.president;
    const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
    const res = await request(app)
      .patch(`/api/v1/clubs/${club.id}/transfer-leadership`)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ newPresidentId: chosen.user.id });
    expect({ status: res.status, message: res.body.message }).toMatchObject({ status: 200 });

    const after = await members(club, { limit: 3, cursor: first.pageInfo.nextCursor });
    expect(after.club.leader.id).toBe(chosen.user.id);
    expect(after.club.members.at(-1)).toMatchObject({ id: chosen.id, role: 'president' });
  });
});
