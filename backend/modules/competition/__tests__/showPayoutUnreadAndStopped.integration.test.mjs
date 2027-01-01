/**
 * showPayoutUnreadAndStopped.integration.test.mjs (Equoria-3c98z)
 *
 * 1. The read a shared payout makes before each placing (holdsPayout) fails for one placing: the
 *    others are still paid, and the next recovery pays the missed one, once.
 * 2. A run that stopped early, because its show was quarantined, is not reported or counted as a
 *    show it recovered or executed.
 * 3. Diagnose names the entry fees a show still holds when its finishing order cannot be read:
 *    they are the host's whatever the order. Only the prize share waits for it.
 * 4. A try that fails while another run pays the last placing never quarantines the paid show, and
 *    a run whose show is quarantined during its last payment is not reported as done.
 * 5. Diagnose tells a placing that was never tried from a payment that rolled back, and says "0
 *    remaining" of money that has gone out already.
 *
 * Real shows made and entered through the live handlers, on a real database. The failed read is
 * real: it queues behind a table lock held on a second connection and PostgreSQL cancels it. Runs that
 * overlap are held in place by real locks, never by a timer.
 *
 * Game-wide suite lock exclusive (Equoria-ngxha): holds LOCK TABLE on shows, Notification and cron_run_logs.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, jest, afterAll, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  blockedSessionPids,
  createBarrierClient,
  holdLock,
  horseRowLock,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { diagnoseQuarantinedShow } from '../shows/showQuarantineDiagnosis.mjs';
import { recordFailedPayout } from '../shows/vanishedShare.mjs';
import { ownerPlacementXpReason } from '../services/competitionAwards.mjs';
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
async function dueShow(entrantCount, money = { prize, entryFee }) {
  const show = await fx.buildClosedShow({ ...money, entrantCount });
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
async function halfSettledShow(entrantCount, money = { prize, entryFee }) {
  const show = await dueShow(entrantCount, money);
  const died = await runShow(show, {
    now: hoursAgo(3),
    beforePlacing: () => {
      throw new Error('the process died');
    },
  });
  expect(died?.message).toBe('the process died');
  expect(await readShow(show)).toMatchObject({
    status: 'completed',
    prizeEscrow: money.prize,
    feeEscrow: entrantCount * money.entryFee,
    executionAttempts: 0,
  });
  await prisma.cronRunLog.deleteMany({ where: failureRows([show.showId]) });
  return show;
}

/**
 * A `beforePlacing` that, at one place, takes `lockOf(staged)` on the second connection, lets the run
 * go on, and runs `act(gate)` once the run queues behind that lock. `problem()` is null once that is
 * done, or the error that stopped it.
 */
function whileQueuedAt(place, lockOf, act) {
  let acting;
  return {
    problem: () => acting,
    beforePlacing: async staged => {
      if (staged.placement !== place) {
        return;
      }
      const gate = await holdLock(barrierClient, lockOf(staged));
      const actOnQueued = async () => {
        try {
          await gate.waitForQueued(1);
          await act(gate);
        } finally {
          await gate.release();
        }
      };
      acting = actOnQueued().then(
        () => null,
        error => error,
      );
    },
  };
}

