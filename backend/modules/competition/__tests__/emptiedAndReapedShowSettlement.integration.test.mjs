/**
 * emptiedAndReapedShowSettlement.integration.test.mjs (Equoria-4m2ca.6, Codex round 1)
 *
 * Four ways a settlement of a ridden theme show could end wrong, and the same faults in the other
 * shows that settle through the same code:
 *   1. the only entrant's horse is deleted before the run: the entry fee must leave escrow the way
 *      that show's fees always do (host, club, or out of the game), never stay held;
 *   2. an executor that stalled until the reaper took its claim must not settle the show when it
 *      goes on: not a cancelled one, not a quarantined one, not one another run holds;
 *   3. a run that stops right after it settled an emptied show leaves nothing to recover;
 *   4. Run Show says that coins leave the game when they do, not that a host receives them.
 *
 * Every show is entered through the live entry handler and settled by the real executor, reaper,
 * cancel and Run Show on a real database. The overlaps are forced with real row locks, never a
 * timer. A burn leaves no ledger row, so it is counted as the coins missing from everyone the show
 * can pay and from its own escrow columns, never on the shared accounts other files move.
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import {
  blockedSessionPids,
  createBarrierClient,
  holdLock,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { reapStaleExecutingShows } from '../../../services/jobs/impl/showExecutionReaper.mjs';
import { enterCompetitionShow } from '../controllers/competitionEntryController.mjs';
import { cancelShowByOwner } from '../shows/showCancelService.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { stageScoredOrdering } from '../shows/showOrdering.mjs';
import { diagnoseQuarantinedShow } from '../shows/showQuarantineDiagnosis.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';
import { completeClaimedShow, completeUnenteredShow } from '../shows/showSettlementRecovery.mjs';
import { createEscrowedShowRow } from './helpers/escrowedShowRow.mjs';
import { fakeRes, moneyOf } from './helpers/fundedShowFixtures.mjs';
import { createRunOwnerFixtures } from './helpers/runOwnerFixtures.mjs';

const prefix = 'TestFixture-4m2ca6r2';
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

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(
    () =>
      prisma.cronRunLog.deleteMany({
        where: {
          jobName: 'showFailure',
          OR: f.ids.show.map(id => ({ summary: { path: ['showId'], equals: id } })),
        },
      }),
    'show failure rows',
  );
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: { in: f.ids.user } } }), 'owner tool uses');
  cleanup.add(() => f.cleanup(), 'fixtures');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  await cleanup.run();
}, 120_000);

const ofClass = eventClass => ({
  prestigeEventClass: eventClass,
  prestigeOccurrenceKey: `${eventClass}/${prefix}-${uid()}/ridden/Dressage`,
});

/** What makes each kind of show, written once its entries are in; `prize` is held when it opens. */
const kinds = {
  theme: { prize: 1000, made: () => ofClass('seasonalEvent') },
  hosted: { prize: 1000, made: ({ host }) => ({ hostUserId: host.id, createdByUserId: host.id }) },
  club: { prize: 1000, made: ({ club }) => ({ createdByClubId: club.id }) },
  hostGone: { prize: 1000, made: () => ({}) },
  parade: { prize: 0, made: () => ({ showType: 'parade' }) },
  majorEvent: { prize: 0, made: () => ofClass('championship') },
};

