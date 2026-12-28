/**
 * Who hears about a ticket — real HTTP, real DB (STAFF-CR-11).
 * Security gate: file-name token `Authz`.
 *
 * A filer who is no longer a moderator gets no staff bells: the recipient is
 * chosen from the filer's current role, read inside the reply or status
 * transaction after the ticket row is held, so a demotion that lands while
 * the change waits is seen. Demotion itself deletes the account's unread
 * staff-ticket bells in the role-change transaction; read bells and every
 * other kind of notification are left alone.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { deleteUnreadNotificationsTx } from '../../../utils/notificationService.mjs';
import {
  staffApi,
  checkIn,
  createTargetFactory,
  createUserFactory,
  post,
  preparePost,
  raceUnderLock,
  startEmailCapture,
  stopEmailCapture,
  uid,
  removeTicketEmails,
} from './helpers/staffFixtures.mjs';

const TICKETS = `${staffApi}/tickets`;
const staffBellTypes = ['staffTicket', 'staffTicketUpdate'];

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('stbellto');
const { makePost, removeTargets } = createTargetFactory('StaffBellTo');

let admin;
let adminDevice;
// Owner ruling q76 (Equoria-i1hgt): only the owner changes staff roles.
let owner;
let ownerDevice;

beforeAll(async () => {
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => removeTicketEmails({ filedById: scope() }), 'ticket emails');
  cleanup.add(() => prisma.staffTicket.deleteMany({ where: { filedById: scope() } }), 'tickets');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => removeTargets(), 'posts');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  startEmailCapture();
  admin = await makeUser('admin');
  adminDevice = await checkIn(admin);
  owner = await makeUser('owner');
  ownerDevice = await checkIn(owner);
  stopEmailCapture();
});

afterAll(() => cleanup.run(), 60_000);

beforeEach(() => startEmailCapture());

afterEach(() => stopEmailCapture());

async function filedTicket() {
  const mod = await makeUser('moderator');
  const ticket = await prisma.staffTicket.create({
    data: {
      filedById: mod.id,
      targetType: 'post',
      targetId: '1',
      category: 'Recipient fixture',
      note: `note ${uid()}`,
    },
  });
  return { mod, ticket };
}

const demotePath = mod => `${staffApi}/roles/${mod.id}`;
const demote = mod => post(demotePath(mod), owner, { role: 'user', reason: 'Stepping down' }, ownerDevice);

const staffBells = userId => prisma.notification.findMany({ where: { userId, type: { in: staffBellTypes } } });

describe('A filer who is no longer a moderator', () => {
  it('gets no bell for a status change or an admin reply', async () => {
    const { mod, ticket } = await filedTicket();
    expect((await demote(mod)).status).toBe(200);

    const status = await post(`${TICKETS}/${ticket.id}/status`, admin, { status: 'resolved' }, adminDevice);
    const reply = await post(`${TICKETS}/${ticket.id}/replies`, admin, { body: 'Closed.' }, adminDevice);

    expect(status.status).toBe(200);
    expect(reply.status).toBe(201);
    expect(await staffBells(mod.id)).toEqual([]);
    // The changes themselves still stand and are logged.
    expect(
      await prisma.staffActionLog.count({
        where: { actorId: admin.id, targetType: 'ticket', targetId: String(ticket.id) },
      }),
    ).toBe(2);
  });

  it('still gets bells while a moderator', async () => {
    const { mod, ticket } = await filedTicket();

    await post(`${TICKETS}/${ticket.id}/status`, admin, { status: 'inProgress' }, adminDevice);
    await post(`${TICKETS}/${ticket.id}/replies`, admin, { body: 'Looking.' }, adminDevice);

    expect(await staffBells(mod.id)).toHaveLength(2);
  });

  it.each([
    ['a status change', ticket => [`${TICKETS}/${ticket.id}/status`, { status: 'resolved' }]],
    ['an admin reply', ticket => [`${TICKETS}/${ticket.id}/replies`, { body: 'Done.' }]],
  ])('gets no bell from %s that waited while the demotion committed', async (_label, request) => {
    const { mod, ticket } = await filedTicket();
    const [url, body] = request(ticket);
    const sendChange = await preparePost(url, admin, body, adminDevice);
    const sendDemotion = await preparePost(demotePath(mod), owner, { role: 'user', reason: 'Gone' }, ownerDevice);

    // The change queues on the held ticket row; the demotion does not touch
    // that row, so it commits first. The change then reads the filer fresh.
    const [change, demotion] = await raceUnderLock(
      tx => tx.$queryRaw`SELECT id FROM staff_tickets WHERE id = ${ticket.id} FOR UPDATE`,
      [sendChange, sendDemotion],
    );

    expect(demotion.status).toBe(200);
    expect([200, 201]).toContain(change.status);
    expect((await prisma.user.findUnique({ where: { id: mod.id } })).role).toBe('user');
    expect(await staffBells(mod.id)).toEqual([]);
  });
});

// Equoria-eo4hx: a filing and a filer's reply tell every admin and the owner.
// An admin account removed while that write runs (in CI, another suite's
// fixture admin being cleaned up) must leave the ticket working: it is passed
// over, not a foreign-key failure and a 500.
describe('An admin account removed while the admins are being told', () => {
  const removedWhileWaiting = async send => {
    const leaving = await makeUser('admin');
    const [res] = await raceUnderLock(tx => tx.user.delete({ where: { id: leaving.id } }), [send]);
    return { res, leaving };
  };

  it('still files the ticket and tells the admins who remain', async () => {
    const mod = await makeUser('moderator');
    const modDevice = await checkIn(mod);
    const subject = await makePost(await makeUser('user'));
    const send = await preparePost(
      TICKETS,
      mod,
      { targetType: 'post', targetId: String(subject.id), category: 'Needs the admin', note: `n ${uid()}` },
      modDevice,
    );

    const { res, leaving } = await removedWhileWaiting(send);

    expect(res.status).toBe(201);
    const ticketId = res.body.ticket.id;
    expect(await prisma.staffTicket.count({ where: { id: ticketId } })).toBe(1);
    const told = await prisma.notification.findMany({ where: { userId: admin.id, type: 'staffTicket' } });
    expect(told.filter(n => n.payload.ticketId === ticketId)).toHaveLength(1);
    expect(await prisma.notification.count({ where: { userId: leaving.id } })).toBe(0);
    expect(await prisma.emailOutbox.count({ where: { recipientId: leaving.id } })).toBe(0);
  });

  it("still saves the filer's reply and tells the admins who remain", async () => {
    const { mod, ticket } = await filedTicket();
    const modDevice = await checkIn(mod);
    const send = await preparePost(`${TICKETS}/${ticket.id}/replies`, mod, { body: 'More detail.' }, modDevice);

    const { res, leaving } = await removedWhileWaiting(send);

    expect(res.status).toBe(201);
    expect(await prisma.staffTicketReply.count({ where: { ticketId: ticket.id, authorId: mod.id } })).toBe(1);
    const told = await prisma.notification.findMany({ where: { userId: admin.id, type: 'staffTicketUpdate' } });
    expect(told.filter(n => n.payload.ticketId === ticket.id)).toHaveLength(1);
    expect(await prisma.notification.count({ where: { userId: leaving.id } })).toBe(0);
  });
});

// Equoria-eo4hx (Codex desk-round-1203b): an admin whose staff role is removed
// while a filing or a filer's reply is telling the admins must not keep a
// staff-only bell (STAFF-CR-11), whichever of the two commits first. The role
// removal is a role-only update plus the demotion's own cleanup of unread
// staff bells (deleteUnreadNotificationsTx). The office refuses to demote an
// admin, so it is written here directly; the lock it takes is the same.
describe('An admin whose staff role is removed while the admins are being told', () => {
  const removeStaffRole = async (tx, user) => {
    await tx.user.update({ where: { id: user.id }, data: { role: 'user' } });
    await deleteUnreadNotificationsTx(tx, user.id, staffBellTypes);
  };

  const prepareFiling = async () => {
    const mod = await makeUser('moderator');
    const modDevice = await checkIn(mod);
    const subject = await makePost(await makeUser('user'));
    return preparePost(
      TICKETS,
      mod,
      { targetType: 'post', targetId: String(subject.id), category: 'Needs the admin', note: `n ${uid()}` },
      modDevice,
    );
  };

  it('a filing that waited for the role change leaves them out', async () => {
    const leaving = await makeUser('admin');
    const send = await prepareFiling();

    // The role change holds its row lock, uncommitted, while the filing runs.
    const [res] = await raceUnderLock(tx => removeStaffRole(tx, leaving), [send]);

    expect(res.status).toBe(201);
    expect((await prisma.user.findUnique({ where: { id: leaving.id } })).role).toBe('user');
    expect(await staffBells(leaving.id)).toEqual([]);
    expect(await prisma.emailOutbox.count({ where: { recipientId: leaving.id } })).toBe(0);
    const told = await prisma.notification.findMany({ where: { userId: admin.id, type: 'staffTicket' } });
    expect(told.filter(n => n.payload.ticketId === res.body.ticket.id)).toHaveLength(1);
  });

  it("a filer's reply that waited for the role change leaves them out", async () => {
    const leaving = await makeUser('admin');
    const { mod, ticket } = await filedTicket();
    const modDevice = await checkIn(mod);
    const send = await preparePost(`${TICKETS}/${ticket.id}/replies`, mod, { body: 'More.' }, modDevice);

    const [res] = await raceUnderLock(tx => removeStaffRole(tx, leaving), [send]);

    expect(res.status).toBe(201);
    expect(await staffBells(leaving.id)).toEqual([]);
    const told = await prisma.notification.findMany({ where: { userId: admin.id, type: 'staffTicketUpdate' } });
    expect(told.filter(n => n.payload.ticketId === ticket.id)).toHaveLength(1);
  });

  it('a role change that starts while a filing holds the admins waits for it, then clears the bell', async () => {
    const leaving = await makeUser('admin');
    // Sorts after every other admin, code unit by code unit, so the filing
    // holds `leaving` (and the rest) while it waits for this one.
    const last = await makeUser('admin', { id: `zzzz-eo4hx-${uid()}${uid()}` });
    const send = await prepareFiling();
    const sendRoleChange = () => prisma.$transaction(tx => removeStaffRole(tx, leaving));

    // The holder keeps the last admin's row; the filing queues on it. The role
    // change then starts: it must queue behind the filing, not commit past it.
    const [res] = await raceUnderLock(
      tx => tx.$queryRaw`SELECT id FROM "User" WHERE id = ${last.id} FOR UPDATE`,
      [send, sendRoleChange],
    );

    expect(res.status).toBe(201);
    expect((await prisma.user.findUnique({ where: { id: leaving.id } })).role).toBe('user');
    expect(await staffBells(leaving.id)).toEqual([]);
    const told = await prisma.notification.findMany({ where: { userId: last.id, type: 'staffTicket' } });
    expect(told.filter(n => n.payload.ticketId === res.body.ticket.id)).toHaveLength(1);
  });
});

describe('Demotion', () => {
  it("deletes the account's unread staff bells and keeps read ones and other notifications", async () => {
    const { mod, ticket } = await filedTicket();
    await post(`${TICKETS}/${ticket.id}/status`, admin, { status: 'inProgress' }, adminDevice);
    await post(`${TICKETS}/${ticket.id}/replies`, admin, { body: 'Looking.' }, adminDevice);
    const unread = await staffBells(mod.id);
    expect(unread).toHaveLength(2);
    const read = await prisma.notification.create({
      data: { userId: mod.id, type: 'staffTicketUpdate', payload: { ticketId: ticket.id }, isRead: true },
    });
    const unrelated = await prisma.notification.create({
      data: { userId: mod.id, type: 'foalBorn', payload: { horseId: 1 } },
    });
    // Another account's unread staff bell is not touched.
    const adminBell = await prisma.notification.create({
      data: { userId: admin.id, type: 'staffTicket', payload: { ticketId: ticket.id } },
    });

    expect((await demote(mod)).status).toBe(200);

    const left = await prisma.notification.findMany({ where: { userId: mod.id }, orderBy: { id: 'asc' } });
    expect(left.map(n => n.id).sort()).toEqual([read.id, unrelated.id].sort());
    expect(await prisma.notification.findUnique({ where: { id: adminBell.id } })).not.toBeNull();
  });

  it('leaves the bells in place when the demotion is refused', async () => {
    const { mod, ticket } = await filedTicket();
    await post(`${TICKETS}/${ticket.id}/replies`, admin, { body: 'Looking.' }, adminDevice);
    expect((await demote(mod)).status).toBe(200);
    await prisma.user.update({ where: { id: mod.id }, data: { role: 'moderator' } });
    const bell = await prisma.notification.create({
      data: { userId: mod.id, type: 'staffTicketUpdate', payload: { ticketId: ticket.id } },
    });

    // No reason: refused before any write.
    const refused = await post(demotePath(mod), owner, { role: 'user' }, ownerDevice);

    expect(refused.status).toBe(400);
    expect(await prisma.notification.findUnique({ where: { id: bell.id } })).not.toBeNull();
  });
});
