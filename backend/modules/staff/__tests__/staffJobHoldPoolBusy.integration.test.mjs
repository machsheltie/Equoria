/**
 * Hold, release, apply and undo answer within their 10 s wait even when every
 * pooled database connection is busy (Equoria-bhl8m; docs/features/
 * admin-time-back.md "Nightly-job hold"). Real database, real services, the
 * app's own three-connection pool; nothing is mocked.
 *
 * The defect: inJobHoldTransaction checked its deadline only after the barrier
 * probe and the transaction had a connection. With the pool full the probe
 * waited out the pool timeout (30 s) and the request failed with a generic
 * error (500); with a connection taken between the probe and the transaction,
 * the transaction's own connection wait ran past the 10 s and failed the same
 * way. Running out of the wait is the existing refusal, 409 jobsRunning, with
 * nothing changed.
 *
 * The test fills the pool with transactions of its own that wait on a gate,
 * and releases them in `finally`, so the pool is never left full for a later
 * test or file even when an assertion fails.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import crypto from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { getPoolConfig } from '../../../../packages/database/dbPoolConfig.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { JobHoldError, setJobHold } from '../services/jobHoldService.mjs';
import { undoTimeBack } from '../services/timeBackService.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs, restoreHold, snapshotHold } from './helpers/timeBackFixtures.mjs';

/** The advertised wait (jobHoldService holdLockWaitMs) and the slack allowed past it. */
const waitMs = 10_000;
const slackMs = 1_500;
/** How long the test lets a call run before it stops waiting and frees the pool. */
const giveUpMs = 20_000;
const poolSize = getPoolConfig(process.env).connection_limit;

const cleanup = createCleanupTracker();
const suiteLock = gameWideSuiteLock();
const userIds = [];
let holdBefore;
let owner;

// First: one game-wide suite at a time (it may hold the nightly jobs).
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

beforeAll(async () => {
  holdBefore = await snapshotHold();
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: { in: userIds } } }), 'action log');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  const suffix = crypto.randomBytes(6).toString('hex');
  const row = await prisma.user.create({
    data: {
      email: `stjobpool-${suffix}@test.com`,
      username: `stjobpool${suffix}`,
      password: 'not-a-real-hash',
      firstName: 'Staff',
      lastName: 'Fixture',
      role: 'owner',
      settings: {},
      emailVerified: true,
      emailVerifiedAt: new Date(),
    },
  });
  userIds.push(row.id);
  owner = { id: row.id, role: 'owner' };
});

afterAll(() => cleanup.run(), 60_000);

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());

// Every scenario starts with the jobs running (not held).
beforeEach(() => prisma.gameControl.deleteMany({ where: { id: 1 } }));

/**
 * Take one connection of the app's pool in a transaction that keeps it until
 * `release()`; `holding` resolves once the connection is held. `release()`
 * never throws, so a `finally` always frees every connection.
 */
function occupyConnection(label) {
  let open;
  let entered;
  const gate = new Promise(r => {
    open = r;
  });
  const holding = new Promise(r => {
    entered = r;
  });
  let failure = null;
  const done = prisma
    .$transaction(
      async tx => {
        await tx.$queryRaw`SELECT 1`;
        entered();
        await gate;
      },
      { maxWait: giveUpMs, timeout: 60_000 },
    )
    .catch(error => {
      failure = error;
    });
  return {
    label,
    holding: Promise.race([holding, done.then(() => Promise.reject(failure ?? new Error(`${label} ended early`)))]),
    release() {
      open();
      return done;
    },
    failure: () => failure,
  };
}

/** Whether the app's pool has no connection free: a transaction cannot start within 200 ms. */
async function poolIsFull() {
  return prisma
    .$transaction(async () => 'started', { maxWait: 200 })
    .then(
      () => false,
      error => error?.code === 'P2028',
    );
}

/** How a call ended and when, without throwing; 'stillWaiting' if it ran past giveUpMs. */
function outcomeOf(call, startedAt) {
  const settled = call.then(
    value => ({ value, ms: Date.now() - startedAt }),
    error => ({ error, ms: Date.now() - startedAt }),
  );
  let timer;
  const gaveUp = new Promise(r => {
    timer = setTimeout(() => r({ stillWaiting: true, ms: Date.now() - startedAt }), giveUpMs);
  });
  return { first: Promise.race([settled, gaveUp]).finally(() => clearTimeout(timer)), settled };
}

