/**
 * Show settlements that are not nightly jobs, against the nightly-job barrier
 * that time-back apply, undo and hold take exclusively (Equoria-puj1e.5.3).
 *
 * The Owner's Run Show of a quarantined show while the barrier is held
 * exclusively (as apply, undo and hold hold it). It never took the barrier and
 * settled the show at once.
 *
 * Old contract: a second case drove the admin's run of every due show (POST
 * /api/v1/shows/execute) against a time-back apply. That route was retired
 * (owner ruling 2026-10-28 q158, Equoria-s6cd0): re-running shows is the Owner's
 * alone, through Run Show, and the nightly jobs are the only other executor, so
 * the case went with it. The route's 404 is pinned in
 * __tests__/integration/retiredDuplicateRoutes.integration.test.mjs.
 *
 * Each interleaving is forced, not timed: a second client holds a lock (a
 * training log the apply moves after the horses and before the shows; the
 * barrier itself) and the settlement is started and either finishes or is
 * observed queued behind the holder (pg_blocking_pids of the holder only, a
 * fresh statement each poll; equoria-lock-barrier-tests-three-traps).
 *
 * Real app: the Owner's real check-in and job hold over HTTP; the real show
 * create and entry routes, test run and Run Show; real undo (the safety net); real DB.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the time-back apply
 * route, restoreHold, the jobs hold route, undoTimeBack over every player's
 * rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import request from 'supertest';
import { randomUUID } from 'node:crypto';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock, waitForBlockedSessions } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { competitionDateOfBirth, giveEligibleRider } from '../../../__tests__/helpers/eligibleCompetitor.mjs';
import { createTestHorse as createCompetitor } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createTestUser, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { runQuarantinedShow, testRunQuarantinedShow } from '../../competition/index.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { lockJobHoldTx } from '../services/jobHoldService.mjs';
import { undoTimeBack } from '../services/timeBackService.mjs';
import {
  checkIn,
  createUserFactory,
  post,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';
import { actionCodesFor, restoreHold, snapshotHold, inGameBeforeTheOutage } from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbshow');
const ORIGIN = 'http://localhost:3000';
const day = 86_400_000;
const riddenFee = 100;
const riddenPrize = 10 * riddenFee; // the prize is always 10x the entry fee (owner ruling 2026-10-23)
const fixture = `TestFixture-tbshow-${uid()}`;
const actor = { id: randomUUID(), role: 'owner' };
const savedCommitSha = process.env.RAILWAY_GIT_COMMIT_SHA;

let holdBefore;
let owner;
let ownerDevice;
let csrf;
let barrierClient;
const made = { grooms: [], assignments: [], logs: [], horses: [], riders: [], shows: [], players: [] };

beforeAll(async () => {
  process.env.RAILWAY_GIT_COMMIT_SHA = 'feed5eed53535353535353535353535353535353';
  holdBefore = await snapshotHold();
  barrierClient = createBarrierClient();
  const scope = () => ({ in: createdUserIds });
  const showScope = () => ({ in: made.shows });
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  // Only undone time-backs: one still applied keeps its record (and fails the
  // owner's deletion loudly) so its changes can still be reversed.
  cleanup.add(async () => {
    const ids = (
      await prisma.timeBack.findMany({
        where: { appliedById: scope(), reversedAt: { not: null } },
        select: { id: true },
      })
    ).map(r => r.id);
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: { in: ids } } });
    await prisma.timeBack.deleteMany({ where: { id: { in: ids } } });
  }, 'time-backs');
  cleanup.add(
    () =>
      prisma.cronRunLog.deleteMany({
        where: { OR: made.shows.map(id => ({ summary: { path: ['showId'], equals: id } })) },
      }),
    'show failure rows',
  );
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: actor.id } }), 'Run Show log');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: made.players } } }), 'notifications');
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: showScope() } }), 'results');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: showScope() } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: showScope() } }), 'ridden shows');
  cleanup.add(() => prisma.trainingLog.deleteMany({ where: { id: { in: made.logs } } }), 'training logs');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { id: { in: made.assignments } } }), 'assignments');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: made.grooms } } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: made.riders } } }), 'riders');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: made.horses } } }), 'competitors');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: made.players } } }), 'ledger rows');
  cleanup.add(() => cleanupTestData(), 'players, horses, shows');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');

  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  csrf = await fetchCsrf(app);
  startEmailCapture();
  owner = await makeUser('owner');
  ownerDevice = await checkIn(owner);
  // The time-back routes need the nightly jobs held.
  expect((await post(`${staffApi}/jobs/hold`, owner, {}, ownerDevice)).status).toBe(200);
  stopEmailCapture();
}, 120_000);

// Safety net: never leave a time-back applied in the shared database. Newest
// first, so each undo finds the values the time-back it reverses wrote.
afterAll(async () => {
  if (savedCommitSha === undefined) {
    delete process.env.RAILWAY_GIT_COMMIT_SHA;
  } else {
    process.env.RAILWAY_GIT_COMMIT_SHA = savedCommitSha;
  }
  const open = await prisma.timeBack.findMany({
    where: { appliedById: { in: createdUserIds }, reversedAt: null },
    orderBy: { id: 'desc' },
    select: { id: true },
  });
  startEmailCapture();
  try {
    for (const { id } of open) {
      await undo(id).catch(err => console.warn(`[cleanup] undo ${id}: ${err.message}`));
    }
  } finally {
    stopEmailCapture();
  }
  await cleanup.run();
}, 120_000);

beforeEach(() => startEmailCapture());

afterEach(() => stopEmailCapture());

/** Undo a time-back through the service with the Owner's real fresh code. */
async function undo(timeBackId) {
  await requestFreshCode(owner, 'timeBackUndo');
  const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
  return undoTimeBack({ actor: owner, timeBackId, proof });
}

