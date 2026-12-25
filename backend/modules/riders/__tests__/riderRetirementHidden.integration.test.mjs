/**
 * Old contract: hire by private offer ID. Q-DESK-873 B: hire by shared pool rider ID.
 *
 * Rider age, hidden retirement age and the one-week notice (owner ruling
 * 2026-10-23, Equoria-or2ua).
 *
 * The ruling: new riders start at a random age of 18-25; each rider's
 * retirement age is rolled at generation from 40-65 and is NEVER shown,
 * returned by an API or derivable; riders retire when they reach it; the
 * players who use a rider are notified ONE WEEK before.
 *
 * Equoria-cs5sh.2: a rider already given that notice is not for hire, and a
 * hire racing the notice pass never leaves a player with an unannounced one.
 *
 * Real DB, real routes (supertest), scoped fail-loud fixtures. No mocks.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs
 * processRiderRetirement over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import config from '../../../config/config.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  riderStartAgeMin,
  riderStartAgeMax,
  riderRetirementAgeMin,
  riderRetirementAgeMax,
  drawRiderStartAge,
  drawRiderRetirementAge,
  riderAgeYears,
} from '../services/riderRetirementScheduleService.mjs';
import { createNewcomerTx } from '../services/riderPoolNewcomers.mjs';
import { listFreeAgentRiders } from '../services/riderFreeAgentPool.mjs';
import { processRiderRetirement, backfillRiderRetirementSchedules } from '../index.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import logger from '../../../utils/logger.mjs';
import { sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

import { hire, makeTestNewcomer, makeWaitingRider, trackNewcomerReplacements } from './helpers/riderPayFixtures.mjs';

const PREFIX = 'TestFixture-or2ua';
const tag = () => randomBytes(4).toString('hex');
const userIds = [];
const horseIds = [];
const riderIds = [];
const cleanup = createCleanupTracker();
cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { riderId: { in: riderIds } } }), 'assignments');
cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'ledger');
cleanup.add(
  () => prisma.rider.deleteMany({ where: { OR: [{ id: { in: riderIds } }, { userId: { in: userIds } }] } }),
  'riders',
);
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
afterAll(() => cleanup.run(), 30000);

async function makeUser(money = 100000) {
  const t = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${PREFIX}-${t}`,
      email: `${PREFIX}-${t}@example.com`,
      password: await bcrypt.hash('TestPassword123!', 1),
      firstName: 'Rider',
      lastName: 'Owner',
      level: 3,
      money,
    },
  });
  userIds.push(user.id);
  const token = jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: '1h' });
  return { user, token };
}

async function makeHorse(userId) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${PREFIX}-horse-${tag()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2019-06-15'),
      age: 6,
      userId,
      healthStatus: 'Excellent',
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

/** A scheduled rider: age = startAge + careerWeeks. */
async function makeRider({ userId, startAge, careerWeeks, retirementAge, noticeSentAt = null, withSchedule = true }) {
  const rider = await prisma.rider.create({
    data: {
      userId,
      firstName: PREFIX,
      lastName: `Rider-${tag()}`,
      personality: 'daring',
      careerWeeks,
      startAge,
      ...(withSchedule ? { riderRetirementSchedule: { create: { retirementAge, noticeSentAt } } } : {}),
    },
  });
  riderIds.push(rider.id);
  return rider;
}

/** The week between two passes: the notice was given seven game days ago (Equoria-kf5im, ruling q58). */
const aWeekPasses = riderId =>
  prisma.riderRetirementSchedule.update({
    where: { riderId },
    data: { noticeSentAt: sameGameClockDaysLater(new Date(), -7) },
  });

const notificationsFor = (userId, riderId) =>
  prisma.notification
    .findMany({ where: { userId, type: 'riderRetiring' } })
    .then(rows => rows.filter(n => n.payload?.riderId === riderId));

