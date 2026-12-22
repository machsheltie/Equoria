/**
 * A Parade entry against its groom leaving at the same moment (Equoria-6y89o).
 *
 * Owner ruling Q-DESK-549: a Parade entry needs an assigned groom who can work.
 * The entry used to read the groom without holding it, so a groom let go between
 * that read and the entry's commit left a paid entry with no groom.
 *
 * Every door a player's groom can leave a horse by is raced both ways: the groom
 * released, retired by the game, taken off the horse, and replaced by another
 * groom. Each overlap is forced, not timed. A second client holds a row that the
 * first side needs near its end, so the first side is held with its own locks in
 * hand; the other side is then started and must be seen queued behind it
 * (pg_blocking_pids, this file's own sessions only) before the row is let go.
 *
 * Real app, real JWT, real CSRF, real routes, real DB.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { randomBytes } from 'node:crypto';

import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../tests/helpers/csrfHelper.mjs';
import { createTestHorse } from '../helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { competitionDateOfBirth, giveEligibleGroom, giveEligibleRider } from '../helpers/eligibleCompetitor.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  holdLock,
  waitForBlockedSessions,
} from '../helpers/rowLockBarrier.mjs';
import { processRetirement } from '../../modules/grooms/services/groomRetirementService.mjs';

const ORIGIN = 'http://localhost:3000';
const entryFee = 120;
const startingMoney = 1000;
const groomMessage = 'A Parade horse needs a groom. Assign a groom to this horse before entering.';
const uid = () => randomBytes(5).toString('hex');

const cleanup = createCleanupTracker();
const userIds = [];
const showIds = [];
const horseIds = [];
const riderIds = [];
const groomIds = [];
let barrierClient;
let csrf;

beforeAll(async () => {
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }), 'groomAssignments');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  barrierClient = createBarrierClient();
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  csrf = await fetchCsrf(app);
}, 60000);

afterAll(() => cleanup.run(), 60000);

/** A player with a ridden, groomed horse and an open Parade to enter it in. */
async function makeCase() {
  const player = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `6y89o-${uid()}@test.local`,
      username: `6y89o${uid()}`,
      password: 'irrelevant-hash',
      firstName: 'Parade',
      lastName: 'Entrant',
      money: startingMoney,
    },
  });
  userIds.push(player.id);
  const horse = await createTestHorse(
    prisma,
    {
      name: `TestFixture-6y89o-${uid()}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(7),
      age: 7,
      userId: player.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
    },
    horseIds,
  );
  await giveEligibleRider(prisma, { horseId: horse.id, userId: player.id }, riderIds);
  const { groom, assignment } = await giveEligibleGroom(prisma, { horseId: horse.id, userId: player.id }, groomIds);
  const closeDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-6y89o-${uid()}`,
      discipline: 'Dressage',
      showType: 'parade',
      entryFee,
      prize: 0,
      levelMin: 0,
      levelMax: 999,
      openDate: new Date(Date.now() - 60 * 1000),
      closeDate,
      runDate: closeDate,
      status: 'open',
    },
  });
  showIds.push(show.id);
  const token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
  return { player, token, horse, groom, assignment, show };
}

/** Send a real request as the player; a promise, so the request starts now. */
function send(token, method, path, body = {}) {
  const http = request(app);
  return Promise.resolve(
    http[method](path)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send(body),
  );
}

const enter = ({ token, horse, show }) =>
  send(token, 'post', '/api/v1/competition/enter', { horseId: horse.id, showId: show.id });

/** A groom of the player's who is waiting on this week's fee, so may not work. */
async function hireUnpaidGroom(player) {
  const groom = await prisma.groom.create({
    data: {
      name: `TestFixture Groom-6y89o-${uid()}`,
      personality: 'gentle',
      starLevel: 'rookie',
      userId: player.id,
      feeUnpaidSince: new Date(),
    },
  });
  groomIds.push(groom.id);
  return groom;
}

/** The doors a groom leaves a horse by: `leave` starts it, resolving to true once it is done. */
const doors = [
  {
    door: 'released',
    leave: ({ token, groom }) => send(token, 'post', `/api/v1/grooms/${groom.id}/release`).then(r => r.status === 200),
  },
  {
    door: 'retired',
    leave: ({ groom }) => processRetirement(groom.id, 'age', true).then(() => true),
  },
  {
    door: 'taken off the horse',
    leave: ({ token, assignment }) =>
      send(token, 'delete', `/api/v1/groom-assignments/${assignment.id}`).then(r => r.status === 200),
  },
  {
    door: 'replaced by a groom who cannot work',
    leave: ({ token, horse, replacement }) =>
      send(token, 'post', '/api/v1/groom-assignments', {
        groomId: replacement.id,
        horseId: horse.id,
        replacePrimary: true,
      }).then(r => r.status === 201),
  },
];

