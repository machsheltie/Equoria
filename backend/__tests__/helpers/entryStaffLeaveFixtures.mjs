/**
 * Players, staff, shows and the forced overlap for the tests that put a paid show
 * entry beside something else happening to the same horse's rider or groom
 * (Equoria-n92w8). Real app, real JWT and CSRF, real routes, real DB.
 */

import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../tests/helpers/csrfHelper.mjs';
import { createTestHorse } from './createTestHorse.mjs';
import { createCleanupTracker } from './failLoudCleanup.mjs';
import {
  competitionDateOfBirth,
  giveEligibleGroom,
  giveEligibleRider,
} from './eligibleCompetitor.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  holdLock,
  waitForBlockedSessions,
} from './rowLockBarrier.mjs';

export const entryFee = 120;
export const startingMoney = 1000;
const dayMs = 24 * 60 * 60 * 1000;
const longAgo = new Date('2026-03-01T12:00:00.000Z');
const uid = () => randomBytes(5).toString('hex');

/** What an entry moves (entryState), before and after it. */
export const untouched = { money: startingMoney, feeEscrow: 0, entries: 0, paid: false };
export const entered = {
  money: startingMoney - entryFee,
  feeEscrow: entryFee,
  entries: 1,
  paid: true,
};

/** A paid entry credits this account after all its rules have passed. */
export const showFeeAccount = tx =>
  tx.$queryRaw`SELECT "name" FROM "system_accounts" WHERE "name" = 'showEscrow' FOR UPDATE`;
/** The account every wage and hire is paid into. */
export const wageAccount = tx =>
  tx.$queryRaw`SELECT "name" FROM "system_accounts" WHERE "name" = 'burn' FOR UPDATE`;
export const riderAssignmentRow = id => tx =>
  tx.$queryRaw`SELECT "id" FROM "rider_assignments" WHERE "id" = ${id} FOR UPDATE`;
export const groomAssignmentRow = id => tx =>
  tx.$queryRaw`SELECT "id" FROM "groom_assignments" WHERE "id" = ${id} FOR UPDATE`;
export const riderRow = id => tx =>
  tx.$queryRaw`SELECT "id" FROM "riders" WHERE "id" = ${id} FOR UPDATE`;
export const groomRow = id => tx =>
  tx.$queryRaw`SELECT "id" FROM "grooms" WHERE "id" = ${id} FOR UPDATE`;

