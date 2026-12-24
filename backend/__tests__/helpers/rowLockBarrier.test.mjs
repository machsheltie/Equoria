/**
 * rowLockBarrier self-test (Equoria-sgkjp).
 *
 * WHY THIS FILE EXISTS. The barrier is the one piece of test infrastructure
 * whose correctness CANNOT be inferred from its consumers being green. If a
 * refactor quietly turned it into a delay (a sleep in place of the
 * pg_blocking_pids poll, a counter that sees any blocked session, a "lock"
 * that holds nothing), every race test built on it would keep passing while
 * reproducing no race at all: a broken barrier makes its consumers GREENER.
 * So the harness proves itself here, on its own terms.
 *
 * THE POSITIVE CONTROL (load-bearing — read before editing). Case 1 plants a
 * deliberately racy read-modify-write (read the balance, write read + amount)
 * and asserts the barrier CATCHES it: exactly one of two increments is lost,
 * every time. The same barrier with the atomic form keeps both. If the barrier
 * stops forcing the interleaving, case 1 stops losing the update and fails.
 * Cases 2 and 3 pin the two properties a sleep-substitute or a sloppy count
 * would break: the wait never resolves when nothing is blocked, and sessions
 * blocked by SOMEONE ELSE are not counted. Case 4 guards the positive control's
 * own side effects: no barrier from this file is left holding a lock or a
 * waiter. Case 5 pins the `among` filter: a session of another file, queued
 * behind a row one of our racers holds, is transitively blocked by the holder
 * but is not counted as ours (Equoria-9f20h). Case 6 pins appPoolSessionPids
 * failing cleanly: when the pool cannot give every connection at once, the
 * ones it did get are back out of their transactions when it rejects, not held
 * until their own timeout (Equoria-gk5lo).
 *
 * Real PostgreSQL, no mocks, no sleeps. The only rows touched are this file's
 * own two fixture users, deleted fail-loud in afterAll.
 */

import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './failLoudCleanup.mjs';
import { buildDatabaseUrl } from '../../../packages/database/dbPoolConfig.mjs';
import {
  appPoolSessionPids,
  blockedSessionPids,
  createBarrierClient,
  holdLock,
  raceBehindLock,
  waitForBlockedSessions,
} from './rowLockBarrier.mjs';

const fixturePrefix = 'TestFixture-sgkjp-barrier';
const barrierClient = createBarrierClient();
// A second, unrelated holder for case 3, on its own pool.
const otherClient = createBarrierClient();

const startingMoney = 1000;
const barrierPids = [];

async function makeUser(label) {
  const tag = randomBytes(6).toString('hex');
  return prisma.user.create({
    data: {
      emailVerified: true,
      email: `${fixturePrefix}-${label}-${tag}@example.com`,
      username: `${fixturePrefix}-${label}-${tag}`.slice(0, 30),
      password: 'irrelevant-not-a-login-test',
      firstName: 'Barrier',
      lastName: label,
      money: startingMoney,
      settings: {},
    },
  });
}

const userRowLock = userId => tx => tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;

const readMoney = async userId =>
  (await prisma.user.findUnique({ where: { id: userId }, select: { money: true } })).money;

/** The planted defect: a known-unsafe read-modify-write. */
async function unsafeAdd(userId, amount) {
  const rows = await prisma.$queryRaw`SELECT money FROM "User" WHERE id = ${userId}`;
  const next = Number(rows[0].money) + amount;
  await prisma.$executeRaw`UPDATE "User" SET money = ${next} WHERE id = ${userId}`;
}

/** The safe form: one atomic statement. */
async function atomicAdd(userId, amount) {
  await prisma.$executeRaw`UPDATE "User" SET money = money + ${amount} WHERE id = ${userId}`;
}

