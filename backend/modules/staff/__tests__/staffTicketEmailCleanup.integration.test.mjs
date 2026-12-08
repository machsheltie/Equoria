/**
 * The ticket-email cleanup every staff-ticket suite runs (Equoria-h72ge).
 *
 * Filing a ticket queues an email for every verified admin and owner in the
 * database, so one suite's tickets hold outbox rows addressed to another
 * suite's staff. When both suites tear down at once, the same rows are deleted
 * twice over: by this suite through removeTicketEmails, and by the other
 * through the cascade from its own users' deletion, one user at a time, in
 * its own order. A single statement over all of a ticket's emails holds the
 * rows it has already deleted while it waits for the next one, so the two
 * orders cross and Postgres kills one side with 40P01 (CI run 47939940885:
 * staffTicketsAuthz against payrollDiagnosticsAuthz in the security gate).
 *
 * Real Postgres, two sessions, no timers: a second session plays the other
 * suite's teardown. It deletes the recipient whose email the cleanup reaches
 * last, the cleanup is seen queued behind it, then it deletes the recipient
 * whose email the cleanup reaches first.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { ticketEmailKey } from '../services/ticketEmailOutbox.mjs';
import { createUserFactory, removeTicketEmails } from './helpers/staffFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('staffticketclean');
const barrierClient = createBarrierClient();
const ticketIds = [];

// A user id that sorts before (00000000-) or after (ffffffff-) every other
// one, so a recipient's place in the cleanup's scan is known in advance.
const idStartingWith = head => `${head}-${crypto.randomUUID().slice(9)}`;

beforeAll(() => {
  const tickets = () => ({ id: { in: ticketIds } });
  cleanup.add(() => removeTicketEmails(tickets()), 'ticket emails');
  cleanup.add(() => prisma.staffTicket.deleteMany({ where: tickets() }), 'tickets');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }), 'users');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
});

afterAll(() => cleanup.run(), 60_000);

describe('removeTicketEmails beside another suite deleting its own staff', () => {
  it('never holds one email while it waits for another, so the two teardowns cannot deadlock', async () => {
    const filer = await makeUser('moderator');
    // The other suite's two staff, first and last in id order.
    const first = await makeUser('user', { id: idStartingWith('00000000') });
    const last = await makeUser('user', { id: idStartingWith('ffffffff') });
    const ticket = await prisma.staffTicket.create({
      data: {
        filedById: filer.id,
        targetType: 'user',
        targetId: filer.id,
        category: 'Cleanup order',
        note: 'private note',
      },
    });
    ticketIds.push(ticket.id);
    // As a filing leaves them once delivered: one row per recipient, written
    // in id order in one statement.
    await prisma.emailOutbox.createMany({
      data: [first, last].map(recipient => ({
        idempotencyKey: ticketEmailKey(ticket.id, recipient.id),
        recipientId: recipient.id,
        templateKey: 'staffTicket',
        payload: { ticketId: ticket.id, category: ticket.category, filedBy: filer.username },
        status: 'sent',
        attempts: 1,
        sentAt: new Date(),
      })),
    });
    // Both the heap and the key index hold `first`'s email before `last`'s,
    // so any single-statement delete reaches `first`'s email first.
    const heapOrder = await prisma.$queryRaw`
      SELECT "recipientId" FROM email_outbox
      WHERE "idempotencyKey" IN (${ticketEmailKey(ticket.id, first.id)}, ${ticketEmailKey(ticket.id, last.id)})
      ORDER BY ctid`;
    expect(heapOrder.map(row => row.recipientId)).toEqual([first.id, last.id]);

    // The other suite's teardown: its user deletion cascades to the emails.
    let holderPid = null;
    let armed;
    const isArmed = new Promise(resolve => {
      armed = resolve;
    });
    let proceed;
    const mayProceed = new Promise(resolve => {
      proceed = resolve;
    });
    const otherTeardown = barrierClient.$transaction(
      async tx => {
        holderPid = Number((await tx.$queryRaw`SELECT pg_backend_pid()::int AS pid`)[0].pid);
        await tx.user.deleteMany({ where: { id: last.id } });
        armed();
        await mayProceed;
        await tx.user.deleteMany({ where: { id: first.id } });
      },
      { maxWait: 20_000, timeout: 60_000 },
    );
    const otherOutcome = otherTeardown.then(
      () => null,
      error => error,
    );
    await Promise.race([
      isArmed,
      otherOutcome.then(error => {
        throw error ?? new Error('the other teardown ended before it deleted its first user');
      }),
    ]);

    const appSessions = await appPoolSessionPids(prisma);
    const cleaning = removeTicketEmails({ id: ticket.id }).then(
      () => null,
      error => error,
    );
    // The cleanup reached `last`'s email and is queued behind the other teardown.
    await waitForBlockedSessions(barrierClient, holderPid, 1, 15_000, { among: appSessions });
    proceed();

    const [cleanupError, otherError] = await Promise.all([cleaning, otherOutcome]);
    expect(otherError?.message ?? null).toBeNull();
    expect(cleanupError?.message ?? null).toBeNull();
    expect(
      await prisma.emailOutbox.count({
        where: { idempotencyKey: { startsWith: `staffTicket:${ticket.id}:` } },
      }),
    ).toBe(0);
    expect(await prisma.user.count({ where: { id: { in: [first.id, last.id] } } })).toBe(0);
  });
});
