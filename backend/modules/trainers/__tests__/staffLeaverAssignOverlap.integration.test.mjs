/**
 * A rider or trainer who leaves while being assigned ends up on no horse
 * (Equoria-jj38m, Equoria-n7mxo).
 *
 * Leaving is either the player letting them go or the weekly retirement pass.
 * Each kind of leaving is overlapped with a real assign request in both orders:
 *   - leaver first: the assign has read the staff member and waits for the horse
 *     row the test holds; the staff member leaves; the assign goes on.
 *   - assign first: the assign waits for the staff row the test holds, with the
 *     leaving queued behind it; both go on in that order.
 * Waiting is observed in the database (pg_blocking_pids), never timed.
 *
 * Real DB, real HTTP, real CSRF, real retirement passes. No mocks.
 *
 * The retirement passes act on every player's staff, so the file takes the
 * game-wide suite lock.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { cleanupTestHorses, createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  horseRowLock,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { processRiderRetirement } from '../../riders/index.mjs';
import {
  autoRetireOverdueTrainers,
  trainerMandatoryRetirementWeeks,
} from '../services/riderTrainerRetirementService.mjs';
import { sameGameClockDaysLater } from '../../../utils/gameTime.mjs';

const prefix = 'TestFixture-staffLeaver';
const tag = () => randomBytes(4).toString('hex');
const barrierClient = createBarrierClient();
const horses = [];
const userIds = [];

const cleanup = createCleanupTracker();
cleanup.add(
  () => prisma.trainerAssignment.deleteMany({ where: { trainer: { firstName: prefix } } }),
  'trainer assignments',
);
cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { rider: { firstName: prefix } } }), 'rider assignments');
cleanup.add(() => prisma.trainer.deleteMany({ where: { firstName: prefix } }), 'trainers');
cleanup.add(() => cleanupTestHorses(prisma, horses), 'horses');
// A rider let go has no player, so staff are matched by name.
cleanup.add(() => prisma.rider.deleteMany({ where: { firstName: prefix } }), 'riders');
cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'players');
cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
afterAll(() => cleanup.run(), 30000);

async function makePlayer() {
  const name = `${prefix}-${tag()}`;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: name,
      email: `${name}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Staff',
      lastName: 'Leaver',
    },
  });
  userIds.push(user.id);
  return {
    id: user.id,
    token: generateTestToken({ id: user.id, email: user.email, role: 'user' }),
  };
}

async function send(method, path, { token }, body) {
  const csrf = await fetchCsrf(app);
  const call = request(app)[method](path);
  return call
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const staffKinds = {
  trainer: {
    make: player =>
      prisma.trainer.create({
        data: {
          firstName: prefix,
          lastName: `Trainer-${tag()}`,
          personality: 'focused',
          speciality: 'Dressage',
          userId: player.id,
          careerWeeks: trainerMandatoryRetirementWeeks,
        },
      }),
    row: trainer => prisma.trainer.findUnique({ where: { id: trainer.id } }),
    lock: trainer => tx => tx.$queryRaw`SELECT "id" FROM "trainers" WHERE "id" = ${trainer.id} FOR UPDATE`,
    assign: (player, trainer, horse) =>
      send('post', '/api/v1/trainers/assignments', player, {
        trainerId: trainer.id,
        horseId: horse.id,
      }),
    letGo: (player, trainer) => send('delete', `/api/v1/trainers/${trainer.id}/dismiss`, player),
    retire: () => autoRetireOverdueTrainers(),
    active: trainer => prisma.trainerAssignment.count({ where: { trainerId: trainer.id, isActive: true } }),
  },
  rider: {
    // At the retirement age, with the notice sent a week ago.
    make: player =>
      prisma.rider.create({
        data: {
          firstName: prefix,
          lastName: `Rider-${tag()}`,
          personality: 'calm',
          userId: player.id,
          startAge: 20,
          careerWeeks: 30,
          riderRetirementSchedule: {
            create: {
              retirementAge: 50,
              noticeSentAt: sameGameClockDaysLater(new Date(), -7),
            },
          },
        },
      }),
    lock: rider => tx => tx.$queryRaw`SELECT "id" FROM "riders" WHERE "id" = ${rider.id} FOR UPDATE`,
    assign: (player, rider, horse) =>
      send('post', '/api/v1/riders/assignments', player, {
        riderId: rider.id,
        horseId: horse.id,
      }),
    letGo: (player, rider) => send('delete', `/api/v1/riders/${rider.id}/dismiss`, player),
    retire: () => processRiderRetirement(),
    active: rider => prisma.riderAssignment.count({ where: { riderId: rider.id, isActive: true } }),
  },
};

/** A player with one staff member of `kind` and one horse, not yet together. */
async function stable(kind) {
  const player = await makePlayer();
  const member = await kind.make(player);
  const horse = await createTestHorse(
    prisma,
    {
      name: `${prefix}-horse-${tag()}`,
      sex: 'Mare',
      dateOfBirth: birthDateForAge(6),
      age: 6,
      userId: player.id,
    },
    horses,
  );
  return { player, member, horse };
}

