/**
 * runThatLostItsClaim.integration.test.mjs (Equoria-4m2ca.6, Codex round 2)
 *
 * 1. A run that stalled until another run took its show over ends quietly: it settles, counts and
 *    announces nothing. While it scores the final entries the reaper takes its claim; while it pays
 *    the placings a recovery pays them, or the show is quarantined.
 * 2. Diagnose gives no amount for a show whose finishing order is not saved yet.
 *
 * Real shows, entered through the live entry handler, on a real database. The overlaps are forced
 * with real row locks and one test seam (beforePlacing), never a timer.
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { reapStaleExecutingShows } from '../../../services/jobs/impl/showExecutionReaper.mjs';
import { enterCompetitionShow } from '../controllers/competitionEntryController.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { diagnoseQuarantinedShow } from '../shows/showQuarantineDiagnosis.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { recordFailedSettlementAttempt } from '../shows/showSettlementRecovery.mjs';
import { createEscrowedShowRow } from './helpers/escrowedShowRow.mjs';
import { fakeRes, moneyOf } from './helpers/fundedShowFixtures.mjs';
import { createRunOwnerFixtures } from './helpers/runOwnerFixtures.mjs';

const prefix = 'TestFixture-4m2ca6r3';
const uid = () => randomBytes(5).toString('hex');
const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;
const fee = 100;
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

const f = createRunOwnerFixtures(prefix);
const barrierClient = createBarrierClient();

afterEach(() => {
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
  cleanup.add(() => prisma.cronRunLog.deleteMany({ where: failureRows(f.ids.show) }), 'show failure rows');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: { in: f.ids.user } } }), 'owner tool uses');
  cleanup.add(() => f.cleanup(), 'fixtures');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  await cleanup.run();
}, 120_000);

/** A due show with a held prize of 1,000 EQ; `entrants` players paid the fee and place in order. */
async function dueShow({ entrants, hosted = false }) {
  const show = await createEscrowedShowRow(prisma, {
    name: `${prefix}-${uid()}`,
    discipline: 'Dressage',
    showType: 'ridden',
    entryFee: fee,
    prize: 1000,
    levelMin: 1,
    levelMax: 999,
    status: 'open',
    openDate: new Date(Date.now() - hourMs),
    closeDate: new Date(Date.now() + 7 * dayMs),
    runDate: new Date(Date.now() + 7 * dayMs),
  });
  f.ids.show.push(show.id);
  const players = [];
  const horses = [];
  const riderIds = [];
  for (let i = 0; i < entrants; i += 1) {
    const player = await f.makePlayer(fee);
    const horse = await f.makeHorse(player, 95 - i * 13);
    const { rider } = await giveEligibleRider(prisma, { horseId: horse.id, userId: player.id }, f.ids.rider);
    const res = fakeRes();
    await enterCompetitionShow({ user: { id: player.id }, body: { horseId: horse.id, showId: show.id } }, res);
    expect(res.statusCode).toBe(201);
    players.push(player);
    horses.push(horse);
    riderIds.push(rider.id);
  }
  const host = hosted ? await f.makePlayer() : null;
  const closeDate = new Date(Date.now() - 4 * hourMs);
  await prisma.show.update({
    where: { id: show.id },
    data: {
      openDate: new Date('2019-03-10T16:00:00Z'),
      closeDate,
      runDate: closeDate,
      ...(host
        ? { hostUserId: host.id, createdByUserId: host.id }
        : {
            prestigeEventClass: 'seasonalEvent',
            prestigeOccurrenceKey: `seasonalEvent/${prefix}-${uid()}/ridden/Dressage`,
          }),
    },
  });
  return { id: show.id, players, horses, riderIds };
}

/** The nightly run of this one show; the error it ended with, or null. */
async function runShow({ id }, { now = new Date(), beforePlacing } = {}) {
  try {
    await executeClosedShows({ body: { showIds: [id] } }, null, {
      now,
      scoreRng: () => 0.5,
      statGainRng: () => 0.99,
      beforePlacing,
    });
    return null;
  } catch (error) {
    return error;
  }
}

