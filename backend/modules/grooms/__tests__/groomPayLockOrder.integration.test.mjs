/**
 * One lock order for everything that touches a groom's pay (Equoria-c7zy5).
 *
 * Pay Groom used to update the owed pay rows and then the groom; sending an unpaid groom away,
 * and a retirement, update the groom and then the pay rows. Overlapping on a groom with an owed
 * week they deadlocked (40P01). Each case holds a real row lock so the first transaction stops
 * with its own locks held, starts the second, sees both really queued (pg_blocking_pids), and
 * lets go. No mocks, no sleeps.
 */

import { describe, it, expect, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  appPoolSessionPids,
  blockedSessionPids,
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { handleUnpaidFees } from '../services/groomFeeArrearsService.mjs';
import { collectGroomFeesTx } from '../services/groomFeeCollection.mjs';
import { getPayWeekEnd } from '../services/groomPayWeek.mjs';
import { processRetirement } from '../services/groomRetirementService.mjs';
import {
  createGroomPayFixtures,
  ended,
  groomRow,
  hire,
  keyOf,
  letGo,
  markOf,
  missedWeeks,
  moneyOf,
  openEngagement,
  pay,
  payRows,
  thisWeek,
  weekPrice,
  weeksAgo,
} from './helpers/groomPayFixtures.mjs';

const { cleanup, makePlayer, makeGroom } = createGroomPayFixtures('TestFixture-gPayLocks');
const barrierClient = createBarrierClient();
cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
afterAll(() => cleanup.run(), 30000);

/** A groom owed for the week before the ended one, so the settlement sends it away. */
async function groomAboutToLeave() {
  const player = await makePlayer();
  const groom = await makeGroom(player);
  await missedWeeks(player, groom, weeksAgo(2));
  return { player, groom };
}

/** The settlement of the ended week for one groom; a failure (a deadlock too) is returned. */
async function settle(player, groom) {
  const failures = [];
  const outcome = await handleUnpaidFees(player.id, [{ groom: await groomRow(groom), salary: weekPrice }], ended(), {
    endedWeek: true,
    onFailure: async (_groom, error) => failures.push(error.message),
  });
  return { ...outcome, failures };
}

/**
 * `first` stops on a row held by `lock`; `second` then queues behind too (or, with
 * `secondMayFinish`, runs to its end first); both are let go.
 */
async function overlap(lock, first, second, { secondMayFinish = false } = {}) {
  const among = await appPoolSessionPids(prisma);
  const barrier = await openRowLockBarrier(barrierClient, lock);
  const queued = (count, timeoutMs = 15000) =>
    waitForBlockedSessions(barrierClient, barrier.pid, count, timeoutMs, { among });
  const running = [];
  try {
    running.push(first());
    await queued(1);
    const other = second();
    running.push(other);
    await (secondMayFinish ? Promise.race([queued(2), other]) : queued(2));
  } finally {
    await barrier.release();
  }
  return Promise.all(running);
}
const engagementOf = groom => tx =>
  tx.$queryRaw`SELECT "id" FROM "groom_engagements" WHERE "groomId" = ${groom.id} FOR UPDATE`;
const payRowsOf = groom => tx =>
  tx.$queryRaw`SELECT "id" FROM "groom_salary_payments" WHERE "groomId" = ${groom.id} FOR UPDATE`;
const userRowOf = player => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR UPDATE`;

const statuses = async player => (await payRows(player)).map(([status]) => status);
const settledAndGone = { graced: 0, released: 1, failures: [] };

async function expectLeftUncharged(player, groom) {
  expect((await groomRow(groom)).userId).toBeNull();
  expect(await openEngagement(groom)).toBeNull();
  expect(await moneyOf(player)).toBe(1000);
  expect(await statuses(player)).toEqual(['arrearsWrittenOff', 'terminatedNonPayment']);
}

describe('Pay Groom overlapping the groom leaving: both finish', () => {
  it('the job sends the groom away first: Pay Groom finds no groom and takes nothing', async () => {
    const { player, groom } = await groomAboutToLeave();

    const [settled, paid] = await overlap(
      engagementOf(groom),
      () => settle(player, groom),
      () => pay(player, groom),
    );

    expect({ settled, paid: paid.status }).toEqual({ settled: settledAndGone, paid: 404 });
    await expectLeftUncharged(player, groom);
  }, 60000);

  it('Pay Groom first: charged once, the groom stays, the ended week is owed', async () => {
    const { player, groom } = await groomAboutToLeave();

    const [paid, settled] = await overlap(
      payRowsOf(groom),
      () => pay(player, groom),
      () => settle(player, groom),
    );

    expect({ paid: paid.status, settled }).toEqual({
      paid: 200,
      settled: { graced: 1, released: 0, failures: [] },
    });
    expect(await moneyOf(player)).toBe(800);
    expect((await groomRow(groom)).userId).toBe(player.id);
    expect(await markOf(groom)).toBe(keyOf(ended()));
    expect(await statuses(player)).toEqual(['arrearsSettled', 'missedInsufficientFunds', 'paid']);
  }, 60000);

  it('the groom retires first: Pay Groom finds no groom and takes nothing', async () => {
    const { player, groom } = await groomAboutToLeave();

    const [retired, paid] = await overlap(
      engagementOf(groom),
      () =>
        processRetirement(groom.id, 'age', true).then(
          done => done.writtenOffArrearsCount,
          error => error.message,
        ),
      () => pay(player, groom),
    );

    expect({ retired, paid: paid.status }).toEqual({ retired: 1, paid: 404 });
    expect(await moneyOf(player)).toBe(1000);
    expect(await statuses(player)).toEqual(['arrearsWrittenOff']);
  }, 60000);
});

describe('letting go overlapping the job or Pay Groom: both finish, at most one charge', () => {
  it('letting go and the job, either first: gone once, one record of the week', async () => {
    const a = await groomAboutToLeave();
    const [gone, settledSecond] = await overlap(
      engagementOf(a.groom),
      () => letGo(a.player, a.groom),
      () => settle(a.player, a.groom),
    );
    expect(gone.status).toBe(200);
    // The job read the groom on the roster; it is recorded as gone, not as a deadlock.
    expect(settledSecond).toMatchObject({ graced: 0, released: 0 });
    expect(settledSecond.failures).toEqual([expect.stringContaining('no longer on user')]);
    await expectLeftUncharged(a.player, a.groom);

    const b = await groomAboutToLeave();
    const [settled, goneSecond] = await overlap(
      engagementOf(b.groom),
      () => settle(b.player, b.groom),
      () => letGo(b.player, b.groom),
    );
    expect({ settled, gone: goneSecond.status }).toEqual({ settled: settledAndGone, gone: 404 });
    await expectLeftUncharged(b.player, b.groom);
  }, 60000);

  it('letting go first, then Pay Groom: gone, nothing charged', async () => {
    const { player, groom } = await groomAboutToLeave();

    const [gone, paid] = await overlap(
      engagementOf(groom),
      () => letGo(player, groom),
      () => pay(player, groom),
    );

    expect([gone.status, paid.status]).toEqual([200, 404]);
    await expectLeftUncharged(player, groom);
  }, 60000);

  it('Pay Groom first, then letting go: charged once, then gone with the ended week recorded', async () => {
    const { player, groom } = await groomAboutToLeave();

    const [paid, gone] = await overlap(
      payRowsOf(groom),
      () => pay(player, groom),
      () => letGo(player, groom),
    );

    expect([paid.status, gone.status]).toEqual([200, 200]);
    expect(await moneyOf(player)).toBe(800);
    expect((await groomRow(groom)).userId).toBeNull();
    expect(await statuses(player)).toEqual(['arrearsSettled', 'missedInsufficientFunds', 'paid']);
  }, 60000);

  it('Pay Groom waiting while the groom is let go: the groom is free, and anyone can hire it', async () => {
    const player = await makePlayer();
    const other = await makePlayer();
    const groom = await makeGroom(player);

    const [, gone] = await overlap(
      userRowOf(player),
      () => pay(player, groom),
      () => letGo(player, groom),
      { secondMayFinish: true },
    );

    expect(gone.status).toBe(200);
    expect((await groomRow(groom)).userId).toBeNull();
    expect(await openEngagement(groom)).toBeNull();
    expect((await hire(other, groom)).status).toBe(201);
  }, 60000);
});

describe('the locks themselves', () => {
  it('a payday takes its grooms lowest id first, whatever order it was given', async () => {
    const player = await makePlayer();
    const lower = await makeGroom(player);
    const higher = await makeGroom(player);
    expect(lower.id).toBeLessThan(higher.id);
    const payWeekStart = thisWeek();
    const among = await appPoolSessionPids(prisma);
    const barrier = await openRowLockBarrier(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "grooms" WHERE "id" = ${lower.id} FOR UPDATE`,
    );
    let paying;
    let higherIsFree;
    try {
      paying = prisma.$transaction(
        tx =>
          collectGroomFeesTx(tx, {
            userId: player.id,
            username: 'lock order',
            entries: [higher, lower].map(groom => ({ groom, salary: weekPrice })),
            payWeekStart,
            payWeekEnd: getPayWeekEnd(payWeekStart),
            weekKey: keyOf(payWeekStart),
            now: new Date(),
            description: 'Groom weekly pay',
          }),
        { timeout: 30000 },
      );
      await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15000, { among });
      higherIsFree = await barrierClient.$queryRaw`
        SELECT "id" FROM "grooms" WHERE "id" = ${higher.id} FOR UPDATE NOWAIT`.then(
        rows => rows.length === 1,
        () => false,
      );
    } finally {
      await barrier.release();
    }

    expect((await paying).amount).toBe(200);
    expect(higherIsFree).toBe(true);
  }, 60000);

  it('a press that fails after its debit takes nothing', async () => {
    const { player, groom } = await groomAboutToLeave();
    const among = await appPoolSessionPids(prisma);
    const barrier = await openRowLockBarrier(barrierClient, payRowsOf(groom));
    let paying;
    try {
      paying = pay(player, groom);
      await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15000, { among });
      const [waiting] = await blockedSessionPids(barrierClient, barrier.pid);
      // Settling the owed week comes after the debit, so the debit has run.
      const [{ query }] = await barrierClient.$queryRaw`
        SELECT "query" FROM pg_stat_activity WHERE "pid" = ${waiting}`;
      expect(query).toMatch(/^UPDATE .*groom_salary_payments/);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${waiting}::int) AS cancelled`;
      expect((await paying).status).toBeGreaterThanOrEqual(500);
    } finally {
      await barrier.release();
    }

    expect(await moneyOf(player)).toBe(1000);
    expect(await prisma.userTransaction.count({ where: { userId: player.id } })).toBe(0);
    expect(await payRows(player)).toEqual([['missedInsufficientFunds', keyOf(weeksAgo(2))]]);
    expect(await markOf(groom)).toBe(keyOf(weeksAgo(2)));
  }, 60000);
});