describe('the rolls (Equoria-or2ua)', () => {
  it('a start age is always 18-25 and a retirement age always 40-65, and both ends are reachable', () => {
    const starts = new Set();
    const retirements = new Set();
    for (let i = 0; i < 3000; i++) {
      starts.add(drawRiderStartAge());
      retirements.add(drawRiderRetirementAge());
    }
    expect(Math.min(...starts)).toBe(18);
    expect(Math.max(...starts)).toBe(25);
    expect(Math.min(...retirements)).toBe(40);
    expect(Math.max(...retirements)).toBe(65);
    expect([riderStartAgeMin, riderStartAgeMax]).toEqual([18, 25]);
    expect([riderRetirementAgeMin, riderRetirementAgeMax]).toEqual([40, 65]);
  });

  it('generated pool riders carry a start age of 18-25', async () => {
    // Preserve the 40 batches of six draws. Each batch is private to its transaction.
    const personalities = ['daring', 'methodical', 'intuitive', 'competitive'];
    for (let batch = 0; batch < 40; batch++) {
      await prisma.$transaction(async tx => {
        const ids = [];
        for (let sample = 0; sample < 6; sample++) {
          const personality = personalities[(batch * 6 + sample) % personalities.length];
          ids.push(await createNewcomerTx(tx, { personality }));
        }
        const where = { id: { in: ids } };
        const rows = await tx.rider.findMany({ where, select: { startAge: true } });
        expect(rows).toHaveLength(6);
        for (const { startAge } of rows) {
          expect(startAge).toBeGreaterThanOrEqual(18);
          expect(startAge).toBeLessThanOrEqual(25);
        }
        await tx.rider.deleteMany({ where });
      });
    }
  }, 15000);

  it('age follows the game calendar: startAge plus career weeks; unknown start age is null, not zero', () => {
    expect(riderAgeYears({ startAge: 20, careerWeeks: 7 })).toBe(27);
    expect(riderAgeYears({ startAge: null, careerWeeks: 7 })).toBeNull();
  });
});

describe('a generated rider keeps its ages after hire (Equoria-or2ua)', () => {
  it('stores a start age of 18-25 and a schedule of 40-65, and the response never carries the retirement age', async () => {
    const { token } = await makeUser();
    const rider = await makeTestNewcomer(cleanup, 'daring');
    const before = await prisma.rider.findUniqueOrThrow({
      where: { id: rider.id },
      include: { riderRetirementSchedule: true },
    });
    const res = await trackNewcomerReplacements(cleanup, rider.id, () => hire({ token }, rider));
    expect(res.status).toBe(201);
    expect(res.body.data.rider.id).toBe(rider.id);

    const stored = await prisma.rider.findUnique({
      where: { id: res.body.data.rider.id },
      include: { riderRetirementSchedule: true },
    });
    expect(stored.startAge).toBe(before.startAge);
    expect(stored.riderRetirementSchedule.retirementAge).toBe(before.riderRetirementSchedule.retirementAge);
    expect(stored.startAge).toBeGreaterThanOrEqual(18);
    expect(stored.startAge).toBeLessThanOrEqual(25);
    expect(stored.riderRetirementSchedule.retirementAge).toBeGreaterThanOrEqual(40);
    expect(stored.riderRetirementSchedule.retirementAge).toBeLessThanOrEqual(65);
    expect(stored.riderRetirementSchedule.noticeSentAt).toBeNull();

    const body = JSON.stringify(res.body);
    expect(body).not.toMatch(/retirementAge|riderRetirementSchedule|noticeSentAt/);
  });
});

