/**
 * showPayoutUnreadAndStopped.integration.test.mjs (Equoria-3c98z)
 *
 * 1. The read a shared payout makes before each placing (holdsPayout) fails for one placing: the
 *    others are still paid, and the next recovery pays the missed one, once.
 * 2. A run that stopped early, because its show was quarantined, is not reported or counted as a
 *    show it recovered or executed.
 * 3. Diagnose names the entry fees a show still holds when its finishing order cannot be read:
 *    they are the host's whatever the order. Only the prize share waits for it.
 *
 * Real shows made and entered through the live handlers, on a real database. The failed read is
 * real: it queues behind a table lock held on a second connection and PostgreSQL cancels it.
 *
 * Game-wide suite lock exclusive (Equoria-ngxha): holds LOCK TABLE on shows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, jest, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { diagnoseQuarantinedShow } from '../shows/showQuarantineDiagnosis.mjs';
import { createFundedShowFixtures, fakeRes, moneyOf } from './helpers/fundedShowFixtures.mjs';

const prize = 1000;
const entryFee = 100;
const hourMs = 60 * 60 * 1000;
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

const fx = createFundedShowFixtures('TestFixture-3c98z');
const barrierClient = createBarrierClient();
const showIds = [];

afterEach(() => {
  jest.restoreAllMocks();
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

const failureRows = ids => ({
  jobName: 'showFailure',
  OR: ids.map(id => ({ summary: { path: ['showId'], equals: id } })),
});

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(() => prisma.cronRunLog.deleteMany({ where: failureRows(showIds) }), 'show failure rows');
  cleanup.add(() => fx.cleanup(), 'fixtures');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  await cleanup.run();
}, 120_000);

const hoursAgo = hours => new Date(Date.now() - hours * hourMs);

/** A hosted show that has been due for four hours. */
async function dueShow(entrantCount) {
  const show = await fx.buildClosedShow({ prize, entryFee, entrantCount });
  showIds.push(show.showId);
  await prisma.show.update({ where: { id: show.showId }, data: { closeDate: hoursAgo(4) } });
  return show;
}

const readShow = ({ showId }) => prisma.show.findUnique({ where: { id: showId } });

/** The nightly run of this one show; the error it ended with, or null. */
async function runShow({ showId }, { now = new Date(), beforePlacing } = {}) {
  try {
    await executeClosedShows({ body: { showIds: [showId] } }, null, { now, beforePlacing });
    return null;
  } catch (error) {
    return error;
  }
}

/** The same run; how many shows it counted, and the lines it logged that report this show as done. */
async function countedRun({ showId }, { now = new Date(), beforePlacing } = {}) {
  const info = jest.spyOn(logger, 'info');
  const res = fakeRes();
  await executeClosedShows({ body: { showIds: [showId] } }, res, { now, beforePlacing });
  expect(res.statusCode).toBe(200);
  const reported = info.mock.calls
    .map(([line]) => String(line))
    .filter(line => /^(Recovered|Executed) show/.test(line) && line.includes(`(id=${showId})`));
  info.mockRestore();
  return { executed: res.body.data.executed, reported };
}

/** A show whose first run died before it paid anyone, long enough ago for a recovery. */
async function halfSettledShow(entrantCount) {
  const show = await dueShow(entrantCount);
  const died = await runShow(show, {
    now: hoursAgo(3),
    beforePlacing: () => {
      throw new Error('the process died');
    },
  });
  expect(died?.message).toBe('the process died');
  expect(await readShow(show)).toMatchObject({
    status: 'completed',
    prizeEscrow: prize,
    feeEscrow: entrantCount * entryFee,
    executionAttempts: 0,
  });
  await prisma.cronRunLog.deleteMany({ where: failureRows([show.showId]) });
  return show;
}

/**
 * A `beforePlacing` that makes the winner's read fail: it locks the shows table, lets the run go
 * on, and has PostgreSQL cancel the read that queues. `problem()` is null once that is done, or the
 * error that stopped it.
 */