const threeHoursAgo = () => new Date(Date.now() - 3 * hourMs);
const readShow = ({ id }) => prisma.show.findUnique({ where: { id } });
const outcomeOf = promise =>
  promise.then(
    value => ({ value }),
    error => ({ error }),
  );
const walletsOf = async ({ players }) => {
  const wallets = [];
  for (const { id } of players) {
    wallets.push(await moneyOf(id));
  }
  return wallets;
};
const failuresOf = async ({ id }) =>
  (await prisma.cronRunLog.findMany({ where: failureRows([id]), orderBy: { id: 'asc' } })).map(
    row => row.summary.source,
  );
const resultsOf = ({ id }) => prisma.competitionResult.count({ where: { showId: id } });
const noticesOf = ({ players }) =>
  prisma.notification.count({
    where: { userId: { in: players.map(p => p.id) }, type: 'competitionPlacement' },
  });

const lockShowRow =
  ({ id }) =>
  tx =>
    tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${id} FOR UPDATE`;
const lockUserRow =
  ({ id }) =>
  tx =>
    tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR UPDATE`;
const lockRiderRow = riderId => tx =>
  tx.$queryRaw`SELECT "riderId" FROM "rider_growth_profiles" WHERE "riderId" = ${riderId} FOR UPDATE`;
const cancelStatement = pid => barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;

async function ownerTools() {
  const actor = await f.makePlayer();
  return { actor: { id: actor.id, role: 'owner' }, scoreRng: () => 0.5, statGainRng: () => 0.99 };
}

/**
 * Start a run whose field changes between its read and its claim, and stall it where it scores the
 * final entries: `rider` holds the row that scoring waits for.
 */
async function stallWhileRescoring(show, now) {
  const claimGate = await holdLock(barrierClient, lockShowRow(show));
  let running;
  let rider;
  try {
    running = runShow(show, { now });
    await claimGate.waitForQueued(1);
    await prisma.horse.delete({ where: { id: show.horses[1].id } });
    rider = await holdLock(barrierClient, lockRiderRow(show.riderIds[0]));
  } finally {
    await claimGate.release();
  }
  await rider.waitForQueued(1);
  const [pid] = await blockedSessionPids(barrierClient, rider.pid);
  expect(await readShow(show)).toMatchObject({ status: 'executing', claimedAt: now });
  return { running, rider, pid };
}

describe('a run whose claim the reaper took while it scored the final entries', () => {
  it.each(['goes on', 'fails'])(
    'is not a second failed try when it %s',
    async ending => {
      const show = await dueShow({ entrants: 2 });
      const { running, rider, pid } = await stallWhileRescoring(show, threeHoursAgo());
      let before;
      try {
        // The reaper counts the stalled run (1) and runs the show again; that run is stopped in its
        // scoring, before its claim, and counts too (2). The show is open when the first goes on.
        const reaping = outcomeOf(reapStaleExecutingShows({ showIds: [show.id] }));
        await rider.waitForQueued(2);
        const waiting = [
          ...(await blockedSessionPids(barrierClient, rider.pid)),
          ...(await blockedSessionPids(barrierClient, pid)),
        ].filter(other => other !== pid);
        await cancelStatement(waiting[0]);
        expect((await reaping).error?.message).toMatch(/did not reach 'completed'/);
        before = await readShow(show);
        expect(before).toMatchObject({ status: 'open', executionAttempts: 2 });
        if (ending === 'fails') {
          await cancelStatement(pid);
          await running;
        }
      } finally {
        await rider.release();
      }

      const error = await running;
      expect(await readShow(show)).toEqual(before);
      expect(error).toBeNull();
      expect(await failuresOf(show)).toEqual(['reaperStranded', 'nightlyRun']);
      expect(await resultsOf(show)).toBe(0);

      expect(await runShow(show)).toBeNull();
      expect(await readShow(show)).toMatchObject({ status: 'completed', prizeEscrow: 0, feeEscrow: 0 });
      expect(await walletsOf(show)).toEqual([500, 0]);
    },
    180_000,
  );

  it('a run that fails while it still holds its claim reports it once and leaves the count to the reaper', async () => {
    const show = await dueShow({ entrants: 2 });
    const now = new Date();
    const { running, rider, pid } = await stallWhileRescoring(show, now);
    try {
      await cancelStatement(pid);
      expect(await running).not.toBeNull();
    } finally {
      await rider.release();
    }
    expect(await readShow(show)).toMatchObject({ status: 'executing', claimedAt: now, executionAttempts: 0 });
    expect(await failuresOf(show)).toEqual(['nightlyRun']);
  }, 180_000);
});