async function makeClub(leader) {
  const club = await prisma.club.create({
    data: {
      name: `${prefix}-club-${uid()}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'settlement faults test club',
      leaderId: leader.id,
      treasuryBalance: 0,
    },
  });
  f.ids.club.push(club.id);
  return club;
}

/** A due show of one kind; `entrants` players paid the fee and place in order of entry. */
async function dueShow(kind, { entrants = 1 } = {}) {
  const { prize, made } = kinds[kind];
  const show = await createEscrowedShowRow(prisma, {
    name: `${prefix}-${uid()}`,
    discipline: 'Dressage',
    showType: 'ridden',
    entryFee: fee,
    prize,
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
  const host = await f.makePlayer();
  const club = kind === 'club' ? await makeClub(host) : null;
  const closeDate = new Date(Date.now() - 4 * hourMs);
  await prisma.show.update({
    where: { id: show.id },
    data: { openDate: new Date('2019-03-10T16:00:00Z'), closeDate, runDate: closeDate, ...made({ host, club }) },
  });
  return { id: show.id, players, horses, riderIds, host, club };
}

const deleteHorse = horse => prisma.horse.delete({ where: { id: horse.id } });

/** A show whose only entrant's horse is gone before the run. */
async function emptiedShow(kind) {
  const show = await dueShow(kind);
  await deleteHorse(show.horses[0]);
  return show;
}

/** The nightly run of this one show; the error it ended with, or null. */
async function runShow({ id }, { now = new Date(), beforeCompletion } = {}) {
  try {
    await executeClosedShows({ body: { showIds: [id] } }, null, {
      now,
      scoreRng: () => 0.5,
      statGainRng: () => 0.99,
      beforeCompletion,
    });
    return null;
  } catch (error) {
    return error;
  }
}

const readShow = ({ id }) => prisma.show.findUnique({ where: { id } });
const heldBy = async show => {
  const { prizeEscrow, feeEscrow } = await readShow(show);
  return { prize: prizeEscrow, fees: feeEscrow };
};
const nothing = { prize: 0, fees: 0 };
const treasuryOf = async ({ id }) => (await prisma.club.findUnique({ where: { id } })).treasuryBalance;
const walletsOf = async ({ players }) => {
  const wallets = [];
  for (const { id } of players) {
    wallets.push(await moneyOf(id));
  }
  return wallets;
};

/**
 * What `action` took out of this show's escrow, and how much of it left the game: the coins of the
 * show's players, host and club and of its own two escrow columns fall by exactly what is burned.
 */
async function coinsMoved(show, action) {
  const count = async () => {
    const { prize, fees } = await heldBy(show);
    const paid = [...(await walletsOf(show)), await moneyOf(show.host.id)];
    const club = show.club ? await treasuryOf(show.club) : 0;
    return { held: prize + fees, all: paid.reduce((sum, money) => sum + money, prize + fees + club) };
  };
  const before = await count();
  const result = await action();
  const after = await count();
  return { result, burned: before.all - after.all, fromEscrow: before.held - after.held };
}

const outcomeOf = promise =>
  promise.then(
    value => ({ value }),
    error => ({ error }),
  );

/** What a settlement gives beside coins: results, Horse Points and the month's material. */
async function awardsOf({ id, horses }) {
  const horseRows = await prisma.horse.findMany({ where: { id: { in: horses.map(h => h.id) } } });
  return {
    results: await prisma.competitionResult.count({ where: { showId: id } }),
    horsePoints: horseRows.reduce((sum, horse) => sum + horse.horseXp, 0),
    material: await prisma.craftingMaterialEntry.count({ where: { showId: id } }),
  };
}
const noAwards = { results: 0, horsePoints: 0, material: 0 };

const lockShowRow =
  ({ id }) =>
  tx =>
    tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${id} FOR UPDATE`;

/** The Head Admin's tools on a quarantined show, with even luck and no stat gains. */
async function quarantined(show) {
  await prisma.show.update({ where: { id: show.id }, data: { status: 'quarantined', executionAttempts: 3 } });
  return ownerTools();
}
async function ownerTools() {
  const actor = await f.makePlayer();
  return { actor: { id: actor.id, role: 'owner' }, scoreRng: () => 0.5, statGainRng: () => 0.99 };
}

/** What each kind does with the coins of an emptied show: burned, to the host, to the club, kept. */
const emptiedCases = [
  ['theme', { burned: 1100, host: 0, club: null, held: nothing }],
  ['hosted', { burned: 0, host: 1100, club: null, held: nothing }],
  ['club', { burned: 0, host: 0, club: 1100, held: nothing }],
  ['hostGone', { burned: 100, host: 0, club: null, held: { prize: 1000, fees: 0 } }],
  ['parade', { burned: 100, host: 0, club: null, held: nothing }],
  ['majorEvent', { burned: 100, host: 0, club: null, held: nothing }],
];

async function expectEmptiedCoins(show, moved, { burned, host, club, held }) {
  expect(await heldBy(show)).toEqual(held);
  expect(moved.burned).toBe(burned);
  expect(moved.fromEscrow).toBe(burned + host + (club ?? 0));
  expect(await moneyOf(show.host.id)).toBe(host);
  expect(show.club ? await treasuryOf(show.club) : null).toBe(club);
  expect(await walletsOf(show)).toEqual([0]);
}

describe('a show whose only entrant is gone before the run keeps no entry fee', () => {
  it.each(emptiedCases)(
    'the nightly run of a show of kind %s settles its fee once',
    async (kind, coins) => {
      const show = await emptiedShow(kind);

      const moved = await coinsMoved(show, () => runShow(show));

      expect(moved.result).toBeNull();
      expect(await readShow(show)).toMatchObject({ status: 'completed', stagedOrdering: null, claimedAt: null });
      await expectEmptiedCoins(show, moved, coins);
      expect((await coinsMoved(show, () => runShow(show))).fromEscrow).toBe(0);
    },
    180_000,
  );

  it.each(emptiedCases)(
    'Run Show of a show of kind %s does the same',
    async (kind, coins) => {
      const show = await emptiedShow(kind);
      const options = await quarantined(show);
      expect(await testRunQuarantinedShow(show.id, options)).toMatchObject({ passed: true });

      const moved = await coinsMoved(show, () => runQuarantinedShow(show.id, options));

      expect(moved.result).toMatchObject({ status: 'completed' });
      await expectEmptiedCoins(show, moved, coins);
    },
    180_000,
  );
});

describe('an executor that lost its claim while it stalled settles nothing', () => {
  const claimedAt = () => new Date(Date.now() - 3 * hourMs);

  it.each([
    ['theme', { burned: 1000, host: 0 }],
    ['hosted', { burned: 0, host: 1000 }],
  ])(
    'a %s show cancelled meanwhile stays cancelled, with no award',
    async (kind, coins) => {
      const show = await dueShow(kind, { entrants: 2 });
      const seen = {};

      const error = await runShow(show, {
        now: claimedAt(),
        beforeCompletion: async () => {
          // The field changes, so the reaper's own run must score it afresh and waits for this
          // rider: the owner cancels in the gap between the release and that run's claim.
          await deleteHorse(show.horses[1]);
          const rider = await holdLock(
            barrierClient,
            tx =>
              tx.$queryRaw`SELECT "riderId" FROM "rider_growth_profiles" WHERE "riderId" = ${show.riderIds[0]} FOR UPDATE`,
          );
          let reaping;
          try {
            reaping = outcomeOf(reapStaleExecutingShows({ showIds: [show.id] }));
            await rider.waitForQueued(1);
            seen.released = (await readShow(show)).status;
            seen.cancel = await coinsMoved(show, () => cancelShowByOwner(show.id));
          } finally {
            await rider.release();
          }
          seen.reaped = await reaping;
        },
      });

      expect(seen.released).toBe('open');
      expect(seen.cancel).toMatchObject({ result: { feesRefunded: 200 }, burned: coins.burned });
      expect(seen.reaped.error?.message).toMatch(/did not reach 'completed'/);
      expect(await readShow(show)).toMatchObject({ status: 'cancelled', executedAt: null });
      expect(await awardsOf(show)).toEqual(noAwards);
      expect(await walletsOf(show)).toEqual([100, 100]);
      expect(await moneyOf(show.host.id)).toBe(coins.host);
      expect(await heldBy(show)).toEqual(nothing);
      expect(error).toBeNull();
    },
    180_000,
  );

  it('a show the reaper quarantined waits, whole, for Run Show, which pays it once', async () => {
    const show = await dueShow('theme', { entrants: 2 });
    await prisma.show.update({ where: { id: show.id }, data: { executionAttempts: 2 } });

    const moved = await coinsMoved(show, () =>
      runShow(show, {
        now: claimedAt(),
        beforeCompletion: () => reapStaleExecutingShows({ showIds: [show.id] }),
      }),
    );

    expect(await readShow(show)).toMatchObject({ status: 'quarantined', executedAt: null, executionAttempts: 3 });
    expect(await heldBy(show)).toEqual({ prize: 1000, fees: 200 });
    expect(moved).toEqual({ result: null, burned: 0, fromEscrow: 0 });
    expect(await awardsOf(show)).toEqual(noAwards);

    const options = await ownerTools();
    expect(await testRunQuarantinedShow(show.id, options)).toMatchObject({ passed: true });
    await runQuarantinedShow(show.id, options);
    expect(await walletsOf(show)).toEqual([500, 300]);
    expect(await awardsOf(show)).toEqual({ results: 2, horsePoints: 30, material: 2 });
  }, 180_000);

  it('a show the reaper ran again is left as that run settled it', async () => {
    const show = await dueShow('theme', { entrants: 2 });
    let settled;

    const error = await runShow(show, {
      now: claimedAt(),
      beforeCompletion: async () => {
        await reapStaleExecutingShows({ showIds: [show.id] });
        settled = await readShow(show);
      },
    });

    expect(settled).toMatchObject({ status: 'completed', executionAttempts: 1 });
    expect(await readShow(show)).toEqual(settled);
    expect(await walletsOf(show)).toEqual([500, 300]);
    expect(await awardsOf(show)).toEqual({ results: 2, horsePoints: 30, material: 2 });
    expect(error).toBeNull();
  }, 180_000);

  it('a claim another run holds now is not completed or restaged by the run that lost it', async () => {
    const show = await dueShow('theme', { entrants: 2 });
    const lost = claimedAt();
    const seen = {};

    const error = await runShow(show, {
      beforeCompletion: async () => {
        const held = await readShow(show);
        seen.completed = await completeClaimedShow(held, lost);
        await completeUnenteredShow(held, lost);
        seen.restaged = await stageScoredOrdering(show.id, [], { from: 'executing', claimedAt: lost, now: lost });
        seen.untouched = (await readShow(show)).stagedOrdering?.length === 2;
        seen.show = await readShow(show);
        seen.held = held;
      },
    });

    expect(seen.completed).toBeNull();
    expect(seen.restaged).toBeNull();
    expect(seen.show).toEqual(seen.held);
    expect(error).toBeNull();
    expect(await walletsOf(show)).toEqual([500, 300]);
  }, 180_000);
});

describe('a run that stops right after it settled an emptied show', () => {
  it.each(['theme', 'hosted'])(
    'leaves a %s show that later runs find finished, not one they quarantine',
    async kind => {
      const show = await emptiedShow(kind);
      let reached;
      let goOn;
      const atCompletion = new Promise(resolve => {
        reached = resolve;
      });
      const gate = new Promise(resolve => {
        goOn = resolve;
      });
      const running = runShow(show, {
        beforeCompletion: () => {
          reached();
          return gate;
        },
      });
      await atCompletion;

      // The completion waits for the first lock and the second lock waits behind it, so the second
      // one holds the show the moment the completion has committed.
      const first = await holdLock(barrierClient, lockShowRow(show));
      let second;
      try {
        goOn();
        await first.waitForQueued(1);
        second = openRowLockBarrier(barrierClient, lockShowRow(show));
        await first.waitForQueued(2);
      } finally {
        await first.release();
      }
      const stop = await second;
      let settled;
      try {
        await Promise.race([running, outcomeOf(waitForBlockedSessions(barrierClient, stop.pid, 1))]);
        settled = await readShow(show);
        // Stop the run here: whatever it still wanted to write to this show never happens.
        for (const pid of await blockedSessionPids(barrierClient, stop.pid)) {
          await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
        }
        await running;
      } finally {
        await stop.release();
      }
      expect(settled.status).toBe('completed');

      await prisma.show.update({
        where: { id: show.id },
        data: { executedAt: new Date(Date.now() - hourMs) },
      });
      const later = [];
      for (let night = 0; night < 3; night += 1) {
        later.push(await runShow(show));
      }

      expect(later).toEqual([null, null, null]);
      expect(await readShow(show)).toMatchObject({
        status: 'completed',
        stagedOrdering: null,
        executionAttempts: 0,
        prizeEscrow: 0,
        feeEscrow: 0,
      });
    },
    180_000,
  );
});

describe('Run Show names where the coins go', () => {
  const lastUse = async show =>
    (
      await prisma.staffActionLog.findFirst({
        where: { targetType: 'show', targetId: String(show.id) },
        orderBy: { id: 'desc' },
      })
    ).after;

  it('a theme show has no host: 400 EQ leaves the game, in the preview, the record and Diagnose', async () => {
    const show = await dueShow('theme', { entrants: 2 });
    const options = await quarantined(show);

    const tested = await testRunQuarantinedShow(show.id, options);

    const noHost = { entryFeesToHost: 0, coinsBurned: 400 };
    expect(tested).toMatchObject({
      passed: true,
      hasHost: false,
      prizeToPlacings: 800,
      unpaidPrizeShareToHost: 0,
      coinsIn: 1200,
      coinsOut: 1200,
      ...noHost,
    });
    expect(await lastUse(show)).toMatchObject({ action: 'testRun', prizeToPlacings: 800, ...noHost });
    const { report } = await diagnoseQuarantinedShow(show.id);
    expect(report).toContain('No host: 400 of entry fees and unwon prize the placings do not take leaves the game');
    expect(report).toContain('Unpaid prize share back to host: 0; entry fees to host: 0');

    const moved = await coinsMoved(show, () => runQuarantinedShow(show.id, options));

    expect(moved.burned).toBe(400);
    expect(await lastUse(show)).toMatchObject({ action: 'runShow', ...noHost });
  }, 180_000);

  it('an emptied theme show: the whole 1,100 EQ leaves the game', async () => {
    const show = await emptiedShow('theme');
    const options = await quarantined(show);

    expect(await testRunQuarantinedShow(show.id, options)).toMatchObject({
      hasHost: false,
      unpaidPrizeShareToHost: 0,
      entryFeesToHost: 0,
      coinsBurned: 1100,
    });
  }, 180_000);

  it('a hosted show still reports what its host receives, and burns nothing', async () => {
    const show = await dueShow('hosted', { entrants: 2 });
    const options = await quarantined(show);

    expect(await testRunQuarantinedShow(show.id, options)).toMatchObject({
      hasHost: true,
      unpaidPrizeShareToHost: 200,
      entryFeesToHost: 200,
      coinsBurned: 0,
    });
    const { report } = await diagnoseQuarantinedShow(show.id);
    expect(report).toContain('- Unpaid prize share back to host: 200; entry fees to host: 200');
    await runQuarantinedShow(show.id, options);
    expect(await lastUse(show)).toMatchObject({ entryFeesToHost: 200, coinsBurned: 0 });
    expect(await moneyOf(show.host.id)).toBe(400);
  }, 180_000);

  it('a show whose fee came in after its test run is not settled on that test run', async () => {
    const show = await dueShow('theme');
    const options = await quarantined(show);
    await testRunQuarantinedShow(show.id, options);
    await prisma.show.update({ where: { id: show.id }, data: { feeEscrow: { decrement: 1 } } });

    await expect(runQuarantinedShow(show.id, options)).rejects.toMatchObject({ code: 'testRunStale' });

    await prisma.show.update({ where: { id: show.id }, data: { feeEscrow: { increment: 1 } } });
  }, 180_000);
});
// title probe
