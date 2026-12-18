/**
 * Equoria-17hnd: two near-simultaneous leadership transfers on one club.
 *
 * transferLeadership used to check "is the caller president?" before its write,
 * outside the transaction, so two transfers from the same president (to two
 * different members) could both pass the check and leave TWO presidents.
 *
 * Real controller, real database, no mocks, no seam in production code. The
 * test holds a row lock on the president's membership row (the row every
 * transfer from that president must write), starts the two transfers one at a
 * time, and releases only once both are queued behind the lock (rowLockBarrier). Both
 * requests are therefore genuinely in flight at the same time, with no timing
 * luck. Exactly one must win; the loser is refused with 409.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { transferLeadership } from '../controllers/clubController.mjs';

const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
const userIds = [];
const clubIds = [];

async function makeUser(label) {
  const tag = randomBytes(4).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `race17hnd-${label}-${tag}@test.com`,
      username: `race17hnd${label}${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Club',
      lastName: label,
    },
  });
  userIds.push(user.id);
  return user;
}

async function makeClub(president, members) {
  const club = await prisma.club.create({
    data: {
      name: `TestFixture-17hnd-${randomBytes(4).toString('hex')}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'TestFixture-17hnd leadership race club',
      leaderId: president.id,
      members: {
        create: [{ userId: president.id, role: 'president' }, ...members.map(m => ({ userId: m.id, role: 'member' }))],
      },
    },
  });
  clubIds.push(club.id);
  return club;
}

/** Run the real controller with a minimal req/res double. */
async function doTransfer(clubId, actingUserId, newPresidentId) {
  let status = 200;
  let body;
  const res = {
    status(code) {
      status = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };
  await transferLeadership(
    { params: { id: String(clubId) }, body: { newPresidentId }, user: { id: actingUserId } },
    res,
  );
  return { status, body };
}

beforeAll(() => {
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notification');
  cleanup.add(() => prisma.clubMembership.deleteMany({ where: { clubId: { in: clubIds } } }), 'clubMembership');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'club');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');
});

afterEach(() => {
  // Memory guard: a leak fails loudly at 1.5 GB instead of taking the laptop down.
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(() => cleanup.run(), 30000);

describe('transferLeadership: two transfers raced on one club (Equoria-17hnd)', () => {
  it('lets exactly one win, refuses the loser, and leaves exactly one president', async () => {
    const president = await makeUser('Pres');
    const memberA = await makeUser('MemA');
    const memberB = await makeUser('MemB');
    const club = await makeClub(president, [memberA, memberB]);

    // Hold the president's membership row, queue both transfers behind it
    // (observed via pg_blocking_pids, not a timer), then release.
    const barrier = await openRowLockBarrier(
      barrierClient,
      tx => tx.$queryRaw`
        SELECT id FROM "ClubMembership"
        WHERE "clubId" = ${club.id} AND "userId" = ${president.id} FOR UPDATE`,
    );
    let results;
    let released = false;
    try {
      const inFlight = [doTransfer(club.id, president.id, memberA.id), doTransfer(club.id, president.id, memberB.id)];
      await waitForBlockedSessions(barrierClient, barrier.pid, 2);
      released = true;
      await barrier.release();
      results = await Promise.all(inFlight);
    } finally {
      if (!released) {
        await barrier.release();
      }
    }

    const statuses = results.map(r => r.status).sort();
    const winnerIdx = results.findIndex(r => r.status === 200);
    const loser = results.find(r => r.status !== 200);

    // Persisted state first: this is the invariant the bug breaks.
    const memberships = await prisma.clubMembership.findMany({ where: { clubId: club.id } });
    const presidents = memberships.filter(m => m.role === 'president');
    const clubAfter = await prisma.club.findUnique({ where: { id: club.id } });
    expect(presidents).toHaveLength(1);
    expect(clubAfter.leaderId).toBe(presidents[0].userId);

    expect(statuses).toEqual([200, 409]);
    expect(loser.body.success).toBe(false);
    expect(loser.body.message).toMatch(/leadership/i);

    // The winner is the member the winning request named, and the old
    // president is demoted.
    const winnerId = [memberA.id, memberB.id][winnerIdx];
    expect(presidents[0].userId).toBe(winnerId);
    expect(memberships.find(m => m.userId === president.id).role).toBe('member');
  }, 60_000);
});