/** Start a run that completes the show and pays the winner, then waits for `goOn` before second place. */
async function stallAfterWinner(show) {
  let reached;
  let goOn;
  const atSecond = new Promise(resolve => {
    reached = resolve;
  });
  const gate = new Promise(resolve => {
    goOn = resolve;
  });
  const running = runShow(show, {
    now: threeHoursAgo(),
    beforePlacing: ({ placement }) => {
      if (placement === 2) {
        reached();
        return gate;
      }
      return undefined;
    },
  });
  await Promise.race([atSecond, running]);
  expect(await readShow(show)).toMatchObject({ status: 'completed', prizeEscrow: 500 });
  expect(await resultsOf(show)).toBe(1);
  return { running, goOn };
}

describe('a run that stalled while it paid the placings', () => {
  it('pays, counts and announces nothing a recovery has paid since', async () => {
    const show = await dueShow({ entrants: 3 });
    const { running, goOn } = await stallAfterWinner(show);
    const third = await holdLock(barrierClient, lockUserRow(show.players[2]));
    let recovering;
    try {
      // The recovery pays second place and waits at third: the show is not finished yet.
      recovering = runShow(show);
      await third.waitForQueued(1);
      expect(await resultsOf(show)).toBe(2);
      goOn();
      await third.waitForQueued(2);
    } finally {
      goOn();
      await third.release();
    }

    expect([await running, await recovering]).toEqual([null, null]);
    expect(await readShow(show)).toMatchObject({
      status: 'completed',
      stagedOrdering: null,
      executionAttempts: 0,
      prizeEscrow: 0,
      feeEscrow: 0,
    });
    expect(await walletsOf(show)).toEqual([500, 300, 200]);
    expect(await failuresOf(show)).toEqual([]);
    expect(await noticesOf(show)).toBe(3);
  }, 180_000);

  it('stops at a show a recovery has finished', async () => {
    const show = await dueShow({ entrants: 2 });
    const { running, goOn } = await stallAfterWinner(show);
    let settled;
    try {
      expect(await runShow(show)).toBeNull();
      settled = await readShow(show);
    } finally {
      goOn();
    }

    const error = await running;
    expect(settled).toMatchObject({ status: 'completed', stagedOrdering: null, executionAttempts: 0 });
    expect(await readShow(show)).toEqual(settled);
    expect(error).toBeNull();
    expect(await walletsOf(show)).toEqual([500, 300]);
    expect(await noticesOf(show)).toBe(2);
  }, 180_000);

  it('leaves a show quarantined since whole for Run Show', async () => {
    const show = await dueShow({ entrants: 2 });
    const { running, goOn } = await stallAfterWinner(show);
    let held;
    try {
      held = await prisma.show.update({
        where: { id: show.id },
        data: { status: 'quarantined', executionAttempts: 3 },
      });
    } finally {
      goOn();
    }

    expect(await running).toBeNull();
    expect(await readShow(show)).toEqual(held);
    expect(await resultsOf(show)).toBe(1);

    const options = await ownerTools();
    expect(await testRunQuarantinedShow(show.id, options)).toMatchObject({ passed: true, coinsBurned: 400 });
    await runQuarantinedShow(show.id, options);
    expect(await walletsOf(show)).toEqual([500, 300]);
  }, 180_000);

  it('leaves the order and the unwon prize of a show quarantined during its last payment', async () => {
    const show = await dueShow({ entrants: 2 });
    const { running, goOn } = await stallAfterWinner(show);
    const second = await holdLock(barrierClient, lockUserRow(show.players[1]));
    let held;
    try {
      goOn();
      await second.waitForQueued(1);
      held = await prisma.show.update({
        where: { id: show.id },
        data: { status: 'quarantined', executionAttempts: 3 },
      });
    } finally {
      goOn();
      await second.release();
    }

    // The payment that had begun is made, once; the owner's Run Show finishes the rest.
    expect(await running).toBeNull();
    expect(await readShow(show)).toMatchObject({
      status: 'quarantined',
      stagedOrdering: held.stagedOrdering,
      executionAttempts: 3,
      prizeEscrow: 200,
    });
    expect(await walletsOf(show)).toEqual([500, 300]);

    const options = await ownerTools();
    expect(await testRunQuarantinedShow(show.id, options)).toMatchObject({ passed: true, coinsBurned: 200 });
    await runQuarantinedShow(show.id, options);
    expect(await readShow(show)).toMatchObject({ status: 'completed', stagedOrdering: null, prizeEscrow: 0 });
    expect(await walletsOf(show)).toEqual([500, 300]);
  }, 180_000);

  it('a failed try is not counted on a show that is fully paid', async () => {
    const show = await dueShow({ entrants: 1 });
    expect(await runShow(show)).toBeNull();
    await prisma.show.update({ where: { id: show.id }, data: { executionAttempts: 2 } });

    expect(await recordFailedSettlementAttempt(show.id)).toBe('skipped');
    expect(await readShow(show)).toMatchObject({ status: 'completed', executionAttempts: 2 });
  }, 180_000);
});