/** Everything one test file makes, with its cleanup (`prefix` names its rows). */
export function createEntryStaffLeaveFixtures(prefix) {
  const userIds = [];
  const showIds = [];
  const horseIds = [];
  const riderIds = [];
  const groomIds = [];
  const barrierClient = createBarrierClient();
  const cleanup = createCleanupTracker();
  const players = { userId: { in: userIds } };
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.notification.deleteMany({ where: players }), 'notifications');
  cleanup.add(() => prisma.riderSalaryPayment.deleteMany({ where: players }), 'rider pay');
  cleanup.add(() => prisma.groomSalaryPayment.deleteMany({ where: players }), 'groom pay');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: players }), 'ledger');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(
    () => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }),
    'groom assignments',
  );
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');

  let csrf;

  async function makePlayer() {
    const name = `${prefix}-${uid()}`;
    const player = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `${name}@test.local`,
        username: name,
        password: 'irrelevant-hash',
        firstName: 'Show',
        lastName: 'Entrant',
        level: 3,
        money: startingMoney,
      },
    });
    userIds.push(player.id);
    return player;
  }

  async function makeShow(showType, data = {}) {
    const closeDate = new Date(Date.now() + 7 * dayMs);
    const show = await prisma.show.create({
      data: {
        name: `${prefix}-${uid()}`,
        discipline: showType === 'conformation' ? 'Conformation' : 'Dressage',
        showType,
        entryFee,
        prize: 0,
        levelMin: 0,
        levelMax: 999,
        openDate: new Date(Date.now() - 60 * 1000),
        closeDate,
        runDate: closeDate,
        status: 'open',
        ...data,
      },
    });
    showIds.push(show.id);
    return show;
  }

  /** A player whose horse has a rider and a groom, and an open show with a fee. */
  async function makeCase(showType, { rider = {} } = {}) {
    csrf ??= await fetchCsrf(app);
    const player = await makePlayer();
    const horse = await createTestHorse(
      prisma,
      {
        name: `${prefix}-${uid()}`,
        sex: 'Mare',
        dateOfBirth: competitionDateOfBirth(7),
        age: 7,
        userId: player.id,
        healthStatus: 'Excellent',
        lastFedDate: new Date(),
        lastVettedDate: new Date(),
      },
      horseIds,
    );
    const owned = { horseId: horse.id, userId: player.id };
    const ridden = await giveEligibleRider(prisma, { ...owned, rider }, riderIds);
    const groomed = await giveEligibleGroom(prisma, owned, groomIds);
    return {
      player,
      token: generateTestToken({ id: player.id, email: player.email, role: 'user' }),
      horse,
      rider: ridden.rider,
      riderAssignment: ridden.assignment,
      groom: groomed.groom,
      groomAssignment: groomed.assignment,
      show: await makeShow(showType),
    };
  }

  /** A rider on nobody's horse: on `player`'s staff, or in the pool when null. */
  async function makeSpareRider(player, data = {}) {
    const rider = await prisma.rider.create({
      data: {
        firstName: prefix,
        lastName: `Rider-${uid()}`,
        personality: 'calm',
        userId: player?.id ?? null,
        freeAgentSince: player ? null : longAgo,
        createdAt: longAgo,
        hiredAt: longAgo,
        ...data,
      },
    });
    riderIds.push(rider.id);
    return rider;
  }

  /** A groom of `player`'s on nobody's horse. */
  async function makeSpareGroom(player) {
    const groom = await prisma.groom.create({
      data: {
        name: `${prefix} Groom-${uid()}`,
        personality: 'gentle',
        starLevel: 'rookie',
        userId: player.id,
      },
    });
    groomIds.push(groom.id);
    return groom;
  }

  /** Send a real request as the player; a promise, so the request starts now. */
  function send({ token }, method, path, body = {}) {
    const call = request(app)[method](path);
    return Promise.resolve(
      call
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${token}`)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .send(body),
    );
  }

  const enter = c =>
    c.show.showType === 'conformation'
      ? send(c, 'post', '/api/v1/competition/conformation/enter', {
          horseId: c.horse.id,
          groomId: c.groom.id,
          showId: c.show.id,
        })
      : send(c, 'post', '/api/v1/competition/enter', { horseId: c.horse.id, showId: c.show.id });

  /**
   * Hold `lock`, start `first` and see it queued there with its own locks in hand,
   * start `second`, and see it either finished or queued too. Then let go and settle
   * both. Only this file's own sessions count (Equoria-9f20h).
   * @returns {Promise<{ first: any, second: any, secondWhileHeld: 'queued'|'finished' }>}
   */
  async function overlap(lock, first, second) {
    const among = await appPoolSessionPids(prisma);
    const barrier = await holdLock(barrierClient, lock);
    let firstRun;
    let secondRun;
    let secondWhileHeld;
    try {
      firstRun = first();
      await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15000, { among });
      secondRun = second();
      secondWhileHeld = await finishedOrQueued(secondRun, barrier.pid, 2, among);
    } finally {
      await barrier.release();
    }
    const [firstResult, secondResult] = await Promise.all([firstRun, secondRun]);
    return { first: firstResult, second: secondResult, secondWhileHeld };
  }

  /**
   * Run `start` while `lock` is held: whether it finished without waiting, and its
   * result. A run that waits is left waiting `forMs` more before the row is let go.
   */
  async function whileHeld(lock, start, { forMs = 0 } = {}) {
    const among = await appPoolSessionPids(prisma);
    const barrier = await holdLock(barrierClient, lock);
    let run;
    let outcome;
    try {
      run = start();
      outcome = await finishedOrQueued(run, barrier.pid, 1, among);
      if (outcome === 'queued' && forMs > 0) {
        await new Promise(resolve => setTimeout(resolve, forMs));
      }
    } finally {
      await barrier.release();
    }
    return { outcome, result: await run };
  }

  async function finishedOrQueued(run, barrierPid, count, among) {
    let finished = false;
    const markFinished = () => {
      finished = true;
    };
    run.then(markFinished, markFinished);
    const deadline = Date.now() + 15000;
    for (;;) {
      if (finished) {
        return 'finished';
      }
      const queued = await waitForBlockedSessions(barrierClient, barrierPid, count, 0, {
        among,
      }).then(
        () => true,
        () => false,
      );
      if (queued) {
        return 'queued';
      }
      if (Date.now() > deadline) {
        throw new Error('The transaction neither finished nor queued behind the held row');
      }
    }
  }

  /** Everything an entry moves, read back. */
  async function entryState({ player, horse, show }) {
    const [user, liveShow, entries, feeRows] = await Promise.all([
      prisma.user.findUnique({ where: { id: player.id }, select: { money: true } }),
      prisma.show.findUnique({ where: { id: show.id }, select: { feeEscrow: true } }),
      prisma.showEntry.count({ where: { showId: show.id, horseId: horse.id } }),
      prisma.userTransaction.count({
        where: { userId: player.id, category: 'competitionEntry' },
      }),
    ]);
    return {
      money: Number(user.money),
      feeEscrow: liveShow.feeEscrow,
      entries,
      paid: feeRows > 0,
    };
  }

  /** The riders on the horse now, by id. */
  const activeRiderIds = async ({ horse }) =>
    (
      await prisma.riderAssignment.findMany({
        where: { horseId: horse.id, isActive: true },
        orderBy: { riderId: 'asc' },
      })
    ).map(row => row.riderId);

  return {
    cleanup,
    makePlayer,
    makeShow,
    makeCase,
    makeSpareRider,
    makeSpareGroom,
    send,
    enter,
    overlap,
    whileHeld,
    entryState,
    activeRiderIds,
  };
}