/** The refusal as the API reports it: status and code, or what happened instead. */
function shapeOf(outcome) {
  if (outcome.stillWaiting) {
    return { stillWaitingAfterMs: outcome.ms };
  }
  if (outcome.error) {
    const e = outcome.error;
    return {
      status: e instanceof JobHoldError ? e.statusCode : 500,
      code: e instanceof JobHoldError ? e.code : (e?.code ?? e?.name),
      message: e instanceof JobHoldError ? undefined : e?.message,
    };
  }
  return { status: 200 };
}

/** Free every connection the test holds, whatever else failed. */
async function releaseAll(holders) {
  await Promise.allSettled(holders.filter(Boolean).map(h => h.release()));
}

/** Let every queued pool request run, so nothing this test started outlives it. */
async function drainPool() {
  await Promise.all(Array.from({ length: poolSize }, () => prisma.$queryRaw`SELECT 1`));
}

describe('The bounded wait holds when the pool is full (Equoria-bhl8m)', () => {
  it('a hold with every pooled connection busy is refused with 409 jobsRunning within its wait, nothing changed', async () => {
    const busy = Array.from({ length: poolSize }, (_, i) => occupyConnection(`busy${i}`));
    let result;
    let settled;
    let full;
    try {
      await Promise.all(busy.map(b => b.holding));
      full = await poolIsFull();
      const startedAt = Date.now();
      const watch = outcomeOf(setJobHold({ actor: owner, held: true, reason: 'poolBusy' }), startedAt);
      settled = watch.settled;
      result = await watch.first;
    } finally {
      await releaseAll(busy);
      await settled;
      await drainPool();
    }

    expect(full).toBe(true);
    expect(shapeOf(result)).toEqual({ status: 409, code: 'jobsRunning', message: undefined });
    expect(result.ms).toBeGreaterThanOrEqual(waitMs - 100);
    expect(result.ms).toBeLessThanOrEqual(waitMs + slackMs);
    expect(await prisma.gameControl.findFirst({ where: { id: 1, jobsHeld: true } })).toBeNull();
    expect(await prisma.staffActionLog.count({ where: { actorId: owner.id } })).toBe(0);
    for (const b of busy) {
      expect(b.failure()).toBeNull();
    }
  }, 60_000);

  it('an undo whose transaction finds no free connection after the barrier probe is refused with 409 jobsRunning within its wait', async () => {
    // The pool is full; one connection comes free, the undo's barrier probe
    // (queued first) takes and returns it, and a second request queued behind
    // the probe takes it before the undo's transaction asks. Undo passes
    // maxWait 10 s, so the old path waited that long again after the probe.
    const busy = Array.from({ length: poolSize }, (_, i) => occupyConnection(`busy${i}`));
    let taker;
    let result;
    let settled;
    let full;
    try {
      await Promise.all(busy.map(b => b.holding));
      full = await poolIsFull();
      const startedAt = Date.now();
      const watch = outcomeOf(undoTimeBack({ actor: owner, timeBackId: 0, proof: null }), startedAt);
      settled = watch.settled;
      // The probe is queued for a connection; queue the taker behind it.
      await new Promise(r => setTimeout(r, 300));
      taker = occupyConnection('taker');
      await new Promise(r => setTimeout(r, 300));
      await busy[0].release();
      await taker.holding;
      result = await watch.first;
    } finally {
      await releaseAll([...busy, taker]);
      await settled;
      await drainPool();
    }

    expect(full).toBe(true);
    expect(shapeOf(result)).toEqual({ status: 409, code: 'jobsRunning', message: undefined });
    expect(result.ms).toBeLessThanOrEqual(waitMs + slackMs);
    expect(await prisma.staffActionLog.count({ where: { actorId: owner.id } })).toBe(0);
    expect(taker.failure()).toBeNull();
  }, 60_000);

  it('with a connection free, a hold still succeeds at once (the bound refuses only real waits)', async () => {
    const logsBefore = await prisma.staffActionLog.count({ where: { actorId: owner.id } });
    const startedAt = Date.now();
    const held = await setJobHold({ actor: owner, held: true, reason: 'poolFree' });
    const ms = Date.now() - startedAt;
    const released = await setJobHold({ actor: owner, held: false });

    expect(held.held).toBe(true);
    expect(released.held).toBe(false);
    expect(ms).toBeLessThan(waitMs);
    expect(await prisma.staffActionLog.count({ where: { actorId: owner.id } })).toBe(logsBefore + 2);
  }, 60_000);
});
