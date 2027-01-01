/**
 * A show settles while the rider of an entered foal and of the foal's dam leaves (Equoria-qtkfo).
 *
 * A settlement updates its horses more than once, and from the second time on PostgreSQL checks
 * all their foreign keys again, so it needs the dam's row too. Taken only then, it was a deadlock:
 * the leaving held the dam FOR UPDATE and waited for the foal, which the settlement held. The
 * settlements now take the horses and their parents in one pass, lowest id first, as the leaving
 * takes its own (holdHorsesAndParentsTx).
 *
 * Run Show updates the riders in placing order in one transaction, where the weekly retirement
 * takes them lowest id first. It now holds them all, lowest id first, before the first payout.
 *
 * The order is forced, not timed: another connection holds the row the settlement waits for with
 * the first of its locks in hand, then the leaving starts and waits behind it.
 *
 * Real DB, real HTTP, real entries, real settlements, real retirement pass. No mocks.
 *
 * The retirement pass acts on every player's riders, so the file takes the
 * game-wide suite lock.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { giveEligibleGroom, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { cleanupTestData, createTestShow, createTestUser } from '../../../tests/helpers/testAuth.mjs';
import { sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { processRiderRetirement } from '../../riders/index.mjs';
import { enterCompetitionShow } from '../controllers/competitionEntryController.mjs';
import { executeConformationShow } from '../services/conformationShowService.mjs';
import { createShow } from '../shows/showController.mjs';
import { executeClosedShows } from '../shows/showExecutionService.mjs';
import { readShowFailures, showFailureJobName } from '../shows/showFailureLog.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../shows/showQuarantineResolution.mjs';

const prefix = 'TestFixture-settleLeaving';
const origin = 'http://localhost:3000';
const dayMs = 24 * 60 * 60 * 1000;
const fee = 100;
const prize = 10 * fee;
const conformationFee = 120;
const tag = () => randomBytes(4).toString('hex');
const actor = { id: randomUUID(), role: 'owner' };
const statGainRng = () => 0.99;
const savedCommitSha = process.env.RAILWAY_GIT_COMMIT_SHA;
const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const riderIds = [];
const groomIds = [];
const showIds = [];
let barrierClient;
let csrf;

beforeAll(async () => {
  process.env.RAILWAY_GIT_COMMIT_SHA = 'feed5eed33333333333333333333333333333333';
  barrierClient = createBarrierClient();
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  const shows = () => ({ in: showIds });
  cleanup.add(
    () =>
      prisma.cronRunLog.deleteMany({
        where: { jobName: showFailureJobName, OR: showIds.map(id => ({ summary: { path: ['showId'], equals: id } })) },
      }),
    'show failure rows',
  );
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: actor.id } }), 'action log');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: shows() } }), 'results');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: shows() } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: shows() } }), 'shows');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }), 'groom assignments');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { riderId: { in: riderIds } } }), 'rider assignments');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  // The foals before their dams.
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds }, damId: { not: null } } }), 'foals');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'ledger rows');
  csrf = await fetchCsrf(app);
}, 120000);

afterAll(async () => {
  if (savedCommitSha === undefined) {
    delete process.env.RAILWAY_GIT_COMMIT_SHA;
  } else {
    process.env.RAILWAY_GIT_COMMIT_SHA = savedCommitSha;
  }
  await cleanup.run();
  await cleanupTestData();
}, 60000);

async function makePlayer(money) {
  const name = `${prefix}-${tag()}`;
  const { user, token } = await createTestUser({ username: name, email: `${name}@example.com`, money });
  userIds.push(user.id);
  return { ...user, token };
}

const makeHorse = (player, years, extra = {}) =>
  createTestHorse(
    prisma,
    {
      name: `${prefix}-horse-${tag()}`,
      sex: 'Mare',
      dateOfBirth: birthDateForAge(years),
      age: years,
      userId: player.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      lastVettedDate: new Date(),
      ...extra,
    },
    horseIds,
  );

function sendAs({ token }, method, path) {
  const call = request(app)[method](path);
  return call
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken);
}

/** A player whose one rider rides a mare and her foal. */
async function foalAndDam() {
  const player = await makePlayer(fee + conformationFee);
  const dam = await makeHorse(player, 12);
  const foal = await makeHorse(player, 7, { damId: dam.id });
  expect(dam.id).toBeLessThan(foal.id); // so the leaving takes the dam first
  const { rider } = await giveEligibleRider(prisma, { horseId: foal.id, userId: player.id }, riderIds);
  await prisma.riderAssignment.create({ data: { riderId: rider.id, horseId: dam.id, userId: player.id } });
  return { player, dam, foal, rider };
}

