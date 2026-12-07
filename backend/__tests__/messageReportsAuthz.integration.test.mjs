/**
 * Players report direct messages into the moderators' report queue: real HTTP,
 * real DB (Equoria-10fyr, owner ruling BF-09B-10, reusing the q382 intake). Security
 * gate: file-name token `Authz`.
 *
 * Rules pinned here:
 *  - the recipient reports a message for one of the q382 reasons (other needs a
 *    note); the message then says so to the reporter only;
 *  - one open report per player per message, also when two arrive at once; once a
 *    steward decides it, the player may report it again;
 *  - a player cannot report a message they sent, someone else's message, one a block
 *    withheld from them, or a missing one;
 *  - the Steward's Office lists message and post reports together, oldest first; a
 *    message report shows only that message and its sender, never the conversation;
 *  - a steward resolves or dismisses one once, in the staff log; no steward decides a
 *    report about their own message or another moderator's.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { prismaRejectionOf } from './helpers/expectPrismaRejection.mjs';
import {
  checkIn,
  createUserFactory,
  get,
  post,
  preparePost,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from '../modules/staff/__tests__/helpers/staffFixtures.mjs';

const api = '/api/v1/staff';
const forum = '/api/v1/forum';
const messages = '/api/v1/messages';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('msgreport');

let mod;
let modB;

beforeAll(async () => {
  const scope = () => ({ in: createdUserIds });
  // Reports cascade from their messages, posts and reporters; messages do not
  // cascade from users.
  cleanup.add(() => prisma.forumReport.deleteMany({ where: { reporterId: scope() } }), 'reports');
  cleanup.add(
    () =>
      prisma.directMessage.deleteMany({
        where: { OR: [{ senderId: scope() }, { recipientId: scope() }] },
      }),
    'direct messages',
  );
  cleanup.add(() => prisma.forumThread.deleteMany({ where: { authorId: scope() } }), 'threads');
  cleanup.add(() => prisma.playerBlock.deleteMany({ where: { blockerId: scope() } }), 'blocks');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');

  startEmailCapture();
  const staff = async role => {
    const user = await makeUser(role);
    return { user, device: await checkIn(user) };
  };
  mod = await staff('moderator');
  modB = await staff('moderator');
  stopEmailCapture();
}, 120_000);

afterAll(() => cleanup.run(), 60_000);
beforeEach(() => startEmailCapture());
afterEach(() => stopEmailCapture());

const as = steward => ({
  get: url => get(url, steward.user, steward.device),
  post: (url, body) => post(url, steward.user, body, steward.device),
});

/** A delivered message from `sender` to `recipient`. */
const messageFrom = (sender, recipient, extra = {}) =>
  prisma.directMessage.create({
    data: {
      senderId: sender.id,
      recipientId: recipient.id,
      subject: `TestFixture-msgreport-${uid()}`,
      content: 'Unkind words here',
      ...extra,
    },
  });

const report = (player, messageId, body) => post(`${messages}/${messageId}/report`, player, body);
const openReports = async (steward, after = 0) => {
  const res = await as(steward).get(`${api}/forum/reports?after=${after}`);
  expect(res.status).toBe(200);
  return res.body.reports;
};