function failWinnersRead() {
  let cancelling;
  return {
    problem: () => cancelling,
    beforePlacing: async ({ placement }) => {
      if (placement !== 1) {
        return;
      }
      const gate = await holdLock(barrierClient, tx => tx.$executeRaw`LOCK TABLE "shows" IN ACCESS EXCLUSIVE MODE`);
      const cancelRead = async () => {
        try {
          await gate.waitForQueued(1);
          const pids = await blockedSessionPids(barrierClient, gate.pid);
          expect(pids).toHaveLength(1);
          await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pids[0]}::int)`;
        } finally {
          await gate.release();
        }
      };
      cancelling = cancelRead().then(
        () => null,
        error => error,
      );
    },
  };
}

/** The players' wallets in the order the show placed them. */
async function walletsInOrder(show, stagedOrdering) {
  const placed = [...stagedOrdering].sort((a, b) => a.placement - b.placement);
  expect(placed).toHaveLength(show.entrants.length);
  const wallets = [];
  for (const { userId } of placed) {
    wallets.push(await moneyOf(userId));
  }
  return wallets;
}

const noticesOf = ({ entrants }) =>
  prisma.notification.count({
    where: { userId: { in: entrants.map(e => e.owner.id) }, type: 'competitionPlacement' },
  });

describe('a shared payout that cannot read its show before one placing', () => {
  it.each([
    ['a recovery', 3, [0, 300, 200], [500, 300, 200], 0],
    ['a first run that stalled', 2, [0, 300], [500, 300], 200],
  ])(
    '%s pays the other placings, and the next recovery pays the missed one once',
    async (kind, entrantCount, paidFirst, paidInTheEnd, prizeBackToHost) => {
      const show = kind === 'a recovery' ? await halfSettledShow(entrantCount) : await dueShow(entrantCount);
      const heldBefore = await fx.heldMoney(show);
      const fees = entrantCount * entryFee;

      const fault = failWinnersRead();
      const error = await runShow(show, {
        now: kind === 'a recovery' ? new Date() : hoursAgo(3),
        beforePlacing: fault.beforePlacing,
      });
      expect(await fault.problem()).toBeNull();

      // The winner's place is one failed try of the show; everyone else and the host are paid.
      const after = await readShow(show);
      const ordering = after.stagedOrdering;
      expect(await walletsInOrder(show, ordering)).toEqual(paidFirst);
      expect(await moneyOf(show.creator.id)).toBe(fees);
      expect(error?.message).toMatch(/canceling statement/);
      expect(after).toMatchObject({
        status: 'completed',
        executionAttempts: 1,
        feeEscrow: 0,
        prizeEscrow: 500 + prizeBackToHost,
      });
      const winner = ordering.find(s => s.placement === 1);
      const recorded = await prisma.cronRunLog.findMany({ where: failureRows([show.showId]) });
      expect(recorded.map(row => row.summary)).toEqual([
        expect.objectContaining({
          source: 'nightlyPayout',
          detail: { horseId: winner.horseId, placement: 1 },
        }),
      ]);

      // The next recovery pays the winner; the one after it finds nothing to do.
      for (let run = 0; run < 2; run += 1) {
        expect(await runShow(show)).toBeNull();
        expect(await readShow(show)).toMatchObject({
          status: 'completed',
          stagedOrdering: null,
          prizeEscrow: 0,
          feeEscrow: 0,
        });
        expect(await walletsInOrder(show, ordering)).toEqual(paidInTheEnd);
        expect(await moneyOf(show.creator.id)).toBe(fees + prizeBackToHost);
        expect(await prisma.competitionResult.count({ where: { showId: show.showId } })).toBe(entrantCount);
        expect(await noticesOf(show)).toBe(entrantCount);
        expect(await fx.heldMoney(show)).toBe(heldBefore);
      }
    },
    180_000,
  );
});

describe('a run that stopped early', () => {
  /** Quarantine the show just before the run pays this place, as another run's third failed try does. */
  const quarantineBefore =
    (show, place) =>
    async ({ placement }) => {
      if (placement === place) {
        await prisma.show.update({
          where: { id: show.showId },
          data: { status: 'quarantined', executionAttempts: 3 },
        });
      }
    };

  it('a recovery of a show quarantined since is not reported as recovered, nor counted', async () => {
    const show = await halfSettledShow(2);

    const run = await countedRun(show, { beforePlacing: quarantineBefore(show, 1) });

    expect(await prisma.competitionResult.count({ where: { showId: show.showId } })).toBe(0);
    expect(await readShow(show)).toMatchObject({ status: 'quarantined', prizeEscrow: prize, feeEscrow: 200 });
    expect(run).toEqual({ executed: 0, reported: [] });
  }, 180_000);

  it('a first run that stalled and lost its show after the winner is not reported as executed, nor counted', async () => {
    const show = await dueShow(2);

    const run = await countedRun(show, { now: hoursAgo(3), beforePlacing: quarantineBefore(show, 2) });

    expect(await prisma.competitionResult.count({ where: { showId: show.showId } })).toBe(1);
    expect(await readShow(show)).toMatchObject({ status: 'quarantined', feeEscrow: 200 });
    expect(run).toEqual({ executed: 0, reported: [] });
  }, 180_000);

  it('runs that finish are still reported and counted', async () => {
    const first = await countedRun(await dueShow(2));
    expect(first).toEqual({ executed: 1, reported: [expect.stringMatching(/^Executed show: .*, 2 entries$/)] });

    const recovery = await countedRun(await halfSettledShow(2));
    expect(recovery).toEqual({
      executed: 1,
      reported: [expect.stringMatching(/^Recovered show .*: 2 unpaid, 0 failed$/)],
    });
  }, 180_000);
});

describe('Diagnose of a quarantined hosted show with no usable finishing order', () => {
  const quarantine = ({ showId }, data) =>
    prisma.show.update({
      where: { id: showId },
      data: { status: 'quarantined', executionAttempts: 3, ...data },
    });
  const reportOf = async ({ showId }) => (await diagnoseQuarantinedShow(showId)).report;

  it.each([
    ['not saved yet', {}],
    ['damaged after some places were paid', { executedAt: new Date(), stagedOrdering: { damaged: true } }],
  ])(
    'names the entry fees the host is due when the order is %s',
    async (_label, data) => {
      const show = await dueShow(2);
      await quarantine(show, data);

      const report = await reportOf(show);
      expect(report).toContain(
        '- Of that, the entry fees are known: 200 to host, whatever the finishing order. Only the prize share is not known.',
      );
      expect(report).toContain('- Placements readable: NO');
    },
    180_000,
  );

  it('says the known entry fees leave the game when the host is gone', async () => {
    const show = await dueShow(2);
    await quarantine(show, { createdByUserId: null });

    expect(await reportOf(show)).toContain(
      '- Of that, the entry fees are known: 200 leaves the game (the host is gone), whatever the finishing order. Only the prize share is not known.',
    );
  }, 180_000);
});