describe('rider payloads never carry the retirement age (Equoria-or2ua)', () => {
  it('the roster, the shared pool and the assignments payloads lack it and anything derivable from it', async () => {
    const { user, token } = await makeUser();
    const horse = await makeHorse(user.id);
    const rider = await makeRider({
      userId: user.id,
      startAge: 20,
      careerWeeks: 5,
      retirementAge: 57,
      noticeSentAt: new Date(),
    });
    await prisma.riderAssignment.create({
      data: { riderId: rider.id, horseId: horse.id, userId: user.id, isActive: true },
    });
    const waitingRider = await makeWaitingRider(cleanup, { starLevel: 'expert' });
    await prisma.riderRetirementSchedule.create({
      data: { riderId: waitingRider.id, retirementAge: 57 },
    });

    const get = path =>
      request(app).get(path).set('Origin', 'http://localhost:3000').set('Authorization', `Bearer ${token}`);
    const payloads = [
      await get(`/api/v1/riders/user/${user.id}`),
      await get('/api/v1/riders/free-agents'),
      await get('/api/v1/riders/assignments'),
    ];
    expect(payloads[1].body.data?.riders).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: waitingRider.id })]),
    );
    for (const res of payloads) {
      expect(res.status).toBe(200);
      const body = JSON.stringify(res.body);
      expect(body).not.toMatch(/retirementAge|riderRetirementSchedule|noticeSentAt|retirement_age/i);
      // The age the schedule holds appears nowhere as a field a client could read.
      expect(body).not.toMatch(/"(retire|retirement)[A-Za-z]*":\s*57\b/);
    }
    const roster = payloads[0].body;
    const riderRow = JSON.stringify(roster).includes(`"id":${rider.id}`);
    expect(riderRow).toBe(true);
  });
});

describe('the weekly pass: one-week notice, then retirement (Equoria-or2ua)', () => {
  it('notices the rider who retires at the next tick, sends exactly one notice, then retires them a pass later', async () => {
    const { user } = await makeUser();
    const other = await makeUser();
    const horse = await makeHorse(other.user.id);
    // age 50 now; retires at 51 (the next tick).
    const rider = await makeRider({ userId: user.id, startAge: 20, careerWeeks: 30, retirementAge: 51 });
    const assignment = await prisma.riderAssignment.create({
      data: { riderId: rider.id, horseId: horse.id, userId: other.user.id, isActive: true },
    });

    const first = await processRiderRetirement();
    expect(first.noticedIds).toContain(rider.id);
    expect(first.retiredIds).not.toContain(rider.id);
    expect((await prisma.rider.findUnique({ where: { id: rider.id } })).retired).toBe(false);

    // Both the hirer and the owner of the horse that uses the rider are told.
    const hirerNotes = await notificationsFor(user.id, rider.id);
    const ownerNotes = await notificationsFor(other.user.id, rider.id);
    expect(hirerNotes).toHaveLength(1);
    expect(ownerNotes).toHaveLength(1);
    expect(ownerNotes[0].payload.horses).toEqual([{ id: horse.id, name: horse.name }]);
    // The notice names the rider; it carries no age and no countdown.
    expect(Object.keys(ownerNotes[0].payload).sort()).toEqual(['horses', 'riderId', 'riderName']);
    expect(JSON.stringify(ownerNotes[0].payload)).not.toMatch(/age|retire|week/i);

    // A repeat pass the same week sends no second notice and retires nobody.
    const repeat = await processRiderRetirement();
    expect(repeat.noticedIds).not.toContain(rider.id);
    expect(repeat.retiredIds).not.toContain(rider.id);
    expect(await notificationsFor(user.id, rider.id)).toHaveLength(1);

    // The Monday tick ages the rider to 51; the next pass retires them.
    await prisma.rider.update({ where: { id: rider.id }, data: { careerWeeks: { increment: 1 } } });
    await aWeekPasses(rider.id);
    const second = await processRiderRetirement();
    expect(second.retiredIds).toContain(rider.id);
    expect((await prisma.rider.findUnique({ where: { id: rider.id } })).retired).toBe(true);
    expect((await prisma.riderAssignment.findUnique({ where: { id: assignment.id } })).isActive).toBe(false);
    // Retirement itself sends nothing further: the week's warning was the notice.
    expect(await notificationsFor(other.user.id, rider.id)).toHaveLength(1);
  }, 60000);

  it('a rider already past their age when first seen is noticed first and retired a pass later', async () => {
    const { user } = await makeUser();
    const rider = await makeRider({ userId: user.id, startAge: 25, careerWeeks: 60, retirementAge: 45 });

    const first = await processRiderRetirement();
    expect(first.noticedIds).toContain(rider.id);
    expect(first.retiredIds).not.toContain(rider.id);
    expect((await prisma.rider.findUnique({ where: { id: rider.id } })).retired).toBe(false);

    await aWeekPasses(rider.id);
    const second = await processRiderRetirement();
    expect(second.retiredIds).toContain(rider.id);
  }, 60000);

  it('an unowned free-agent pool rider retiring is logged as info, never as an error (Equoria-mt4f9)', async () => {
    const errorSpy = jest.spyOn(logger, 'error');
    const infoSpy = jest.spyOn(logger, 'info');
    // No hirer and no assignment: nobody to notify. Age 50 now, retires at 51.
    const rider = await makeRider({ userId: null, startAge: 20, careerWeeks: 30, retirementAge: 51 });

    const result = await processRiderRetirement();

    expect(result.noticedIds).toContain(rider.id);
    const mentions = spy => spy.mock.calls.filter(c => new RegExp(`\\bRider ${rider.id}\\b`).test(String(c[0])));
    expect(mentions(errorSpy)).toHaveLength(0);
    // The exact new line, not the generic "Sent one-week retirement notices" summary.
    expect(mentions(infoSpy).map(c => c[0])).toEqual([
      `[riderRetirementService] Rider ${rider.id} retires next week; no player to notify.`,
    ]);
  }, 60000);

  it('leaves a younger rider, and a rider with no schedule yet, completely alone', async () => {
    const { user } = await makeUser();
    const young = await makeRider({ userId: user.id, startAge: 20, careerWeeks: 3, retirementAge: 60 });
    const unscheduled = await makeRider({
      userId: user.id,
      startAge: 20,
      careerWeeks: 500,
      retirementAge: 40,
      withSchedule: false,
    });

    const result = await processRiderRetirement();

    for (const r of [young, unscheduled]) {
      expect(result.noticedIds).not.toContain(r.id);
      expect(result.retiredIds).not.toContain(r.id);
      expect((await prisma.rider.findUnique({ where: { id: r.id } })).retired).toBe(false);
    }
    expect(await notificationsFor(user.id, young.id)).toHaveLength(0);
  }, 60000);
});