/** PostgreSQL cancels the statement that queues behind the gate. */
async function cancelQueued(gate) {
  const pids = await blockedSessionPids(barrierClient, gate.pid);
  expect(pids).toHaveLength(1);
  await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pids[0]}::int)`;
}

const playerRowLock =
  ({ userId }) =>
  tx =>
    tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

/** The winner's read of the show fails: it queues behind a lock on the whole table. */
const failWinnersRead = () =>
  whileQueuedAt(1, () => tx => tx.$executeRaw`LOCK TABLE "shows" IN ACCESS EXCLUSIVE MODE`, cancelQueued);

/** The winner's payment fails: its transaction queues behind the player's row. */
const failWinnersPayment = () => whileQueuedAt(1, playerRowLock, cancelQueued);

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

  it('does not say some placings were paid when every try failed before any payment', async () => {
    const show = await halfSettledShow(1);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await recoveryThatFails(show, failWinnersRead());
    }
    expect(await readShow(show)).toMatchObject({ status: 'quarantined', executionAttempts: 3 });
    expect(await prisma.competitionResult.count({ where: { showId: show.showId } })).toBe(0);

    const report = await reportOf(show);
    expect(report).toContain('kind: half-settled (no placing has a recorded result or prize payment)');
    expect(report).not.toContain('already paid');
  }, 180_000);

  it('says the known entry fees leave the game when the host is gone', async () => {
    const show = await dueShow(2);
    await quarantine(show, { createdByUserId: null });

    expect(await reportOf(show)).toContain(
      '- Of that, the entry fees are known: 200 leaves the game (the host is gone), whatever the finishing order. Only the prize share is not known.',
    );
  }, 180_000);
});

/** A promise and the function that settles it. */
function signal() {
  let send;
  const sent = new Promise(resolve => {
    send = resolve;
  });
  return { send, sent };
}

/** One recovery in which the winner's place fails that way; everything else is paid. */
async function recoveryThatFails(show, fault) {
  const error = await runShow(show, { beforePlacing: fault.beforePlacing });
  expect(await fault.problem()).toBeNull();
  expect(error?.message).toMatch(/canceling statement/);
}

/** A half-settled show after two failed tries: only the winner is unpaid, and the fees are out. */
async function showWithOneTryLeft() {
  const show = await halfSettledShow(3);
  await recoveryThatFails(show, failWinnersRead());
  await recoveryThatFails(show, failWinnersRead());
  const { stagedOrdering: ordering, ...row } = await readShow(show);
  expect(row).toMatchObject({ status: 'completed', executionAttempts: 2, prizeEscrow: 500, feeEscrow: 0 });
  expect(await walletsInOrder(show, ordering)).toEqual([0, 300, 200]);
  return { show, ordering, heldBefore: await fx.heldMoney(show) };
}

describe('a third failed try while another run pays the last placing', () => {
  /** The paying run finished the show and reported it; every coin was paid once. */
  async function expectFinishedOnce({ show, ordering, heldBefore }, payingRun) {
    expect(await readShow(show)).toMatchObject({
      status: 'completed',
      stagedOrdering: null,
      executionAttempts: 2,
      prizeEscrow: 0,
      feeEscrow: 0,
    });
    expect(payingRun.executed).toBe(1);
    // The failing run may log its own "1 unpaid, 1 failed" meanwhile.
    expect(payingRun.reported.filter(line => line.endsWith(': 1 unpaid, 0 failed'))).toHaveLength(1);
    expect(await walletsInOrder(show, ordering)).toEqual([500, 300, 200]);
    expect(await moneyOf(show.creator.id)).toBe(300);
    expect(await prisma.competitionResult.count({ where: { showId: show.showId } })).toBe(3);
    expect(await noticesOf(show)).toBe(3);
    expect(await fx.heldMoney(show)).toBe(heldBefore);
  }

  it('does not quarantine a show whose last placing is paid and whose order is not cleared yet', async () => {
    const ready = await showWithOneTryLeft();
    const { show, ordering } = ready;
    const planned = signal();
    const winnerPaid = signal();
    const fault = failWinnersRead();
    const notices = whileQueuedAt(
      1,
      () => tx => tx.$executeRaw`LOCK TABLE "Notification" IN EXCLUSIVE MODE`,
      async () => {
        // The winner is paid and the paying run is held at the notice, before it clears the order.
        expect(await prisma.competitionResult.count({ where: { showId: show.showId } })).toBe(3);
        winnerPaid.send();
        const error = await failing;
        expect(error?.message).toMatch(/canceling statement/);
        expect(await readShow(show)).toMatchObject({
          status: 'completed',
          executionAttempts: 2,
          stagedOrdering: ordering,
        });
      },
    );

    // This run plans the winner's place while it is unpaid, and its read fails once it is paid.
    const failing = runShow(show, {
      beforePlacing: async staged => {
        planned.send();
        await winnerPaid.sent;
        await fault.beforePlacing(staged);
      },
    });
    let payingRun;
    try {
      await planned.sent;
      payingRun = await countedRun(show, { beforePlacing: notices.beforePlacing });
    } finally {
      winnerPaid.send();
      await failing;
    }

    expect(await fault.problem()).toBeNull();
    expect(await notices.problem()).toBeNull();
    await expectFinishedOnce(ready, payingRun);
  }, 180_000);

  it('waits for a payment that has begun, and then finds nothing left to pay', async () => {
    const ready = await showWithOneTryLeft();
    const { show, ordering } = ready;
    const winner = show.entrants.find(({ horse }) => horse.id === ordering.find(s => s.placement === 1).horseId);
    const fault = failWinnersRead();
    const logHeld = signal();
    let failureLog;
    // This run's read fails first; it is held while it records that, before it counts the try.
    const failing = runShow(show, {
      beforePlacing: async staged => {
        failureLog = await holdLock(barrierClient, tx => tx.$executeRaw`LOCK TABLE "cron_run_logs" IN EXCLUSIVE MODE`);
        logHeld.send();
        await fault.beforePlacing(staged);
      },
    });
    let horse;
    let paying;
    try {
      await logHeld.sent;
      await failureLog.waitForQueued(1);
      expect(await fault.problem()).toBeNull();

      // The paying run holds the show's row and waits for the horse; the failing one then counts.
      horse = await holdLock(barrierClient, horseRowLock(winner.horse.id));
      paying = countedRun(show);
      await horse.waitForQueued(1);
      await failureLog.release();
      await horse.waitForQueued(2);
    } finally {
      await failureLog?.release();
      await horse?.release();
      await Promise.allSettled([failing, paying]);
    }

    expect((await failing)?.message).toMatch(/canceling statement/);
    await expectFinishedOnce(ready, await paying);
  }, 180_000);

  /** The winner's horse is deleted before anyone is paid: its place is still paid to its player. */
  async function deleteWinnersHorse(show) {
    const { stagedOrdering: ordering } = await readShow(show);
    const winner = ordering.find(s => s.placement === 1);
    await prisma.horse.delete({ where: { id: winner.horseId } });
    return { ordering, winner };
  }
  const xpOf = userId => prisma.xpEvent.findMany({ where: { userId }, orderBy: { id: 'asc' } });

  it('does not quarantine a free show whose only open place, of a horse that is gone, has its XP', async () => {
    const show = await halfSettledShow(3, { prize: 0, entryFee: 0 });
    const { ordering, winner } = await deleteWinnersHorse(show);
    expect(await runShow(show)).toBeNull();
    const given = await xpOf(winner.userId);
    const placeXp = `Show ${show.showId} placing 1:`;
    expect(given.filter(event => event.reason.startsWith(placeXp))).toHaveLength(1);
    // As another run leaves it between its last payment and clearing the order.
    await prisma.show.update({
      where: { id: show.showId },
      data: { stagedOrdering: ordering, executionAttempts: 2 },
    });

    await recoveryThatFails(show, failWinnersRead());
    expect(await readShow(show)).toMatchObject({
      status: 'completed',
      executionAttempts: 2,
      stagedOrdering: ordering,
    });

    expect(await runShow(show)).toBeNull();
    expect(await readShow(show)).toMatchObject({ status: 'completed', stagedOrdering: null });
    expect(await xpOf(winner.userId)).toEqual(given);
  }, 180_000);

  it('counts a try when only the unpaid prize share is still owed', async () => {
    const show = await halfSettledShow(1);
    const { ordering, winner } = await deleteWinnersHorse(show);
    const { discipline } = await readShow(show);
    // The winner's place has its XP, so by itself it reads as settled; the host's share is not out.
    const reason = ownerPlacementXpReason(1, winner.horseName, discipline, show.showId);
    await prisma.xpEvent.create({ data: { userId: winner.userId, amount: 20, reason } });

    expect(await recordFailedPayout(await readShow(show))).toBe('counted');
    expect(await readShow(show)).toMatchObject({
      executionAttempts: 1,
      prizeEscrow: prize,
      stagedOrdering: ordering,
    });
  }, 180_000);

  it('still quarantines a show that owes a place, its horse there or gone', async () => {
    const { show } = await showWithOneTryLeft();
    await recoveryThatFails(show, failWinnersRead());
    expect(await readShow(show)).toMatchObject({
      status: 'quarantined',
      executionAttempts: 3,
      prizeEscrow: 500,
    });

    const gone = await halfSettledShow(3);
    const { winner } = await deleteWinnersHorse(gone);
    await prisma.show.update({ where: { id: gone.showId }, data: { executionAttempts: 2 } });
    await recoveryThatFails(gone, failWinnersRead());
    expect(await readShow(gone)).toMatchObject({
      status: 'quarantined',
      executionAttempts: 3,
      prizeEscrow: 500,
    });
    expect(await moneyOf(winner.userId)).toBe(0);
  }, 180_000);
});

describe('a run whose show is quarantined during its last payment', () => {
  it.each([
    ['a recovery', halfSettledShow, () => new Date()],
    ['a first run that stalled', dueShow, () => hoursAgo(3)],
  ])(
    '%s pays it, leaves the rest to Run Show, and is not reported or counted',
    async (_kind, makeShow, clock) => {
      const show = await makeShow(2);
      const fault = whileQueuedAt(2, playerRowLock, () =>
        prisma.show.update({
          where: { id: show.showId },
          data: { status: 'quarantined', executionAttempts: 3 },
        }),
      );

      const run = await countedRun(show, { now: clock(), beforePlacing: fault.beforePlacing });

      expect(await fault.problem()).toBeNull();
      const after = await readShow(show);
      expect(after).toMatchObject({ status: 'quarantined', executionAttempts: 3, prizeEscrow: 0 });
      expect(await walletsInOrder(show, after.stagedOrdering)).toEqual([500, 300]);
      expect(run).toEqual({ executed: 0, reported: [] });

      // Money went out after the quarantine: Diagnose must not say that none did.
      const { report } = await diagnoseQuarantinedShow(show.showId);
      expect(report).toContain('kind: half-settled (some placings already paid)');
      expect(report).not.toContain('no money has moved');
    },
    180_000,
  );
});

describe('what the log and Diagnose say of a failed place', () => {
  const notTried = 'Nightly show run (one placing was not tried: the show could not be read before its payment)';
  const rolledBack = 'Nightly show run (one placing failed to pay and rolled back)';

  it('tells a place that was never tried from a payment that rolled back, and money that is out', async () => {
    const show = await halfSettledShow(3);
    const errors = jest.spyOn(logger, 'error');
    await recoveryThatFails(show, failWinnersRead());
    await recoveryThatFails(show, failWinnersPayment());
    await recoveryThatFails(show, failWinnersRead());
    const logged = errors.mock.calls
      .map(([line]) => String(line))
      .filter(line => line.includes(`Show ${show.showId}: `) && line.includes('(placement 1)'));
    errors.mockRestore();
    expect(logged.map(line => /was not tried|failed and rolled back/.exec(line)?.[0])).toEqual([
      'was not tried',
      'failed and rolled back',
      'was not tried',
    ]);

    expect(await readShow(show)).toMatchObject({ status: 'quarantined', feeEscrow: 0 });
    const { report } = await diagnoseQuarantinedShow(show.showId);
    const tries = report
      .split('\n')
      .filter(line => /^### \d/.test(line))
      .map(line => line.split(' — ')[1]);
    expect(tries).toEqual([notTried, rolledBack, notTried]);

    // The fees went to the host at the first try: 0 is what is left, not what the host gets.
    expect(report).toContain('- Unpaid prize share back to host: 0 remaining; entry fees to host: 0 remaining');
    await prisma.show.update({
      where: { id: show.showId },
      data: { stagedOrdering: { damaged: true } },
    });
    expect((await diagnoseQuarantinedShow(show.showId)).report).toContain(
      '- Of that, the entry fees are known: 0 remaining to host, whatever the finishing order.',
    );
  }, 180_000);
});