/** Hold the horse's assignment row: a groom leaving ends it after taking its own first locks. */
const assignmentRow = id => tx => tx.$queryRaw`SELECT "id" FROM "groom_assignments" WHERE "id" = ${id} FOR UPDATE`;
/** Hold the escrow account: a paid entry credits it after its rules have passed. */
const escrowRow = tx => tx.$queryRaw`SELECT "name" FROM "system_accounts" WHERE "name" = 'showEscrow' FOR UPDATE`;

/**
 * Start `first`, wait until it is queued on `lock`, start `second`, and wait until
 * it has finished or is queued too. Then let go and settle both.
 * @returns {Promise<{ first: any, second: any, secondWhileHeld: 'queued'|'finished' }>}
 */
async function overlap(lock, first, second) {
  const ownPids = await appPoolSessionPids(prisma);
  const queued = (barrier, count, timeoutMs) =>
    waitForBlockedSessions(barrierClient, barrier.pid, count, timeoutMs, { among: ownPids });
  const barrier = await holdLock(barrierClient, lock);
  let firstRun;
  let secondRun;
  let secondWhileHeld = null;
  try {
    firstRun = first();
    await queued(barrier, 1, 15000);
    secondRun = second();
    let finished = false;
    const markFinished = () => {
      finished = true;
    };
    secondRun.then(markFinished, markFinished);
    const deadline = Date.now() + 15000;
    while (secondWhileHeld === null) {
      if (finished) {
        secondWhileHeld = 'finished';
      } else if (
        await queued(barrier, 2, 0).then(
          () => true,
          () => false,
        )
      ) {
        secondWhileHeld = 'queued';
      } else if (Date.now() > deadline) {
        throw new Error('The second transaction neither finished nor queued behind the first');
      }
    }
  } finally {
    await barrier.release();
  }
  const [firstResult, secondResult] = await Promise.all([firstRun, secondRun]);
  return { first: firstResult, second: secondResult, secondWhileHeld };
}

/** Everything an entry moves, read back. */
async function entryState({ player, horse, show }) {
  const [user, liveShow, entries, ledgerRows] = await Promise.all([
    prisma.user.findUnique({ where: { id: player.id }, select: { money: true } }),
    prisma.show.findUnique({ where: { id: show.id }, select: { feeEscrow: true } }),
    prisma.showEntry.count({ where: { showId: show.id, horseId: horse.id } }),
    prisma.userTransaction.count({ where: { userId: player.id } }),
  ]);
  return { money: Number(user.money), feeEscrow: liveShow.feeEscrow, entries, paid: ledgerRows > 0 };
}

const untouched = { money: startingMoney, feeEscrow: 0, entries: 0, paid: false };
const entered = { money: startingMoney - entryFee, feeEscrow: entryFee, entries: 1, paid: true };

describe('a Parade entry while its groom is leaving (Q-DESK-549, Equoria-6y89o)', () => {
  it.each(doors)(
    'groom $door first: the entry waits, then is refused and nothing is taken',
    async ({ leave }) => {
      const c = await makeCase();
      c.replacement = await hireUnpaidGroom(c.player);
      const race = await overlap(
        assignmentRow(c.assignment.id),
        () => leave(c),
        () => enter(c),
      );

      expect(race.first).toBe(true);
      expect({ status: race.second.status, body: race.second.body }).toEqual({
        status: 400,
        body: { success: false, code: 'groomRequired', message: groomMessage },
      });
      expect(race.secondWhileHeld).toBe('queued');
      expect(await entryState(c)).toEqual(untouched);
    },
    60000,
  );

  it.each(doors)(
    'entry first, groom $door: the groom leaves after the entry, which stands',
    async ({ leave }) => {
      const c = await makeCase();
      c.replacement = await hireUnpaidGroom(c.player);
      const race = await overlap(
        escrowRow,
        () => enter(c),
        () => leave(c),
      );

      expect(race.secondWhileHeld).toBe('queued');
      expect(race.first.status).toBe(201);
      expect(race.second).toBe(true);
      expect(await entryState(c)).toEqual(entered);
      const assignment = await prisma.groomAssignment.findUnique({ where: { id: c.assignment.id } });
      expect(assignment.isActive).toBe(false);
    },
    60000,
  );

  it('one of two grooms released first: the entry waits, then stands on the other groom', async () => {
    const c = await makeCase();
    const second = await giveEligibleGroom(prisma, { horseId: c.horse.id, userId: c.player.id }, groomIds);
    const race = await overlap(
      assignmentRow(c.assignment.id),
      () => doors[0].leave(c),
      () => enter(c),
    );

    expect(race.secondWhileHeld).toBe('queued');
    expect(race.first).toBe(true);
    expect(race.second.status).toBe(201);
    expect(await entryState(c)).toEqual(entered);
    const kept = await prisma.groomAssignment.findUnique({ where: { id: second.assignment.id } });
    expect(kept.isActive).toBe(true);
  }, 60000);
});