/** A NOWAIT probe on the barrier client's pool: does someone hold this row? */
async function rowIsLocked(userId) {
  try {
    await barrierClient.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE NOWAIT`;
    return false;
  } catch (error) {
    if (/could not obtain lock/i.test(error.message)) {
      return true;
    }
    throw error;
  }
}

describe('rowLockBarrier proves itself (Equoria-sgkjp)', () => {
  const cleanup = createCleanupTracker();
  let user;
  let bystander;

  beforeAll(async () => {
    user = await makeUser('racer');
    const userId = user.id;
    cleanup.add(() => prisma.user.deleteMany({ where: { id: userId } }), 'racer user');
    bystander = await makeUser('bystander');
    const bystanderId = bystander.id;
    cleanup.add(() => prisma.user.deleteMany({ where: { id: bystanderId } }), 'bystander user');
  }, 60000);

  afterAll(async () => {
    await cleanup.run();
    await barrierClient.$disconnect();
    await otherClient.$disconnect();
  }, 60000);

  it('positive control: catches a planted racy read-modify-write, and keeps the atomic form whole', async () => {
    await prisma.user.update({ where: { id: user.id }, data: { money: startingMoney } });

    const barrier = await holdLock(barrierClient, userRowLock(user.id));
    barrierPids.push(barrier.pid);
    let racers;
    try {
      // While armed the row is really locked: a NOWAIT probe is refused.
      expect(await rowIsLocked(user.id)).toBe(true);
      racers = [unsafeAdd(user.id, 10), unsafeAdd(user.id, 10)];
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
    }
    await Promise.all(racers);

    // Both racers read 1000 before either wrote: one increment is lost, exactly.
    expect(await readMoney(user.id)).toBe(startingMoney + 10);

    await prisma.user.update({ where: { id: user.id }, data: { money: startingMoney } });
    await raceBehindLock(barrierClient, userRowLock(user.id), [
      () => atomicAdd(user.id, 10),
      () => atomicAdd(user.id, 10),
    ]);
    expect(await readMoney(user.id)).toBe(startingMoney + 20);
  }, 60000);

  it('never resolves the wait while nothing is blocked (a delay would)', async () => {
    const barrier = await holdLock(barrierClient, userRowLock(user.id));
    barrierPids.push(barrier.pid);
    try {
      await expect(barrier.waitForQueued(1, 400)).rejects.toThrow(/Timed out waiting for 1 session/);
      expect(await blockedSessionPids(barrierClient, barrier.pid)).toEqual([]);
    } finally {
      await barrier.release();
    }
  }, 60000);

  it('counts only sessions blocked by the holder, not by an unrelated lock', async () => {
    const ours = await holdLock(barrierClient, userRowLock(user.id));
    barrierPids.push(ours.pid);
    const theirs = await holdLock(otherClient, userRowLock(bystander.id));
    barrierPids.push(theirs.pid);
    let waiter;
    try {
      waiter = atomicAdd(bystander.id, 1);
      await theirs.waitForQueued(1);
      // One session IS blocked in the database, but not by our holder.
      await expect(ours.waitForQueued(1, 400)).rejects.toThrow(/saw 0/);
      const waiters = await blockedSessionPids(otherClient, theirs.pid);
      expect(waiters).toHaveLength(1);
      expect(await blockedSessionPids(barrierClient, ours.pid)).toEqual([]);
    } finally {
      await theirs.release();
      await ours.release();
    }
    await waiter;
    expect(await readMoney(bystander.id)).toBe(startingMoney + 1);
  }, 60000);

  it('leaves no lock or waiter behind from the cases above', async () => {
    expect(barrierPids).toHaveLength(4);
    const held = await prisma.$queryRaw`
      SELECT count(*)::int AS n FROM pg_locks
      WHERE pid = ANY(${barrierPids}::int[]) AND locktype IN ('tuple', 'transactionid')`;
    expect(held[0].n).toBe(0);
    expect(await rowIsLocked(user.id)).toBe(false);
    expect(await rowIsLocked(bystander.id)).toBe(false);
  }, 60000);

  it('with `among`, counts only the app pool, not another file queued behind a racer (Equoria-9f20h)', async () => {
    const ownPids = await appPoolSessionPids(prisma);
    const limit = Number(
      new URL(buildDatabaseUrl(process.env.DATABASE_URL, process.env)).searchParams.get('connection_limit'),
    );
    expect(ownPids).toHaveLength(limit);
    const [{ pid: plainPid }] = await prisma.$queryRaw`SELECT pg_backend_pid()::int AS pid`;
    expect(ownPids).toContain(plainPid);

    const bystanderMoney = await readMoney(bystander.id);
    const barrier = await holdLock(barrierClient, userRowLock(user.id));
    let racer;
    let foreign;
    try {
      // Our racer holds the bystander row (as Run Show holds a system account)
      // and queues on the barrier's row.
      racer = prisma.$transaction(
        async tx => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${bystander.id} FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
        },
        { timeout: 20000 },
      );
      await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15000, { among: ownPids });
      // Another file's session, on its own pool, wants the row our racer holds.
      // A Prisma query is lazy until it is awaited or then'd; Promise.resolve starts it.
      foreign = Promise.resolve(
        otherClient.$executeRaw`UPDATE "User" SET money = money + 1 WHERE id = ${bystander.id}`,
      );
      // Both are transitively blocked by the barrier...
      expect(await barrier.waitForQueued(2)).toBe(2);
      // ...but only one of them is ours.
      await expect(waitForBlockedSessions(barrierClient, barrier.pid, 2, 400, { among: ownPids })).rejects.toThrow(
        /saw 1/,
      );
    } finally {
      // Settle both even when an assertion above failed, so neither session
      // outlives the case; their own errors are rethrown just below.
      await barrier.release().finally(() => Promise.allSettled([racer, foreign]));
    }
    await racer;
    await foreign;
    expect(await readMoney(bystander.id)).toBe(bystanderMoney + 1);
    expect(await rowIsLocked(user.id)).toBe(false);
    expect(await rowIsLocked(bystander.id)).toBe(false);
  }, 60000);

  it('appPoolSessionPids, when the pool cannot give every connection, fails holding none of them (Equoria-gk5lo)', async () => {
    const ownPids = await appPoolSessionPids(prisma);
    // One pooled connection taken away, so the pool can give only the rest at once.
    let armHolder;
    let releaseHolder;
    const holderArmed = new Promise(r => {
      armHolder = r;
    });
    const holderReleased = new Promise(r => {
      releaseHolder = r;
    });
    let holderPid;
    const holder = prisma.$transaction(
      async tx => {
        holderPid = Number((await tx.$queryRaw`SELECT pg_backend_pid()::int AS pid`)[0].pid);
        armHolder();
        await holderReleased;
      },
      { timeout: 60000 },
    );
    try {
      await holderArmed;
      // Prisma's error comes from another realm, so match its message, not toThrow.
      const failure = await appPoolSessionPids(prisma).then(
        () => null,
        error => error,
      );
      expect(failure?.message).toMatch(/Unable to start a transaction/);
      // The connections it did get have left their transactions, not waited
      // out their own timeout still holding the pool.
      const stillHeld = await barrierClient.$queryRaw`
        SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE pid = ANY(${ownPids}::int[]) AND pid <> ${holderPid} AND state LIKE 'idle in transaction%'`;
      expect(stillHeld[0].n).toBe(0);
    } finally {
      releaseHolder();
      await holder;
    }
  }, 60000);

  it('still times out while a test holds the clock still, and lets go of the row (Equoria-ozsly)', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now());
    try {
      const barrier = await holdLock(barrierClient, userRowLock(user.id));
      try {
        await expect(barrier.waitForQueued(1, 400)).rejects.toThrow(/Timed out waiting for 1 session/);
      } finally {
        await barrier.release();
      }
    } finally {
      clock.mockRestore();
    }
    expect(await rowIsLocked(user.id)).toBe(false);
  }, 15000);
});
