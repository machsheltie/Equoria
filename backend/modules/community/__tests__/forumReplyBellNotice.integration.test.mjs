/**
 * forumReplyBellNotice.integration.test.mjs (Equoria-ujc2q)
 *
 * Real-DB coverage: a reply to a player's forum thread leaves a durable bell
 * notice for the thread's writer, not only the live nudge, so a writer who is
 * offline still learns of it. No mocks: real controller, real prisma.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createPost } from '../controllers/forumController.mjs';

const codeNames = /forumReply|threadId|postId|replierId|undefined|null|\[object/;

describe('INTEGRATION: forum reply leaves a bell notice (Equoria-ujc2q)', () => {
  let writer;
  let replier;
  let blockedReplier;
  let mutedReplier;
  let thread;
  const cleanup = createCleanupTracker();

  async function makeUser(tag) {
    const suffix = randomBytes(4).toString('hex');
    return prisma.user.create({
      data: {
        emailVerified: true,
        email: `ujc2q-${tag}-${suffix}@test.com`,
        username: `ujc2q${tag}${suffix}`,
        password: 'irrelevant-hash',
        firstName: 'Forum',
        lastName: tag,
      },
    });
  }

  async function postReply(actingUserId, content) {
    const req = { params: { id: String(thread.id) }, body: { content }, user: { id: actingUserId } };
    let status = 200;
    const res = {
      status(code) {
        status = code;
        return this;
      },
      json() {
        return this;
      },
    };
    await createPost(req, res);
    return status;
  }

  const bellsFor = userId => prisma.notification.findMany({ where: { userId, type: 'forumReply' } });

  beforeAll(async () => {
    writer = await makeUser('Writer');
    replier = await makeUser('Replier');
    blockedReplier = await makeUser('Blocked');
    mutedReplier = await makeUser('Muted');
    await prisma.playerBlock.createMany({
      data: [
        { blockerId: writer.id, blockedId: blockedReplier.id, kind: 'block' },
        { blockerId: writer.id, blockedId: mutedReplier.id, kind: 'mute' },
      ],
    });
    thread = await prisma.forumThread.create({
      data: {
        section: 'general',
        title: 'TestFixture-ujc2q thread',
        authorId: writer.id,
        posts: { create: [{ authorId: writer.id, content: 'TestFixture-ujc2q first post' }] },
      },
    });
  }, 60000);

  afterAll(async () => {
    const ids = [writer, replier, blockedReplier, mutedReplier].filter(Boolean).map(u => u.id);
    cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: ids } } }), 'notification');
    cleanup.add(() => prisma.forumPost.deleteMany({ where: { threadId: thread.id } }), 'forumPost');
    cleanup.add(() => prisma.forumThread.deleteMany({ where: { id: thread.id } }), 'forumThread');
    cleanup.add(() => prisma.playerBlock.deleteMany({ where: { blockerId: { in: ids } } }), 'playerBlock');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: ids } } }), 'users');
    await cleanup.run();
  }, 60000);

  it('a reply by another player leaves exactly one plain-English bell notice for the writer', async () => {
    expect(await postReply(replier.id, 'TestFixture-ujc2q reply')).toBe(201);
    const bells = await bellsFor(writer.id);
    expect(bells).toHaveLength(1);
    expect(bells[0].isRead).toBe(false);
    const { message } = bells[0].payload;
    expect(message).toContain(replier.username);
    expect(message).toContain('TestFixture-ujc2q thread');
    expect(message).not.toMatch(codeNames);
    expect(bells[0].payload.threadId).toBe(thread.id);
  });

  it('a reply by the writer to their own thread leaves no notice', async () => {
    const before = (await bellsFor(writer.id)).length;
    expect(await postReply(writer.id, 'TestFixture-ujc2q self reply')).toBe(201);
    expect((await bellsFor(writer.id)).length).toBe(before);
  });

  it('a reply from a player the writer blocked leaves no notice', async () => {
    const before = (await bellsFor(writer.id)).length;
    // A blocked replier no longer sees the thread, so the reply is refused; either way no notice.
    await postReply(blockedReplier.id, 'TestFixture-ujc2q blocked reply');
    expect((await bellsFor(writer.id)).length).toBe(before);
  });

  it('a reply from a player the writer muted leaves no notice', async () => {
    const before = (await bellsFor(writer.id)).length;
    expect(await postReply(mutedReplier.id, 'TestFixture-ujc2q muted reply')).toBe(201);
    expect((await bellsFor(writer.id)).length).toBe(before);
  });
});