/** Starts the assign, sees it queued behind `lock`, runs `meanwhile`, lets go of the lock. */
async function assignBehind(lock, startAssign, meanwhile) {
  const among = await appPoolSessionPids(prisma);
  const barrier = await openRowLockBarrier(barrierClient, lock);
  const queued = count => waitForBlockedSessions(barrierClient, barrier.pid, count, 15000, { among });
  let assigning;
  let left;
  try {
    assigning = startAssign();
    await queued(1);
    left = await meanwhile(queued);
  } finally {
    await barrier.release();
  }
  return { assigned: await assigning, left: await left.outcome };
}

const leavings = {
  'let go': {
    leave: (kind, { player, member }) => kind.letGo(player, member),
    expectLeft: (_member, res) => expect(res.status).toBe(200),
  },
  retired: {
    leave: kind => kind.retire(),
    expectLeft: (member, result) => expect(result.retiredIds).toContain(member.id),
  },
};

const cases = [
  ['trainer', 'let go', 400, 'Cannot assign a retired trainer'],
  ['trainer', 'retired', 400, 'Cannot assign a retired trainer'],
  ['rider', 'let go', 404, 'Rider not found'],
  ['rider', 'retired', 400, 'Cannot assign a retired rider'],
];

describe.each(cases)('a %s %s while being assigned', (kindName, leavingName, status, message) => {
  const kind = staffKinds[kindName];
  const { leave, expectLeft } = leavings[leavingName];

  it('leaver first: the assign is refused and no horse has them', async () => {
    const s = await stable(kind);

    const { assigned, left } = await assignBehind(
      horseRowLock(s.horse.id),
      () => kind.assign(s.player, s.member, s.horse),
      async () => ({ outcome: await leave(kind, s) }),
    );

    expectLeft(s.member, left);
    expect(await kind.active(s.member)).toBe(0);
    expect([assigned.status, assigned.body.message]).toEqual([status, message]);
  }, 60000);

  it('assign first: the assign succeeds and leaving ends it', async () => {
    const s = await stable(kind);

    const { assigned, left } = await assignBehind(
      kind.lock(s.member),
      () => kind.assign(s.player, s.member, s.horse),
      async queued => {
        const outcome = leave(kind, s);
        await queued(2);
        return { outcome };
      },
    );

    expect(assigned.status).toBe(201);
    expectLeft(s.member, left);
    expect(await kind.active(s.member)).toBe(0);
  }, 60000);
});

describe('letting a trainer go', () => {
  it('ends the assignment, and letting go again still answers 200', async () => {
    const kind = staffKinds.trainer;
    const { player, member, horse } = await stable(kind);
    expect((await kind.assign(player, member, horse)).status).toBe(201);

    expect((await kind.letGo(player, member)).status).toBe(200);
    expect(await kind.active(member)).toBe(0);
    expect((await kind.row(member)).retired).toBe(true);
    expect((await kind.letGo(player, member)).status).toBe(200);
  }, 60000);

  it("another player's trainer is not found and stays on the horse", async () => {
    const kind = staffKinds.trainer;
    const { player, member, horse } = await stable(kind);
    const stranger = await makePlayer();
    expect((await kind.assign(player, member, horse)).status).toBe(201);

    expect((await kind.letGo(stranger, member)).status).toBe(404);
    expect(await kind.active(member)).toBe(1);
    expect((await kind.row(member)).retired).toBe(false);
  }, 60000);
});