describe('A player reports a direct message', () => {
  it('files a report, which only the reporter sees on the message', async () => {
    const sender = await makeUser('user');
    const recipient = await makeUser('user');
    const message = await messageFrom(sender, recipient);

    const res = await report(recipient, message.id, { reason: 'rudeOrBullying' });
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ messageId: message.id, reportedByMe: true });
    const rows = await prisma.forumReport.findMany({ where: { messageId: message.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      postId: null,
      reporterId: recipient.id,
      reason: 'rudeOrBullying',
      note: null,
      status: 'open',
    });

    const mine = await get(`${messages}/${message.id}`, recipient);
    expect(mine.body.data.message.reportedByMe).toBe(true);
    // The sender is never told.
    const theirs = await get(`${messages}/${message.id}`, sender);
    expect(theirs.body.data.message.reportedByMe).toBe(false);
  });

  it('takes the same reasons as a post report, and a note for other', async () => {
    const recipient = await makeUser('user');
    const message = await messageFrom(await makeUser('user'), recipient);
    const none = await report(recipient, message.id, {});
    const unknown = await report(recipient, message.id, { reason: 'boring' });
    const bare = await report(recipient, message.id, { reason: 'other', note: '   ' });
    const long = await report(recipient, message.id, { reason: 'other', note: 'x'.repeat(501) });
    expect([none.status, unknown.status, bare.status, long.status]).toEqual([400, 400, 400, 400]);
    expect([none.body.code, unknown.body.code, bare.body.code, long.body.code]).toEqual([
      'forumReportReason',
      'forumReportReason',
      'forumReportNote',
      'forumReportNote',
    ]);
    expect(await prisma.forumReport.count({ where: { messageId: message.id } })).toBe(0);

    for (const reason of ['spamOrSelling', 'personalInformation']) {
      const other = await messageFrom(await makeUser('user'), recipient);
      expect((await report(recipient, other.id, { reason })).status).toBe(201);
    }
    const noted = await report(recipient, message.id, { reason: 'other', note: ' Asked for my password ' });
    expect(noted.status).toBe(201);
    const row = await prisma.forumReport.findFirst({ where: { messageId: message.id } });
    expect(row).toMatchObject({ reason: 'other', note: 'Asked for my password' });
  });

  it('refuses a second open report on the same message, then allows one after a decision', async () => {
    const recipient = await makeUser('user');
    const message = await messageFrom(await makeUser('user'), recipient);
    expect((await report(recipient, message.id, { reason: 'spamOrSelling' })).status).toBe(201);
    const again = await report(recipient, message.id, { reason: 'personalInformation' });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('forumReportDuplicate');

    const filed = await prisma.forumReport.findFirst({ where: { messageId: message.id } });
    expect((await as(mod).post(`${api}/forum/reports/${filed.id}/dismiss`, {})).status).toBe(200);
    expect((await report(recipient, message.id, { reason: 'personalInformation' })).status).toBe(201);
    expect(await prisma.forumReport.count({ where: { messageId: message.id } })).toBe(2);
  });

  it('keeps exactly one open report when the same player sends two at once', async () => {
    const recipient = await makeUser('user');
    const message = await messageFrom(await makeUser('user'), recipient);
    const url = `${messages}/${message.id}/report`;
    const first = await preparePost(url, recipient, { reason: 'spamOrSelling' });
    const second = await preparePost(url, recipient, { reason: 'rudeOrBullying' });
    const results = await Promise.all([first(), second()]);
    expect(results.map(r => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.forumReport.count({ where: { messageId: message.id } })).toBe(1);
  });

  it("refuses the player's own message, someone else's, a withheld one and a missing one", async () => {
    const player = await makeUser('user');
    const friend = await makeUser('user');
    const stranger = await makeUser('user');
    const own = await messageFrom(player, friend);
    const elsewhere = await messageFrom(friend, stranger);
    const withheld = await messageFrom(friend, player, { withheldFromRecipient: true });

    const self = await report(player, own.id, { reason: 'spamOrSelling' });
    const notTheirs = await report(player, elsewhere.id, { reason: 'spamOrSelling' });
    const hidden = await report(player, withheld.id, { reason: 'spamOrSelling' });
    const missing = await report(player, 2_000_000_000, { reason: 'spamOrSelling' });
    const garbled = await report(player, 'abc', { reason: 'spamOrSelling' });
    expect([self.status, notTheirs.status, hidden.status, missing.status, garbled.status]).toEqual([
      400, 404, 404, 404, 404,
    ]);
    expect(self.body.code).toBe('messageReportOwnMessage');
    // Someone else's, withheld and missing messages answer alike.
    expect([notTheirs.body, hidden.body]).toEqual([missing.body, missing.body]);
    expect(
      await prisma.forumReport.count({
        where: { messageId: { in: [own.id, elsewhere.id, withheld.id] } },
      }),
    ).toBe(0);
  });
});

