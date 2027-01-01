/**
 * The staff action log opens whatever posts were edited, removed or rejected (Equoria-ozxzx).
 *
 * Those entries keep whole post texts, so a page is limited by size as well as by 50 entries.
 * "Show older entries" still reaches every entry once, newest first and whole, and reading
 * changes nothing that is stored. Real HTTP, real auth, real database.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { URLSearchParams } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { postMaxLength } from '../../../constants/communityTextLimits.mjs';
import { recordStaffActionTx } from '../services/staffActionLogService.mjs';
import {
  checkIn,
  createUserFactory,
  get,
  post,
  sha256,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';

const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
/** The response middleware's limit, in UTF-16 units of the JSON it sends. */
const responseLimit = 10 * 1024 * 1024;

/** The longest post of the widest character: seven units in JSON (staffForumListSize). */
const widest = '\u0001\uFE0F'.repeat(postMaxLength);
/** The longest post of a control character alone: as many units in JSON as bytes measured. */
const controls = '\u0001'.repeat(postMaxLength);

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('logsize');

let mod;
let admin;
let other;

beforeAll(async () => {
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => prisma.forumThread.deleteMany({ where: { authorId: scope() } }), 'threads');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  startEmailCapture();
  const signIn = async role => {
    const user = await makeUser(role);
    return { user, device: await checkIn(user) };
  };
  mod = await signIn('moderator');
  admin = await signIn('admin');
  stopEmailCapture();
  other = await makeUser('moderator');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);
afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

/** Records one entry of the shape the real route writes; returns its id. */
async function record(actor, { capability = 'post.moderate', targetId = uid(), before, after }) {
  const row = await recordStaffActionTx(prisma, {
    actorId: actor.id,
    actorRole: 'moderator',
    capability,
    targetType: 'post',
    targetId,
    reason: 'size',
    before,
    after,
  });
  return row.id;
}

const edit = (actor, content, targetId) => record(actor, { targetId, before: { content }, after: { content } });

const rejection = (actor, content) =>
  record(actor, {
    capability: 'post.review',
    before: { status: 'held', content, threadId: 1, isOpening: false },
    after: { removed: 'post' },
  });

/** A whole entry in one short value, so that a failure does not print megabytes. */
const digest = entry => ({ id: entry.id, whole: sha256(JSON.stringify(entry)) });

/** What the database holds for these entries, read one at a time. */
async function stored(ids) {
  const found = [];
  for (const id of ids) {
    found.push(digest(await prisma.staffActionLog.findUniqueOrThrow({ where: { id } })));
  }
  return found;
}

/** Follow "Show older entries" to the end: every entry in the order it came, page by page. */
async function walk(reader, filters = {}) {
  const pages = [];
  let cursor;
  do {
    const query = new URLSearchParams({ ...filters, ...(cursor ? { cursor } : {}) });
    const res = await get(`${staffApi}/log?${query}`, reader.user, reader.device);
    expect({ status: res.status, message: res.body.message }).toEqual({
      status: 200,
      message: undefined,
    });
    expect(Number(res.headers['x-response-size'])).toBeLessThan(responseLimit);
    expect(res.body.entries.length).toBeGreaterThan(0);
    pages.push(res.body.entries.map(digest));
    cursor = res.body.nextCursor;
    expect(pages.length).toBeLessThanOrEqual(30);
  } while (cursor !== null);
  return { entries: pages.flat(), sizes: pages.map(page => page.length) };
}

const idsOf = ({ entries }) => entries.map(entry => entry.id);

