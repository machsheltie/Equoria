/** Real HTTP and database coverage for retries on staff ticket writes. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from '@jest/globals';
import { setTimeout as delay } from 'node:timers/promises';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import {
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  checkIn,
  createTargetFactory,
  createUserFactory,
  preparePost,
  post,
  removeTicketEmails,
  settledTicketEmails,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';

const tickets = `${staffApi}/tickets`;
const busyMessage = 'The server is busy right now, please retry in a moment.';
const { makeUser, createdUserIds } = createUserFactory('stticketbusy');
const { makePost, removeTargets } = createTargetFactory('StaffTicketBusy');
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
let admin;
let moderator;
let filer;
let targetPost;
let adminDevice;
let filerDevice;

const ticketScope = () => ({ filedById: { in: createdUserIds } });
const ticketBells = ticketId => ({
  type: { in: ['staffTicket', 'staffTicketUpdate'] },
  payload: { path: ['ticketId'], equals: ticketId },
});

beforeAll(async () => {
  const users = { in: createdUserIds };
  cleanup.add(() => removeTicketEmails(ticketScope()), 'ticket emails');
  cleanup.add(async () => {
    const rows = await prisma.staffTicket.findMany({ where: ticketScope(), select: { id: true } });
    for (const { id } of rows) {
      await prisma.notification.deleteMany({ where: ticketBells(id) });
    }
  }, 'ticket notifications');
  cleanup.add(() => prisma.staffTicket.deleteMany({ where: ticketScope() }), 'tickets');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: users } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: users } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: users } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: users } }), 'refresh tokens');
  cleanup.add(removeTargets, 'target post');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');

  admin = await makeUser('admin');
  moderator = await makeUser('moderator');
  filer = await makeUser('moderator');
  targetPost = await makePost(await makeUser('user'));
  startEmailCapture();
  try {
    adminDevice = await checkIn(admin);
    filerDevice = await checkIn(filer);
  } finally {
    stopEmailCapture();
  }
});

beforeEach(() => startEmailCapture());
afterEach(() => stopEmailCapture());
afterAll(() => cleanup.run(), 60_000);

const ticketFields = () => ({
  targetType: 'post',
  targetId: String(targetPost.id),
  category: `Needs review ${uid()}`,
  note: 'A moderator report',
});

const makeTicket = () => prisma.staffTicket.create({ data: { filedById: moderator.id, ...ticketFields() } });

const lockModerator = tx => tx.$queryRaw`SELECT id FROM "User" WHERE id = ${moderator.id} FOR UPDATE`;

async function sendWhileLocked(lock, send) {
  const barrier = await openRowLockBarrier(barrierClient, lock);
  const pending = Promise.resolve().then(send);
  // Handle a rejected request while the lock is still held.
  const settled = Promise.allSettled([pending]);
  try {
    // Observe the lock wait before holding it beyond Prisma's 5-second deadline.
    // The database query may have to unblock before Prisma can report its timeout.
    await waitForBlockedSessions(barrierClient, barrier.pid, 1, 8_000);
    await delay(5_500);
  } finally {
    try {
      await barrier.release();
    } finally {
      await settled;
    }
  }
  return pending;
}

const expectBusy = response => {
  expect(response.status).toBe(503);
  expect(response.body.message).toBe(busyMessage);
};

const countActions = (actor, capability, ticketId) =>
  prisma.staffActionLog.count({
    where: { actorId: actor.id, capability, ...(ticketId && { targetId: String(ticketId) }) },
  });

it('rolls back a busy filing and saves one ticket when the moderator tries again', async () => {
  const body = ticketFields();
  const send = await preparePost(tickets, filer, body, filerDevice);
  const filedBy = { filedById: filer.id };
  const payload = { path: ['category'], equals: body.category };
  const adminBells = { userId: admin.id, type: 'staffTicket', payload };
  const adminEmails = { recipientId: admin.id, templateKey: 'staffTicket', payload };

  // Filing locks the accounts, then the fixture post, before it writes anything.
  const lockPost = tx => tx.$queryRaw`SELECT id FROM "ForumPost" WHERE id = ${targetPost.id} FOR UPDATE`;
  expectBusy(await sendWhileLocked(lockPost, send));
  expect(await prisma.staffTicket.count({ where: filedBy })).toBe(0);
  expect(await countActions(filer, 'ticket.file')).toBe(0);
  expect(await prisma.notification.count({ where: adminBells })).toBe(0);
  expect(await prisma.emailOutbox.count({ where: adminEmails })).toBe(0);

  const response = await post(tickets, filer, body, filerDevice);
  expect(response.status).toBe(201);
  const { id } = response.body.ticket;
  expect(response.body.ticket).toMatchObject({ ...body, filedById: filer.id, status: 'open' });
  expect(await prisma.staffTicket.findMany({ where: filedBy, select: { id: true } })).toEqual([{ id }]);
  expect(await countActions(filer, 'ticket.file', id)).toBe(1);
  expect(await prisma.notification.count({ where: adminBells })).toBe(1);
  expect((await settledTicketEmails(id)).filter(row => row.recipientId === admin.id)).toHaveLength(1);
}, 25_000);

it('rolls back a busy reply and saves one reply when the admin tries again', async () => {
  const ticket = await makeTicket();
  const url = `${tickets}/${ticket.id}/replies`;
  const body = { body: 'More information for the reviewers' };
  const send = await preparePost(url, admin, body, adminDevice);
  const replies = { ticketId: ticket.id };
  const filerBells = { ...ticketBells(ticket.id), userId: moderator.id };

  // The reply locks its writer and the filer before it writes anything.
  expectBusy(await sendWhileLocked(lockModerator, send));
  expect(await prisma.staffTicketReply.count({ where: replies })).toBe(0);
  expect(await countActions(admin, 'ticket.reply', ticket.id)).toBe(0);
  expect(await prisma.notification.count({ where: filerBells })).toBe(0);

  const response = await post(url, admin, body, adminDevice);
  expect(response.status).toBe(201);
  expect(await prisma.staffTicketReply.findMany({ where: replies, select: { id: true, body: true } })).toEqual([
    { id: response.body.reply.id, ...body },
  ]);
  expect(await countActions(admin, 'ticket.reply', ticket.id)).toBe(1);
  expect(await prisma.notification.count({ where: filerBells })).toBe(1);
}, 25_000);

it('rolls back a busy status change and records it once when the admin tries again', async () => {
  const ticket = await makeTicket();
  const url = `${tickets}/${ticket.id}/status`;
  const body = { status: 'resolved' };
  const send = await preparePost(url, admin, body, adminDevice);
  const where = { id: ticket.id };

  // setStatus has already written the status and audit log when it locks the filer.
  expectBusy(await sendWhileLocked(lockModerator, send));
  expect(await prisma.staffTicket.findUnique({ where })).toMatchObject({ status: 'open' });
  expect(await countActions(admin, 'ticket.resolve', ticket.id)).toBe(0);
  expect(await prisma.notification.count({ where: ticketBells(ticket.id) })).toBe(0);

  const response = await post(url, admin, body, adminDevice);
  expect(response.status).toBe(200);
  expect(response.body.ticket).toMatchObject({ id: ticket.id, status: 'resolved' });
  expect(await prisma.staffTicket.findUnique({ where })).toMatchObject({ status: 'resolved' });
  expect(await countActions(admin, 'ticket.resolve', ticket.id)).toBe(1);
  expect(await prisma.notification.count({ where: ticketBells(ticket.id) })).toBe(1);
}, 25_000);
