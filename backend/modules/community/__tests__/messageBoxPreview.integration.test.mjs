/**
 * Long messages and the lists that only show how one starts (Equoria-55eo6, Q-DESK-1274): a box
 * of 50 longest messages stays a small answer, an opened message is whole, and no list cuts an
 * emoji in half. Real HTTP, real database.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const run = randomBytes(5).toString('hex');
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const longest = 20_000;
/** One visible character of 11 UTF-16 units. */
const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}';
/** One character to the player, seven bytes on the way: the widest text there is. */
const styled = '\u{1F3F7}\uFE0F';
const cleanup = createCleanupTracker();

let reader;
let writer;
let token;

const makeUser = tag =>
  prisma.user.create({
    data: {
      emailVerified: true,
      email: `msgpreview-${tag}-${run}@test.com`,
      username: `msgpreview${tag}${run}`,
      password: 'irrelevant-hash',
      firstName: 'Msg',
      lastName: 'Preview',
    },
  });
const get = path => request(app).get(`/api/v1${path}`).set('Authorization', `Bearer ${token}`);
const write = (content, subject = 'TestFixture-MsgPreview') =>
  prisma.directMessage.create({
    data: { senderId: writer.id, recipientId: reader.id, subject, content },
  });
const inInbox = async id => {
  const res = await get('/messages/inbox');
  expect(res.status).toBe(200);
  return res.body.data.messages.find(message => message.id === id);
};

beforeAll(async () => {
  reader = await makeUser('a');
  writer = await makeUser('b');
  token = generateTestToken({ id: reader.id, email: reader.email, role: 'user' });
  const both = { in: [reader.id, writer.id] };
  cleanup.add(() => prisma.directMessage.deleteMany({ where: { senderId: both } }), 'messages');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: both } }), 'users');
}, 60_000);

afterAll(() => cleanup.run(), 60_000);
afterEach(async () => {
  await prisma.directMessage.deleteMany({ where: { senderId: { in: [reader.id, writer.id] } } });
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

describe('a message box', () => {
  it.each([
    ['inbox', () => writer.id, () => reader.id],
    ['sent', () => reader.id, () => writer.id],
  ])(
    'answers 50 longest messages in under 100 KB (%s)',
    async (box, senderOf, recipientOf) => {
      await prisma.directMessage.createMany({
        data: Array.from({ length: 50 }, () => ({
          senderId: senderOf(),
          recipientId: recipientOf(),
          subject: 's'.repeat(200),
          content: styled.repeat(longest),
        })),
      });
      const res = await get(`/messages/${box}`);
      expect(res.status).toBe(200);
      expect(res.body.data.messages).toHaveLength(50);
      expect(Buffer.byteLength(res.text)).toBeLessThan(100 * 1024);
    },
    60_000,
  );

  it('sends a short message whole, and the start of a longer one', async () => {
    const short = await write('x'.repeat(120));
    const long = await write('x'.repeat(121));
    expect((await inInbox(short.id)).content).toBe('x'.repeat(120));
    expect((await inInbox(long.id)).content).toBe(`${'x'.repeat(120)}…`);
  });

  it('never cuts a visible character', async () => {
    // The families take units 1 to 11, 12 to 22 and so on: the eleventh would end at 121.
    const families = await write(family.repeat(40));
    const horse = await write(`${'x'.repeat(119)}\u{1F40E}${'y'.repeat(50)}`);
    const flagged = await write(`${'x'.repeat(118)}${styled}${'y'.repeat(50)}`);
    expect((await inInbox(families.id)).content).toBe(`${family.repeat(10)}…`);
    expect((await inInbox(horse.id)).content).toBe(`${'x'.repeat(119)}…`);
    expect((await inInbox(flagged.id)).content).toBe(`${'x'.repeat(118)}…`);
  });

  it('opens the message whole', async () => {
    const message = await write(styled.repeat(longest));
    const res = await get(`/messages/${message.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.message.content === styled.repeat(longest)).toBe(true);
  });
});

describe('the "while you were gone" line of an unread message', () => {
  it('ends before an emoji that does not fit, never inside it', async () => {
    await write(`${'x'.repeat(79)}\u{1F40E} and more`);
    const res = await get('/while-you-were-gone?since=2026-01-01T00:00:00.000Z');
    expect(res.status).toBe(200);
    const line = res.body.data.items.find(item => item.type === 'message');
    expect(line.description).toBe('x'.repeat(79));
  });
});