function fakeRes() {
  const res = { statusCode: 200, body: null };
  res.status = code => Object.assign(res, { statusCode: code });
  res.json = body => Object.assign(res, { body });
  return res;
}

/** A ridden show with its prize in escrow, entered through the real controllers, now due. */
async function riddenShow(entrants) {
  const host = await makePlayer(prize);
  const created = fakeRes();
  await createShow(
    {
      user: { id: host.id },
      body: { name: `${prefix}-ridden-${tag()}`, discipline: 'Dressage', entryFee: fee, level: 1 },
    },
    created,
  );
  expect(created.statusCode).toBe(201);
  const showId = created.body.data.show.id;
  showIds.push(showId);
  for (const { player, horse } of entrants) {
    const entered = fakeRes();
    await enterCompetitionShow({ user: { id: player.id }, body: { horseId: horse.id, showId } }, entered);
    expect(entered.statusCode).toBe(201);
  }
  await prisma.show.update({ where: { id: showId }, data: { closeDate: new Date(Date.now() - dayMs) } });
  return showId;
}

/** The show as the third failed night leaves it, its places staged in the order given, test run. */
async function quarantine(showId, placed) {
  await prisma.show.update({
    where: { id: showId },
    data: {
      status: 'quarantined',
      executionAttempts: 3,
      stagedOrdering: placed.map(({ player, horse, rider }, i) => ({
        horseId: horse.id,
        userId: player.id,
        horseName: horse.name,
        score: 90 - i,
        placement: i + 1,
        riderId: rider.id,
      })),
    },
  });
  const testRun = await testRunQuarantinedShow(showId, { actor, statGainRng });
  expect(testRun.error).toBeUndefined();
  expect(testRun.passed).toBe(true);
}

/** Starts each in turn while another connection holds `lock`, lets go of it, and settles them all. */
async function raceBehind(lock, starters) {
  const among = await appPoolSessionPids(prisma);
  const barrier = await openRowLockBarrier(barrierClient, lock);
  const started = [];
  let settled;
  try {
    for (const start of starters) {
      started.push(Promise.resolve(start()));
      await waitForBlockedSessions(barrierClient, barrier.pid, started.length, 15000, { among });
    }
  } finally {
    // Nothing may still run when the clean-up starts, whatever failed.
    try {
      await barrier.release();
    } finally {
      settled = await Promise.allSettled(started);
    }
  }
  return settled;
}