describe('the backfill for riders that predate the ruling (Equoria-or2ua)', () => {
  it('dry run writes nothing; the real run rolls once and a second run changes nothing', async () => {
    const { user } = await makeUser();
    const old = await makeRider({
      userId: user.id,
      startAge: null,
      careerWeeks: 12,
      retirementAge: 50,
      withSchedule: false,
    });
    const hasSchedule = await makeRider({ userId: user.id, startAge: 22, careerWeeks: 4, retirementAge: 61 });

    const dry = await backfillRiderRetirementSchedules({ dryRun: true });
    expect(dry.dryRun).toBe(true);
    expect(dry.ridersWithoutStartAge).toBeGreaterThanOrEqual(1);
    expect(dry.ridersWithoutSchedule).toBeGreaterThanOrEqual(1);
    expect(dry.startAgesWritten).toBe(0);
    expect(dry.schedulesWritten).toBe(0);
    const untouched = await prisma.rider.findUnique({
      where: { id: old.id },
      include: { riderRetirementSchedule: true },
    });
    expect(untouched.startAge).toBeNull();
    expect(untouched.riderRetirementSchedule).toBeNull();

    await backfillRiderRetirementSchedules({});
    const rolled = await prisma.rider.findUnique({ where: { id: old.id }, include: { riderRetirementSchedule: true } });
    expect(rolled.startAge).toBeGreaterThanOrEqual(18);
    expect(rolled.startAge).toBeLessThanOrEqual(25);
    expect(rolled.riderRetirementSchedule.retirementAge).toBeGreaterThanOrEqual(40);
    expect(rolled.riderRetirementSchedule.retirementAge).toBeLessThanOrEqual(65);

    // A rider that already had both keeps them exactly.
    const kept = await prisma.rider.findUnique({
      where: { id: hasSchedule.id },
      include: { riderRetirementSchedule: true },
    });
    expect(kept.startAge).toBe(22);
    expect(kept.riderRetirementSchedule.retirementAge).toBe(61);

    // Idempotent: a second run rolls nothing new.
    await backfillRiderRetirementSchedules({});
    const again = await prisma.rider.findUnique({ where: { id: old.id }, include: { riderRetirementSchedule: true } });
    expect(again.startAge).toBe(rolled.startAge);
    expect(again.riderRetirementSchedule.retirementAge).toBe(rolled.riderRetirementSchedule.retirementAge);
  }, 60000);
});