describe('a log full of the longest posts', () => {
  const target = `size-${uid()}`;
  /** Newest first, as the log shows them. */
  const modIds = [];
  const moderateIds = [];
  const targetIds = [];
  let before;

  beforeAll(async () => {
    // Signing in on a new device is in the log too: the moderator's oldest entry.
    const signedIn = await prisma.staffActionLog.findMany({
      where: { actorId: mod.user.id },
      select: { id: true },
    });
    expect(signedIn).toHaveLength(1);
    modIds.push(signedIn[0].id);

    const author = await makeUser('user');
    const thread = await prisma.forumThread.create({
      data: { section: 'general', title: 'TestFixture-LogSize', authorId: author.id },
    });
    const makePost = status =>
      prisma.forumPost.create({
        data: { threadId: thread.id, authorId: author.id, content: widest, status },
        select: { id: true },
      });
    await makePost('published');
    const edited = await makePost('published');
    const removed = await makePost('published');
    const held = await makePost('held');

    // One of each through the real routes.
    const act = async (path, body) => {
      const res = await post(`${staffApi}/forum/${path}`, mod.user, { ...body, reason: 'size' }, mod.device);
      expect({ status: res.status, message: res.body.message }).toEqual({
        status: 200,
        message: undefined,
      });
      const row = await prisma.staffActionLog.findFirstOrThrow({
        where: { actorId: mod.user.id },
        orderBy: { id: 'desc' },
      });
      expect(row.before.content === widest).toBe(true);
      modIds.unshift(row.id);
      if (row.capability === 'post.moderate') {
        moderateIds.unshift(row.id);
      }
      return row;
    };
    const { after } = await act(`posts/${edited.id}/edit`, { content: widest });
    expect(after.content === widest).toBe(true);
    await act(`posts/${removed.id}/remove`, {});
    await act(`held/${held.id}/reject`, {});

    // More of the same shape, with another moderator's entries about the same post among them.
    for (let i = 0; i < 12; i += 1) {
      const id = await edit(mod.user, i % 2 ? controls : widest, target);
      modIds.unshift(id);
      moderateIds.unshift(id);
      targetIds.unshift(id);
      if (i % 4 === 0) {
        targetIds.unshift(await edit(other, 'short', target));
      }
    }
    for (let i = 0; i < 8; i += 1) {
      modIds.unshift(await rejection(mod.user, i % 2 ? controls : widest));
    }
    before = await stored(modIds);
  }, 120_000);

  it('opens, and reaches every entry once, newest first and whole', async () => {
    const log = await walk(mod);
    expect(log.entries).toEqual(before);
    expect(log.sizes.length).toBeGreaterThan(1);
    // Reading the log changes nothing in it.
    expect(await stored(modIds)).toEqual(before);
  }, 60_000);

  it('goes on from the last entry shown when fewer than 50 are left', async () => {
    const res = await get(`${staffApi}/log`, mod.user, mod.device);
    expect(res.status).toBe(200);
    const shown = res.body.entries.map(entry => entry.id);
    expect(shown.length).toBeLessThan(modIds.length);
    expect(shown).toEqual(modIds.slice(0, shown.length));
    expect(res.body.nextCursor).toBe(shown.at(-1));
  });

  it("shows a moderator only their own entries on every page, also when asked for another's", async () => {
    const log = await walk(mod, { actorId: other.id });
    expect(idsOf(log)).toEqual(modIds);
    expect(log.sizes.length).toBeGreaterThan(1);
  }, 60_000);

  it("keeps the admin's filters on every page", async () => {
    const edits = await walk(admin, { actorId: mod.user.id, capability: 'post.moderate' });
    expect(moderateIds).toHaveLength(14);
    expect(idsOf(edits)).toEqual(moderateIds);
    expect(edits.sizes.length).toBeGreaterThan(1);

    const onePost = await walk(admin, { targetType: 'post', targetId: target });
    expect(idsOf(onePost)).toEqual(targetIds);
    expect(onePost.sizes.length).toBeGreaterThan(1);
  }, 60_000);
});

describe('the pages of a log', () => {
  it('still holds 50 entries when all are edits of the longest posts in plain letters', async () => {
    const actor = await makeUser('moderator');
    const ids = [];
    for (let i = 0; i < 51; i += 1) {
      ids.unshift(await edit(actor, 'a'.repeat(postMaxLength)));
    }
    const log = await walk(admin, { actorId: actor.id });
    expect(idsOf(log)).toEqual(ids);
    expect(log.sizes).toEqual([50, 1]);
  }, 60_000);

  it('shows an entry larger than a whole page alone, and goes on after it', async () => {
    const actor = await makeUser('moderator');
    const ids = [];
    for (let i = 0; i < 9; i += 1) {
      const id =
        i === 4 ? await record(actor, { before: { content: 'é'.repeat(4_500_000) } }) : await edit(actor, widest);
      ids.unshift(id);
    }
    const log = await walk(admin, { actorId: actor.id });
    expect(log.entries).toEqual(await stored(ids));
    expect(log.sizes).toEqual([4, 1, 4]);
  }, 60_000);
});