describe('Diagnose of a quarantined show whose finishing order is not saved', () => {
  const quarantine = (show, data = {}) =>
    prisma.show.update({
      where: { id: show.id },
      data: { status: 'quarantined', executionAttempts: 3, ...data },
    });
  const reportOf = async show => (await diagnoseQuarantinedShow(show.id)).report;

  it('a theme show: the amount leaving the game is not known until a test run saves the order', async () => {
    const show = await dueShow({ entrants: 2 });
    await quarantine(show);

    const report = await reportOf(show);
    expect(report).toContain(
      '- No host: how much of the entry fees and unwon prize leaves the game is not known yet. This show has no usable finishing order yet; Test run works it out.',
    );
    expect(report).toContain('- Placements readable: NO (none is saved yet)');
    expect(report).not.toMatch(/No host: \d/);
    expect(report).not.toContain('back to host: 0');

    expect(await testRunQuarantinedShow(show.id, await ownerTools())).toMatchObject({ coinsBurned: 400 });
    expect(await reportOf(show)).toContain('- No host: 400 of entry fees and unwon prize');
  }, 180_000);

  it('a hosted show: no amount for the host either', async () => {
    const show = await dueShow({ entrants: 2, hosted: true });
    await quarantine(show);

    const report = await reportOf(show);
    expect(report).toContain(
      '- How much of the prize and entry fees the placings do not take is not known yet. This show has no usable finishing order yet; Test run works it out.',
    );
    expect(report).not.toContain('back to host:');
  }, 180_000);

  it('a half-paid show whose saved order cannot be read says so, with no amount', async () => {
    const show = await dueShow({ entrants: 2 });
    await quarantine(show, { executedAt: threeHoursAgo(), stagedOrdering: { damaged: true } });

    const report = await reportOf(show);
    expect(report).toContain(
      '- No host: how much of the entry fees and unwon prize leaves the game is not known yet. The saved finishing order cannot be read.',
    );
    expect(report).toContain('- Placements readable: NO (the staged ordering cannot be read)');
    expect(report).not.toMatch(/No host: \d/);
  }, 180_000);

  it('a theme show nobody is left in: every coin leaves the game, which is known', async () => {
    const show = await dueShow({ entrants: 1 });
    await prisma.horse.delete({ where: { id: show.horses[0].id } });
    await quarantine(show);

    expect(await reportOf(show)).toContain('- No host: 1100 of entry fees and unwon prize');
  }, 180_000);
});
