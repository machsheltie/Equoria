/**
 * Equoria-x7ty9: a president transfer raced against the new president leaving.
 *
 * leaveClub used to read the member's role outside any transaction, so a
 * transfer to that member could commit just before their membership was
 * deleted and the club ended with NO president. Separately, a transfer whose
 * target left between the controller check and the write failed with a 500.
 *
 * Real controllers, real database, no mocks. The test holds a row lock on the
 * TARGET member's membership row, starts the two requests one at a time in a
 * chosen order (observed via pg_blocking_pids, not a timer), and releases only
 * once both are queued. Whoever queued first runs first, so each order is
 * deterministic.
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
import { leaveClub, transferLeadership } from '../controllers/clubController.mjs';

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
      email: `racex7ty9-${label}-${tag}@test.com`,
      username: `racex7ty9${label}${tag}`,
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
      name: `TestFixture-x7ty9-${randomBytes(4).toString('hex')}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'TestFixture-x7ty9 leadership race club',
      leaderId: president.id,
      members: {
        create: [{ userId: president.id, role: 'president' }, ...members.map(m => ({ userId: m.id, role: 'member' }))],
      },
    },
  });
  clubIds.push(club.id);
  return club;
}

/** Run a real controller with a minimal req/res double. */
async function call(controller, req) {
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
  await controller(req, res);
  return { status, body };
}

const doTransfer = (clubId, actingUserId, newPresidentId) =>
  call(transferLeadership, { params: { id: String(clubId) }, body: { newPresidentId }, user: { id: actingUserId } });
const doLeave = (clubId, userId) => call(leaveClub, { params: { id: String(clubId) }, user: { id: userId } });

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

/**
 * Hold the target's membership row, start `first`, wait until it is queued
 * behind the lock, start `second`, wait until both are queued, then release.
 */
async function raceInOrder(club, target, first, second) {
  const barrier = await openRowLockBarrier(
    barrierClient,
    tx => tx.$queryRaw`
      SELECT id FROM "ClubMembership"
      WHERE "clubId" = ${club.id} AND "userId" = ${target.id} FOR UPDATE`,
  );
  let released = false;
  try {
    const firstPromise = first();
    await waitForBlockedSessions(barrierClient, barrier.pid, 1);
    const secondPromise = second();
    await waitForBlockedSessions(barrierClient, barrier.pid, 2);
    released = true;
    await barrier.release();
    return await Promise.all([firstPromise, secondPromise]);
  } finally {
    if (!released) {
      await barrier.release();
    }
  }
}

async function presidentState(club) {
  const memberships = await prisma.clubMembership.findMany({ where: { clubId: club.id } });
  const clubAfter = await prisma.club.findUnique({ where: { id: club.id } });
  return { memberships, presidents: memberships.filter(m => m.role === 'president'), leaderId: clubAfter.leaderId };
}

describe('leaving a club raced against a president transfer (Equoria-x7ty9)', () => {
  it('transfer to X commits first, then X tries to leave: X is refused and the club keeps its president', async () => {
    const president = await makeUser('Pres');
    const target = await makeUser('Tgt');
    const club = await makeClub(president, [target]);

    const [transfer, leave] = await raceInOrder(
      club,
      target,
      () => doTransfer(club.id, president.id, target.id),
      () => doLeave(club.id, target.id),
    );

    const state = await presidentState(club);
    expect(state.presidents).toHaveLength(1);
    expect(state.presidents[0].userId).toBe(target.id);
    expect(state.leaderId).toBe(target.id);
    expect(transfer.status).toBe(200);
    expect(leave.status).toBe(409);
    expect(leave.body.success).toBe(false);
    expect(leave.body.message).toMatch(/president/i);
  }, 60_000);

  it('X leaves first, then a transfer to X: the transfer is refused clearly (409), not a 500, and the president stays', async () => {
    const president = await makeUser('Pres');
    const target = await makeUser('Tgt');
    const club = await makeClub(president, [target]);

    const [leave, transfer] = await raceInOrder(
      club,
      target,
      () => doLeave(club.id, target.id),
      () => doTransfer(club.id, president.id, target.id),
    );

    const state = await presidentState(club);
    expect(leave.status).toBe(200);
    expect(transfer.status).toBe(409);
    expect(transfer.body.success).toBe(false);
    expect(transfer.body.message).toMatch(/left the club/i);
    expect(state.presidents).toHaveLength(1);
    expect(state.presidents[0].userId).toBe(president.id);
    expect(state.leaderId).toBe(president.id);
    expect(state.memberships.find(m => m.userId === target.id)).toBeUndefined();
  }, 60_000);
});