const horseHeld =
  ({ id }) =>
  tx =>
    tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${id} FOR NO KEY UPDATE`;

const nightlyRun = {
  settlement: 'the nightly run of a ridden show',
  prepare: async entrant => {
    const showId = await riddenShow([entrant]);
    return { showId, settle: () => executeClosedShows({ body: { showIds: [showId] } }, fakeRes(), { statGainRng }) };
  },
};

const runShow = {
  settlement: 'Run Show',
  prepare: async entrant => {
    const showId = await riddenShow([entrant]);
    await quarantine(showId, [entrant]);
    return { showId, settle: () => runQuarantinedShow(showId, { actor, statGainRng }) };
  },
};

const conformationClass = {
  settlement: 'the settlement of a conformation class',
  prepare: async ({ player, horse }) => {
    const host = await makePlayer(0);
    const { groom } = await giveEligibleGroom(
      prisma,
      { horseId: horse.id, userId: player.id, assignment: { createdAt: new Date(Date.now() - 5 * dayMs) } },
      groomIds,
    );
    const closeDate = new Date(Date.now() + 6 * dayMs);
    const show = await createTestShow({
      name: `${prefix}-conformation-${tag()}`,
      discipline: 'Conformation',
      showType: 'conformation',
      status: 'open',
      entryFee: conformationFee,
      prize: 0,
      levelMin: 1,
      levelMax: 10,
      openDate: new Date(Date.now() - dayMs),
      closeDate,
      runDate: closeDate,
      createdByUserId: host.id,
    });
    showIds.push(show.id);
    const entry = await sendAs(player, 'post', '/api/v1/competition/conformation/enter').send({
      horseId: horse.id,
      groomId: groom.id,
      showId: show.id,
    });
    expect(entry.status).toBe(201);
    const now = new Date(closeDate.getTime() + 1000);
    return { showId: show.id, settle: () => executeConformationShow(show.id, { now }) };
  },
};

describe('a show settles while the rider of an entered foal and its dam is let go (Equoria-qtkfo)', () => {
  it.each([nightlyRun, runShow, conformationClass])(
    '$settlement: it and the letting go both finish',
    async ({ prepare }) => {
      const { player, dam, foal, rider } = await foalAndDam();
      const { showId, settle } = await prepare({ player, horse: foal, rider });
      const before = await prisma.horse.findUnique({ where: { id: foal.id } });

      const [settled, left] = await raceBehind(horseHeld(foal), [
        settle,
        () => sendAs(player, 'delete', `/api/v1/riders/${rider.id}/dismiss`).send({}),
      ]);

      // The nightly run reports a payout the database stopped as a failure of the show.
      expect({
        settlement: settled.reason?.message,
        failures: (await readShowFailures(showId)).map(f => f.message),
        leaving: left.reason ?? [left.value.status, left.value.body.message],
      }).toEqual({ settlement: undefined, failures: [], leaving: [200, expect.anything()] });
      const show = await prisma.show.findUnique({ where: { id: showId } });
      expect([show.status, show.prizeEscrow, show.feeEscrow]).toEqual(['completed', 0, 0]);
      const results = await prisma.competitionResult.findMany({ where: { showId } });
      expect(results.map(r => r.horseId)).toEqual([foal.id]);
      const after = await prisma.horse.findUnique({ where: { id: foal.id } });
      expect(after.horseXp).toBeGreaterThan(before.horseXp);
      expect(after.damId).toBe(dam.id);
      expect(await prisma.riderAssignment.count({ where: { riderId: rider.id, isActive: true } })).toBe(0);
    },
    120000,
  );
});

describe('Run Show while the riders it credits retire (Equoria-qtkfo)', () => {
  it('a rider placed above one with a lower id: both finish', async () => {
    const entrants = [];
    for (let i = 0; i < 2; i += 1) {
      const player = await makePlayer(fee);
      const horse = await makeHorse(player, 7);
      const { rider } = await giveEligibleRider(
        prisma,
        {
          horseId: horse.id,
          userId: player.id,
          rider: {
            startAge: 20,
            careerWeeks: 30,
            riderRetirementSchedule: {
              create: { retirementAge: 50, noticeSentAt: sameGameClockDaysLater(new Date(), -7) },
            },
          },
        },
        riderIds,
      );
      entrants.push({ player, horse, rider });
    }
    const [low, high] = entrants;
    expect(low.rider.id).toBeLessThan(high.rider.id); // so the retirement takes this one first
    const showId = await riddenShow(entrants);
    await quarantine(showId, [high, low]);
    // Off the horses since the show closed: nothing but the rider rows is common to both.
    const both = [low.rider.id, high.rider.id];
    await prisma.riderAssignment.updateMany({ where: { riderId: { in: both } }, data: { isActive: false } });

    const [ran, retired] = await raceBehind(
      tx => tx.$queryRaw`SELECT "riderId" FROM "rider_growth_profiles" WHERE "riderId" = ${high.rider.id} FOR UPDATE`,
      [() => runQuarantinedShow(showId, { actor, statGainRng }), () => processRiderRetirement()],
    );

    expect({ runShow: ran.reason?.message, retirement: retired.reason?.message }).toEqual({
      runShow: undefined,
      retirement: undefined,
    });
    expect(ran.value).toEqual({ showId, status: 'completed', settled: 2 });
    expect(retired.value.retiredIds).toEqual(expect.arrayContaining(both));
    const riders = await prisma.rider.findMany({ where: { id: { in: both } }, orderBy: { id: 'asc' } });
    expect(riders.map(r => [r.retired, r.totalCompetitions, r.totalWins])).toEqual([
      [true, 1, 0],
      [true, 1, 1],
    ]);
  }, 120000);
});
