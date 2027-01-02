/**
 * Staff tickets while a payment holds a staff account (Equoria-qtkfo).
 *
 * A payment holds its player's account FOR NO KEY UPDATE until it commits. Two ticket actions
 * waited for it without needing to, and past the transaction limit answered "busy":
 * - a ticket about a horse, show or post whose number is malformed. It can never name anything, so
 *   it is now refused before any account is locked;
 * - a reply, when the payment is on the writer's own account. Saving the reply only needs that
 *   account to stay (FOR KEY SHARE), which a payment allows. The filer, whose role decides whether
 *   they are told, is still locked FOR SHARE.
 *
 * Both accounts of a reply are still locked lowest id first, whichever of them that is.
 *
 * Nothing is timed: the account is held until the request has answered, or waits for a lock.
 *
 * Real HTTP, real DB. No mocks.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import {
  checkIn,
  createUserFactory,
  preparePost,
  raceUnderLock,
  removeTicketEmails,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('stheldacct');
const tickets = `${staffApi}/tickets`;
// One admin whose id sorts before every filer here, and one whose id sorts after.
const admins = {};
let filer;
let filerDevice;

beforeAll(async () => {
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => removeTicketEmails({ filedById: scope() }), 'ticket emails');
  cleanup.add(() => prisma.staffTicket.deleteMany({ where: { filedById: scope() } }), 'tickets');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  startEmailCapture();
  try {
    for (const [place, first] of [
      ['before', '0'],
      ['after', 'f'],
    ]) {
      const account = await makeUser('admin', { id: `${first}${randomUUID().slice(1)}` });
      admins[place] = { account, device: await checkIn(account) };
    }
    filer = await makeUser('moderator', { id: `8${randomUUID().slice(1)}` });
    filerDevice = await checkIn(filer);
  } finally {
    stopEmailCapture();
  }
}, 60_000);

beforeEach(() => startEmailCapture());
afterEach(() => stopEmailCapture());
afterAll(() => cleanup.run(), 60_000);

/** What a payment on this account holds until it commits. */
const payment =
  ({ id }) =>
  tx =>
    tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR NO KEY UPDATE`;

/**
 * Send a request while `lock` is held. Once it has answered or waits for a lock, and with `lock`
 * still held, note which of the two it was and run `look`.
 */
async function sendWhileHeld(lock, send, look = async () => undefined) {
  let answered = false;
  let answeredWhileHeld;
  const [response, seen] = await raceUnderLock(lock, [
    async () => {
      const answer = await send();
      answered = true;
      return answer;
    },
    async () => {
      answeredWhileHeld = answered;
      return look();
    },
  ]);
  return { answeredWhileHeld, response, seen };
}

const makeTicket = () =>
  prisma.staffTicket.create({
    data: {
      filedById: filer.id,
      targetType: 'user',
      targetId: filer.id,
      category: 'Needs the admin',
      note: 'A moderator report',
    },
  });

const replyAs = ({ account, device }, ticket, body) =>
  preparePost(`${tickets}/${ticket.id}/replies`, account, { body }, device);

const savedReplies = async ticket =>
  (await prisma.staffTicketReply.findMany({ where: { ticketId: ticket.id } })).map(r => [r.authorId, r.body]);

const filerBells = ticket =>
  prisma.notification.count({
    where: { userId: filer.id, type: 'staffTicketUpdate', payload: { path: ['ticketId'], equals: ticket.id } },
  });

describe('a ticket with a malformed number while a payment holds an admin (Equoria-qtkfo)', () => {
  it.each(['horse', 'show', 'post'])('%s 007: refused at once, writing nothing', async targetType => {
    const before = await prisma.staffTicket.count({ where: { filedById: filer.id } });
    const send = await preparePost(
      tickets,
      filer,
      { targetType, targetId: '007', category: 'Needs the admin', note: 'A moderator report' },
      filerDevice,
    );

    const { answeredWhileHeld, response } = await sendWhileHeld(payment(admins.before.account), send);

    expect({ answeredWhileHeld, status: response.status, body: response.body }).toEqual({
      answeredWhileHeld: true,
      status: 404,
      body: { success: false, message: 'Nothing by that ID', code: 'noTarget' },
    });
    expect(await prisma.staffTicket.count({ where: { filedById: filer.id } })).toBe(before);
  });
});

describe("an admin's reply and its two accounts (Equoria-qtkfo)", () => {
  it.each(['before', 'after'])(
    'a payment on the account of the writer, whose id sorts %s the filer: the reply is saved at once',
    async place => {
      const writer = admins[place];
      const ticket = await makeTicket();
      const body = `Looking into it ${uid()}`;
      const send = await replyAs(writer, ticket, body);

      const { answeredWhileHeld, response } = await sendWhileHeld(payment(writer.account), send);

      expect({ answeredWhileHeld, status: response.status }).toEqual({ answeredWhileHeld: true, status: 201 });
      expect(await savedReplies(ticket)).toEqual([[writer.account.id, body]]);
      expect(await filerBells(ticket)).toBe(1);
    },
  );

  /** Whether another transaction could take this account now, for a delete or for a payment. */
  const free = async ({ id }) => ({
    toDelete: (await prisma.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR UPDATE SKIP LOCKED`).length === 1,
    toPay:
      (await prisma.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR NO KEY UPDATE SKIP LOCKED`).length === 1,
  });

  it.each([
    {
      place: 'before',
      name: 'the writer sorts first: held, but free for a payment, while the reply waits for the filer',
      accounts: writer => ({ first: writer, second: filer }),
      firstIs: { toDelete: false, toPay: true },
    },
    {
      place: 'after',
      name: 'the filer sorts first: held against every change while the reply waits for the writer',
      accounts: writer => ({ first: filer, second: writer }),
      firstIs: { toDelete: false, toPay: false },
    },
  ])('$name', async ({ place, accounts, firstIs }) => {
    const writer = admins[place];
    const { first, second } = accounts(writer.account);
    const ticket = await makeTicket();
    const body = `Looking into it ${uid()}`;
    const send = await replyAs(writer, ticket, body);

    const { answeredWhileHeld, response, seen } = await sendWhileHeld(
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${second.id} FOR UPDATE`,
      send,
      () => free(first),
    );

    expect({ answeredWhileHeld, firstIs: seen, status: response.status }).toEqual({
      answeredWhileHeld: false,
      firstIs,
      status: 201,
    });
    expect(await savedReplies(ticket)).toEqual([[writer.account.id, body]]);
    expect(await filerBells(ticket)).toBe(1);
  });
});
