/**
 * Reading a ticket's emails once their delivery has finished (Equoria-7ykaq).
 *
 * A filing queues an email for every verified admin and owner in the database,
 * so a ticket holds rows addressed to another suite's staff. When that suite
 * deletes those staff while this one's delivery runs, the database cascade
 * deletes the rows, and until that deletion commits the rows stay locked: the
 * delivery's claim (FOR UPDATE SKIP LOCKED) steps past a locked row by design,
 * leaves it 'pending', and finishes. Read right then, the row looks like a
 * delivery that never happened (CI run 48906160842: staffTicketsAuthz against
 * payrollDiagnosticsAuthz in the security gate), yet a moment later it is gone.
 *
 * Real Postgres, two sessions, no timers: a second session plays the other
 * suite's deletion and is held open while the delivery finishes and the
 * helper reads. A row nothing holds and no delivery took must still fail.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { enqueueTicketEmailsTx, kickTicketEmails, whenTicketEmailKicksFinish } from '../services/ticketEmailOutbox.mjs';
import {
  createUserFactory,
  removeTicketEmails,
  settledTicketEmails,
  whenOutboxRowFree,
} from './helpers/staffFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('staffticketsettle');
const barrierClient = createBarrierClient();
const ticketIds = [];

beforeAll(() => {
  const tickets = () => ({ id: { in: ticketIds } });
  cleanup.add(() => removeTicketEmails(tickets()), 'ticket emails');
  cleanup.add(() => prisma.staffTicket.deleteMany({ where: tickets() }), 'tickets');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
});

afterAll(() => cleanup.run(), 60_000);

/** A ticket and its queued email rows, written as a filing writes them. */
async function fileWithQueuedEmails(recipients) {
  const filer = await makeUser('moderator');
  return prisma.$transaction(async tx => {
    const ticket = await tx.staffTicket.create({
      data: {
        filedById: filer.id,
        targetType: 'user',
        targetId: filer.id,
        category: 'Settle',
        note: 'private note',
      },
    });
    ticketIds.push(ticket.id);
    const keys = await enqueueTicketEmailsTx(tx, recipients, {
      ticketId: ticket.id,
      category: ticket.category,
      filedBy: filer.username,
    });
    return { ticket, keys };
  });
}

describe('settledTicketEmails', () => {
  it('waits for another session that is deleting a recipient, then finds that email gone', async () => {
    const staying = await makeUser('admin');
    const leaving = await makeUser('admin');
    const { ticket, keys } = await fileWithQueuedEmails([staying, leaving]);

    // The other suite's teardown: deleting its admin cascades to this ticket's
    // email for that admin and holds the row until the deletion commits.
    const deletion = await openRowLockBarrier(barrierClient, tx => tx.user.deleteMany({ where: { id: leaving.id } }));
    let settling;
    try {
      // The real post-commit delivery: it sends the free row and, finding the
      // other row locked, steps past it and finishes.
      kickTicketEmails(keys);
      await whenTicketEmailKicksFinish();
      const leftBehind = await prisma.emailOutbox.findMany({
        where: { idempotencyKey: { startsWith: `staffTicket:${ticket.id}:` } },
        orderBy: { id: 'asc' },
      });
      expect(leftBehind.map(row => [row.recipientId, row.status])).toEqual([
        [staying.id, 'sent'],
        [leaving.id, 'pending'],
      ]);

      const appSessions = await appPoolSessionPids(prisma);
      settling = settledTicketEmails(ticket.id).then(
        rows => ({ rows }),
        error => ({ error }),
      );
      // Queued behind the other session's deletion, not failed against it.
      await Promise.race([
        waitForBlockedSessions(barrierClient, deletion.pid, 1, 15_000, { among: appSessions }),
        settling.then(outcome => {
          throw outcome.error ?? new Error('the emails were read while the other session still held one');
        }),
      ]);
    } finally {
      await deletion.release();
    }

    const { rows, error } = await settling;
    expect(error?.message ?? null).toBeNull();
    expect(rows.map(row => [row.recipientId, row.status])).toEqual([[staying.id, 'sent']]);
  });

  it('fails loudly, naming the row, when another session never lets go of it', async () => {
    const staying = await makeUser('admin');
    const leaving = await makeUser('admin');
    const { ticket } = await fileWithQueuedEmails([staying, leaving]);
    const held = await prisma.emailOutbox.findFirst({
      where: { idempotencyKey: { startsWith: `staffTicket:${ticket.id}:` }, recipientId: leaving.id },
    });

    // The abandoned teardown: deleting the admin cascades to the row and the
    // transaction is never ended while the helper waits.
    const deletion = await openRowLockBarrier(barrierClient, tx => tx.user.deleteMany({ where: { id: leaving.id } }));
    try {
      await expect(whenOutboxRowFree(held.id, 400)).rejects.toThrow(
        `email_outbox row ${held.id} is still held by another session after 400 ms`,
      );
    } finally {
      await deletion.release();
    }

    // The timed-out wait gave its connection back: the helper works once the row is free.
    await expect(whenOutboxRowFree(held.id, 400)).resolves.toBeUndefined();

    // No delivery ran for this ticket: settle the test's own rows so the teardown's wait finds nothing in flight.
    await prisma.emailOutbox.updateMany({
      where: { idempotencyKey: { startsWith: `staffTicket:${ticket.id}:` } },
      data: { status: 'cancelled' },
    });
  });

  it('still fails at once for an email nothing delivered and nothing holds', async () => {
    const recipient = await makeUser('admin');
    const { ticket } = await fileWithQueuedEmails([recipient]);

    // No delivery ran for this ticket and no session holds its row: a real defect.
    await expect(settledTicketEmails(ticket.id)).rejects.toThrow(
      `ticket ${ticket.id} email left unsettled after its delivery finished`,
    );

    // Settle the test's own row so the teardown's wait finds nothing in flight.
    await prisma.emailOutbox.updateMany({
      where: { idempotencyKey: { startsWith: `staffTicket:${ticket.id}:` } },
      data: { status: 'cancelled' },
    });
  });
});