describe('a rider given retirement notice is not for hire (Equoria-cs5sh.2, owner q58)', () => {
  const barrierClient = createBarrierClient();
  afterAll(() => barrierClient.$disconnect(), 30000);

  const hiddenWords = /retire|notice|schedule|careerWeeks|startAge/i;
  const unknownRiderId = 2147483000;

  async function send(method, path, token, body) {
    const agent = request(app);
    const req = agent[method](path).set('Origin', 'http://localhost:3000').set('Authorization', `Bearer ${token}`);
    if (method === 'get') {
      return req;
    }
    const csrf = await fetchCsrf(app);
    return req.set('Cookie', csrf.cookieHeader).set('X-CSRF-Token', csrf.csrfToken).send(body);
  }
  const hire = (token, riderId) => send('post', '/api/v1/riders/free-agents/hire', token, { riderId });
  const moneyOf = async userId => Number((await prisma.user.findUnique({ where: { id: userId } })).money);

  /** A rider waiting in the pool; by default one tick from retiring, not yet noticed. */
  async function makePoolRider(overrides = {}) {
    const rider = await makeRider({ userId: null, startAge: 20, careerWeeks: 30, retirementAge: 51, ...overrides });
    return prisma.rider.update({
      where: { id: rider.id },
      // Hired before, so hiring it puts no new rider in the pool (Equoria-cs5sh.4).
      data: { freeAgentSince: new Date(), hiredAt: new Date('2026-03-01T12:00:00.000Z') },
    });
  }

  /** The answer for a rider that does not exist: the one body every refusal must match. */
  async function expectSameAsUnknownRider(res, token) {
    const unknown = await hire(token, unknownRiderId);
    expect(unknown.status).toBe(404);
    expect(res.status).toBe(404);
    expect(res.body).toEqual(unknown.body);
    expect(JSON.stringify(res.body)).not.toMatch(hiddenWords);
  }

  it('is absent from the list, and hiring it answers exactly as an unknown rider and charges nothing', async () => {
    const { user, token } = await makeUser();
    const noticed = await makePoolRider({ noticeSentAt: new Date() });
    const notNoticed = await makePoolRider();
    const noSchedule = await makePoolRider({ withSchedule: false });

    const list = await send('get', '/api/v1/riders/free-agents?limit=100', token);
    expect(list.status).toBe(200);
    const ids = list.body.data.riders.map(r => r.id);
    expect(ids).not.toContain(noticed.id);
    expect(ids).toContain(notNoticed.id);
    expect(ids).toContain(noSchedule.id);
    // This file's riders only: another suite's rider may have any words in its bio.
    const ownRows = list.body.data.riders.filter(r => riderIds.includes(r.id));
    expect(JSON.stringify(ownRows)).not.toMatch(hiddenWords);

    await expectSameAsUnknownRider(await hire(token, noticed.id), token);
    expect(await moneyOf(user.id)).toBe(Number(user.money));
    expect((await prisma.rider.findUnique({ where: { id: noticed.id } })).userId).toBeNull();

    // A rider with no schedule row yet has had no notice: still for hire.
    const hired = await hire(token, noSchedule.id);
    expect(hired.status).toBe(201);
    expect(JSON.stringify(hired.body)).not.toMatch(hiddenWords);
  }, 60000);

  it('leaves the total the moment the notice is given', async () => {
    const rider = await makePoolRider();
    // One snapshot, so riders other suites add meanwhile cannot move the count.
    await prisma.$transaction(
      async tx => {
        const before = await listFreeAgentRiders(tx, { limit: 100 });
        await tx.riderRetirementSchedule.update({ where: { riderId: rider.id }, data: { noticeSentAt: new Date() } });
        const after = await listFreeAgentRiders(tx, { limit: 100 });
        expect(before.riders.map(r => r.id)).toContain(rider.id);
        expect(after.riders.map(r => r.id)).not.toContain(rider.id);
        expect(after.total).toBe(before.total - 1);
      },
      { isolationLevel: 'RepeatableRead', timeout: 20000 },
    );
  }, 60000);

  it('a rider let go after its notice never reaches the pool list and cannot be hired', async () => {
    const owner = await makeUser();
    const other = await makeUser();
    const rider = await makeRider({
      userId: owner.user.id,
      startAge: 20,
      careerWeeks: 30,
      retirementAge: 51,
      noticeSentAt: new Date(),
    });
    expect((await send('delete', `/api/v1/riders/${rider.id}/dismiss`, owner.token)).status).toBe(200);
    expect((await prisma.rider.findUnique({ where: { id: rider.id } })).freeAgentSince).not.toBeNull();

    const list = await send('get', '/api/v1/riders/free-agents?limit=100', other.token);
    expect(list.body.data.riders.map(r => r.id)).not.toContain(rider.id);
    await expectSameAsUnknownRider(await hire(other.token, rider.id), other.token);
  }, 60000);

  /**
   * Hold the rider row, start `first` until it queues there, then `second` until it
   * queues behind it, and let go: Postgres serves them in that order. A starter that
   * finishes without queueing (no row lock) is accepted, so the outcome decides the test.
   */
  async function raceOnRiderRow(riderId, first, second) {
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "riders" WHERE "id" = ${riderId} FOR UPDATE`,
    );
    const started = [];
    let finished = 0;
    try {
      for (const start of [first, second]) {
        const running = Promise.resolve(start()).finally(() => {
          finished += 1;
        });
        started.push(running);
        await Promise.race([barrier.waitForQueued(started.length - finished), running]);
      }
    } finally {
      await barrier.release();
    }
    return Promise.all(started);
  }

  it('hire first, notice pass second: hired, and the new holder gets the week of warning', async () => {
    const { user, token } = await makeUser();
    const rider = await makePoolRider();

    const [hired, pass] = await raceOnRiderRow(rider.id, () => hire(token, rider.id), processRiderRetirement);

    expect(hired.status).toBe(201);
    expect(JSON.stringify(hired.body)).not.toMatch(hiddenWords);
    expect((await prisma.rider.findUnique({ where: { id: rider.id } })).userId).toBe(user.id);
    expect(pass.noticedIds).toContain(rider.id);
    expect(pass.retiredIds).not.toContain(rider.id);
    const notices = await notificationsFor(user.id, rider.id);
    expect(notices).toHaveLength(1);
    expect(notices[0].payload.riderName).toBe(`${rider.firstName} ${rider.lastName}`);
  }, 60000);

  it('notice pass first, hire second: not hired, answered as an unknown rider, nothing charged', async () => {
    const { user, token } = await makeUser();
    const rider = await makePoolRider();

    const [pass, refused] = await raceOnRiderRow(rider.id, processRiderRetirement, () => hire(token, rider.id));

    expect(pass.noticedIds).toContain(rider.id);
    await expectSameAsUnknownRider(refused, token);
    expect((await prisma.rider.findUnique({ where: { id: rider.id } })).userId).toBeNull();
    expect(await moneyOf(user.id)).toBe(Number(user.money));
    expect(await prisma.riderSalaryPayment.count({ where: { riderId: rider.id } })).toBe(0);
  }, 60000);

  it('two players hiring the same rider at once: one gets it, the other is told someone else did', async () => {
    const a = await makeUser();
    const b = await makeUser();
    const rider = await makePoolRider({ careerWeeks: 1 });

    const [won, lost] = await raceOnRiderRow(
      rider.id,
      () => hire(a.token, rider.id),
      () => hire(b.token, rider.id),
    );

    expect(won.status).toBe(201);
    expect(lost.status).toBe(409);
    expect(lost.body.message).toBe('That rider was hired by someone else a moment ago.');
    expect((await prisma.rider.findUnique({ where: { id: rider.id } })).userId).toBe(a.user.id);
    expect(await moneyOf(b.user.id)).toBe(Number(b.user.money));
  }, 60000);
});