/** Start a promise and capture its outcome instead of throwing. */
function outcomeOf(promise) {
  return promise.then(
    result => ({ result }),
    error => ({ error }),
  );
}

/**
 * Wait until `inFlight` has finished, or until `count` sessions are queued
 * behind the holder, whichever comes first. Every poll is a fresh statement
 * outside any transaction, so pg_stat_activity is never a stale snapshot.
 * @returns {Promise<'finished'|'queued'>}
 */
async function finishedOrQueued(inFlight, barrier, count, timeoutMs = 15000) {
  let finished = false;
  inFlight.then(() => {
    finished = true;
  });
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (finished) {
      return 'finished';
    }
    const queued = await waitForBlockedSessions(barrierClient, barrier.pid, count, 0).then(
      () => true,
      () => false,
    );
    if (queued) {
      return 'queued';
    }
    if (Date.now() > deadline) {
      throw new Error(`Neither finished nor ${count} session(s) queued behind pid ${barrier.pid}`);
    }
    await new Promise(r => setTimeout(r, 20));
  }
}

/** A real POST as a player (Bearer token and CSRF). */
function playerPost(url, token, body) {
  return request(app)
    .post(url)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

/** A ridden show created and entered through the real routes, then quarantined with its placing staged. */
async function makeQuarantinedRiddenShow() {
  const player = async (label, money) => {
    const madeUser = await createTestUser({
      username: `${fixture}-${label}-${uid()}`,
      email: `${fixture}-${label}-${uid()}@example.com`,
      money,
    });
    made.players.push(madeUser.user.id);
    return madeUser;
  };
  const { user: rider, token: riderToken } = await player('rider', riddenFee);
  const { token: hostToken } = await player('ridden-host', riddenPrize);
  const horse = await createCompetitor(
    prisma,
    {
      name: `${fixture}-competitor-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId: rider.id,
      createdAt: inGameBeforeTheOutage,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      lastVettedDate: new Date(),
    },
    made.horses,
  );
  await giveEligibleRider(prisma, { horseId: horse.id, userId: rider.id }, made.riders);
  const created = await playerPost('/api/v1/shows/create', hostToken, {
    name: `${fixture}-ridden`,
    discipline: 'Dressage',
    entryFee: riddenFee,
    level: 1,
  });
  expect(created.status).toBe(201);
  const showId = created.body.data.show.id;
  made.shows.push(showId);
  // The game's show-entry door; POST /shows/:id/enter was removed (Q-DESK-511 A, Equoria-xfzxz).
  const entered = await playerPost('/api/v1/competition/enter', riderToken, { horseId: horse.id, showId });
  expect(entered.status).toBe(201);
  await prisma.show.update({
    where: { id: showId },
    data: {
      closeDate: new Date(Date.now() - day),
      status: 'quarantined',
      executionAttempts: 3,
      stagedOrdering: [
        { horseId: horse.id, userId: rider.id, horseName: horse.name, score: 77, placement: 1, riderId: null },
      ],
    },
  });
  return showId;
}

describe('Show settlements outside the nightly jobs take the nightly-job barrier (Equoria-puj1e.5.3)', () => {
  it("the Owner's Run Show waits while the barrier is held exclusively, then settles", async () => {
    const showId = await makeQuarantinedRiddenShow();
    const statGainRng = () => 0.99;
    const testRun = await testRunQuarantinedShow(showId, { actor, statGainRng });
    expect(testRun.passed).toBe(true);

    // The barrier as apply, undo and hold take it: exclusively, first.
    const barrier = await holdLock(barrierClient, tx => lockJobHoldTx(tx));
    let running;
    let whileHeld;
    let statusWhileHeld;
    try {
      running = outcomeOf(runQuarantinedShow(showId, { actor, statGainRng }));
      whileHeld = await finishedOrQueued(running, barrier, 1);
      statusWhileHeld = (await prisma.show.findUnique({ where: { id: showId }, select: { status: true } })).status;
    } finally {
      await barrier.release();
    }
    const ran = await running;

    expect(whileHeld).toBe('queued');
    expect(statusWhileHeld).toBe('quarantined');
    expect(ran.error).toBeUndefined();
    expect(ran.result).toEqual({ showId, status: 'completed', settled: 1 });
    const show = await prisma.show.findUnique({ where: { id: showId } });
    expect(show.status).toBe('completed');
    expect(show.prizeEscrow).toBe(0);
    expect(show.feeEscrow).toBe(0);
    expect(await prisma.competitionResult.count({ where: { showId } })).toBe(1);
  }, 120_000);
});