describe('Moderators decide message reports in the same queue', () => {
  it('lists post and message reports together, oldest first, with only the reported message', async () => {
    const author = await makeUser('user');
    const reporter = await makeUser('user');
    const thread = await prisma.forumThread.create({
      data: {
        section: 'general',
        title: `TestFixture-msgreport-${uid()}`,
        authorId: author.id,
        posts: { create: [{ authorId: author.id, content: 'Rude post' }] },
      },
      include: { posts: true },
    });
    const earlier = await messageFrom(author, reporter, { content: 'An earlier, kind note' });
    const message = await messageFrom(author, reporter, { content: 'Hand over your horses' });

    expect(
      (await post(`${forum}/posts/${thread.posts[0].id}/report`, reporter, { reason: 'rudeOrBullying' })).status,
    ).toBe(201);
    expect((await report(reporter, message.id, { reason: 'other', note: 'Threatening me' })).status).toBe(201);
    const ids = (await prisma.forumReport.findMany({ where: { reporterId: reporter.id }, orderBy: { id: 'asc' } })).map(
      r => r.id,
    );

    const mine = (await openReports(mod, ids[0] - 1)).filter(r => ids.includes(r.id));
    expect(mine.map(r => r.id)).toEqual(ids);
    expect(mine[0]).toMatchObject({ reason: 'rudeOrBullying', message: null });
    expect(mine[0].post).toMatchObject({ id: thread.posts[0].id, thread: { id: thread.id } });
    expect(mine[1]).toMatchObject({
      reason: 'other',
      note: 'Threatening me',
      post: null,
      reporter: { id: reporter.id, username: reporter.username },
    });
    expect(mine[1].message).toEqual({
      id: message.id,
      subject: message.subject,
      content: 'Hand over your horses',
      createdAt: message.createdAt.toISOString(),
      sender: { id: author.id, username: author.username },
    });
    expect(JSON.stringify(mine[1])).not.toContain(earlier.content);
  });

  it('resolving a message report logs it once, clears it from the list and cannot be repeated', async () => {
    const reporter = await makeUser('user');
    const message = await messageFrom(await makeUser('user'), reporter);
    await report(reporter, message.id, { reason: 'rudeOrBullying' });
    const filed = await prisma.forumReport.findFirst({ where: { messageId: message.id } });

    const res = await as(mod).post(`${api}/forum/reports/${filed.id}/resolve`, {
      reason: 'Paused their messages',
    });
    expect(res.status).toBe(200);
    const row = await prisma.forumReport.findUnique({ where: { id: filed.id } });
    expect(row).toMatchObject({ status: 'resolved', decidedById: mod.user.id });
    expect((await openReports(mod, filed.id - 1)).some(r => r.id === filed.id)).toBe(false);
    const log = await prisma.staffActionLog.findMany({
      where: { targetType: 'report', targetId: String(filed.id) },
    });
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({
      actorId: mod.user.id,
      capability: 'report.review',
      before: { status: 'open', messageId: message.id },
      after: { status: 'resolved' },
    });

    const again = await as(modB).post(`${api}/forum/reports/${filed.id}/dismiss`, {});
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('forumReportDecided');
  });

  it("refuses a moderator deciding a report about their own message or another moderator's", async () => {
    const reporter = await makeUser('user');
    const own = await messageFrom(mod.user, reporter);
    const peer = await messageFrom(modB.user, reporter);
    await report(reporter, own.id, { reason: 'rudeOrBullying' });
    await report(reporter, peer.id, { reason: 'rudeOrBullying' });
    const [ownReport, peerReport] = await Promise.all(
      [own, peer].map(m => prisma.forumReport.findFirst({ where: { messageId: m.id } })),
    );
    const self = await as(mod).post(`${api}/forum/reports/${ownReport.id}/dismiss`, {});
    const other = await as(mod).post(`${api}/forum/reports/${peerReport.id}/dismiss`, {});
    expect([self.status, other.status]).toEqual([403, 403]);
    expect([self.body.code, other.body.code]).toEqual(['staffTargetSelf', 'staffTargetStaff']);
    const statuses = await prisma.forumReport.findMany({
      where: { id: { in: [ownReport.id, peerReport.id] } },
      select: { status: true },
    });
    expect(statuses.map(s => s.status)).toEqual(['open', 'open']);
  });

  it('refuses a player the queue and its decisions with the unknown-route 404', async () => {
    const player = await makeUser('user');
    const reporter = await makeUser('user');
    const message = await messageFrom(await makeUser('user'), reporter);
    await report(reporter, message.id, { reason: 'spamOrSelling' });
    const filed = await prisma.forumReport.findFirst({ where: { messageId: message.id } });
    expect((await get(`${api}/forum/reports`, player)).status).toBe(404);
    expect((await post(`${api}/forum/reports/${filed.id}/resolve`, player, {})).status).toBe(404);
    expect((await prisma.forumReport.findUnique({ where: { id: filed.id } })).status).toBe('open');
  });
});

describe('The report table holds exactly one target per report', () => {
  it('refuses a row naming both a post and a message, or neither', async () => {
    const author = await makeUser('user');
    const reporter = await makeUser('user');
    const thread = await prisma.forumThread.create({
      data: {
        section: 'general',
        title: `TestFixture-msgreport-${uid()}`,
        authorId: author.id,
        posts: { create: [{ authorId: author.id, content: 'Words' }] },
      },
      include: { posts: true },
    });
    const message = await messageFrom(author, reporter);
    // Prisma's error crosses the Jest realm boundary, so `rejects.toThrow` cannot
    // see it as an Error; the shared helper reads the SQLSTATE and constraint name.
    expect(
      await prismaRejectionOf(
        prisma.forumReport.create({
          data: {
            postId: thread.posts[0].id,
            messageId: message.id,
            reporterId: reporter.id,
            reason: 'spamOrSelling',
          },
        }),
      ),
    ).toBe('23514 on forum_reports_one_target_check');
    expect(
      await prismaRejectionOf(
        prisma.forumReport.create({ data: { reporterId: reporter.id, reason: 'spamOrSelling' } }),
      ),
    ).toBe('23514 on forum_reports_one_target_check');
  });
});
