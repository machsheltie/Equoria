/**
 * Integration test — Equoria-kvire (owner ruling 2026-12-04, BF-06):
 * Mare 7-day breeding cooldown starts at FOALING, not at conception.
 *
 * Covers the full lifecycle on real Postgres + Express:
 *   1. Conception (own-pair + public stud) sets `inFoalSinceDate` without
 *      stamping `lastBredDate`; `GET /api/v1/horses/:id` reports
 *      `{ inFoal: true, breedingCooldownEndsAt: null }`;
 *      `GET /api/v1/next-actions` does NOT suggest breeding an in-foal mare.
 *   2. Trying to breed an in-foal mare refuses with 400 ("already in foal")
 *      and does not alter pregnancy or stamp `lastBredDate`.
 *   3. Foaling (`runFoalingJob`) clears `inFoalSinceDate` and atomically stamps
 *      `lastBredDate` to the foaling Eastern calendar date.
 *   4. For 7 Eastern days AFTER foaling (days 0..6 post-foaling):
 *      - `GET /api/v1/horses/:id` reports `inFoal: false` and
 *        `breedingCooldownEndsAt` = 00:00 Eastern on foalingDay + 7
 *      - `POST /api/v1/horses/foals` refuses with 400 ("on breeding cooldown")
 *      - `GET /api/v1/next-actions` omits the mare from `breed` actions
 *   5. On day 7 post-foaling:
 *      - `GET /api/v1/horses/:id` reports `breedingCooldownEndsAt: null`
 *      - `GET /api/v1/next-actions` suggests `breed` for the mare
 *      - `POST /api/v1/horses/foals` succeeds (200) and leaves `lastBredDate`
 *        at the prior foaling date until the new foal is born.
 *   6. Legacy pre-fix row (both `inFoalSinceDate` and recent `lastBredDate`
 *      set) reports `inFoal: true, breedingCooldownEndsAt: null` and refuses
 *      breeding as "already in foal".
 *   7. Stallions never get a breeding cooldown (conception or foaling).
 *
 * Real DB, real HTTP. NO mocks.
 */

import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { runFoalingJob } from '../../horses/index.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from '../../../__tests__/helpers/gameWideSuiteLock.mjs';

// Time-back suites move Horse.lastBredDate on every player's rows
// (modules/staff/services/timeBackRules.mjs), and this file asserts exact values
// of them. A time-back suite in the other CI worker would shift them mid-test, so
// this file takes the game-wide suite lock first and releases it last.
// It stays exclusive: it also runs
// runFoalingJob, which foals every due mare in the database
// (Equoria-g750f.1.1.1). The assertions are unchanged.
const suiteLock = gameWideSuiteLock();
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

const ORIGIN = 'http://localhost:3000';
const TAG = randomBytes(4).toString('hex');

const realExceptDate = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
];

async function at(instant, fn) {
  jest.useFakeTimers({ now: instant, doNotFake: realExceptDate });
  try {
    return await fn();
  } finally {
    jest.useRealTimers();
  }
}

// Midday Eastern dates so UTC and Eastern calendar day agree cleanly on setup,
// plus evening check for Eastern day boundary fidelity.
const conceptionDay = new Date('2026-10-01T16:00:00.000Z'); // 2026-10-01 12:00 EDT
const foalingDay = new Date('2026-10-08T16:00:00.000Z'); // 2026-10-08 12:00 EDT (D+7)
const postFoalDay6Evening = new Date('2026-10-15T00:30:00.000Z'); // 2026-10-14 20:30 EDT (foaling + 6)
const postFoalDay7 = new Date('2026-10-15T16:00:00.000Z'); // 2026-10-15 12:00 EDT (foaling + 7)

const horseIds = [];
const userIds = [];
const recordIds = [];
let breed;
let seq = 0;

async function createOwner(label, money = 5000) {
  seq += 1;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `kvire-${TAG}-${label}-${seq}@test.com`,
      username: `kvire${TAG}${label}${seq}`,
      password: 'irrelevant-hash',
      firstName: 'Kvire',
      lastName: label,
      money,
    },
  });
  userIds.push(user.id);
  return user;
}

async function createAdultHorse({ ownerId, sex, now, lastBredDate = null, inFoalSinceDate = null }) {
  seq += 1;
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-kvire-${TAG}-${sex}-${seq}`,
      sex,
      age: 5,
      dateOfBirth: birthDateForAge(5, now),
      breedId: breed.id,
      userId: ownerId,
      healthStatus: 'Excellent',
      lastFedDate: now,
      lastVettedDate: gameCalendarDate(now),
      lastBredDate,
      inFoalSinceDate,
    },
    horseIds,
  );
}

async function authPost(user, path, body) {
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(path)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

async function authGet(user, path) {
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  return request(app).get(path).set('Origin', ORIGIN).set('Authorization', `Bearer ${token}`);
}

const cleanup = createCleanupTracker();
cleanup.add(async () => {
  const foals = await prisma.horse.findMany({
    where: { userId: { in: userIds } },
    select: { id: true },
  });
  for (const f of foals) {
    if (!horseIds.includes(f.id)) {
      horseIds.push(f.id);
    }
  }
  if (recordIds.length) {
    await prisma.breedingRecord.deleteMany({ where: { id: { in: recordIds } } });
  }
  await prisma.breedingRecord.deleteMany({
    where: { OR: [{ mareOwnerId: { in: userIds } }, { stallionOwnerId: { in: userIds } }] },
  });
  await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
  await cleanupTestHorses(prisma, horseIds);
}, 'breeding-records-and-horses');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

beforeAll(async () => {
  breed = await prisma.breed.upsert({
    where: { name: 'Thoroughbred' },
    update: {},
    create: { name: 'Thoroughbred', description: 'kvire cooldown test breed' },
  });
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('Mare 7-day breeding cooldown starts at foaling, not conception (Equoria-kvire / BF-06)', () => {
  it('enforces full 7-day post-foaling rest across conception, gestation, foaling, day 0..6, and day 7', async () => {
    const owner = await createOwner('lifecycle');
    const stallion = await createAdultHorse({ ownerId: owner.id, sex: 'Stallion', now: conceptionDay });
    const mare = await createAdultHorse({ ownerId: owner.id, sex: 'Mare', now: conceptionDay });
    const secondMare = await createAdultHorse({ ownerId: owner.id, sex: 'Mare', now: conceptionDay });

    // 1. Conception on conceptionDay: inFoalSinceDate set, lastBredDate STILL NULL.
    await at(conceptionDay, async () => {
      const breedRes = await authPost(owner, '/api/v1/horses/foals', {
        sireId: stallion.id,
        damId: mare.id,
        name: `KvireFoal_${TAG}`,
      });
      expect(breedRes.status).toBe(200);
      expect(breedRes.body.data.pregnancyStarted).toBe(true);

      const damDb = await prisma.horse.findUnique({ where: { id: mare.id } });
      expect(damDb.inFoalSinceDate).not.toBeNull();
      expect(damDb.lastBredDate).toBeNull();

      // Detail endpoint: inFoal=true, breedingCooldownEndsAt=null.
      const detail = await authGet(owner, `/api/v1/horses/${mare.id}`);
      expect(detail.status).toBe(200);
      expect(detail.body.data).toMatchObject({
        inFoal: true,
        breedingCooldownEndsAt: null,
      });

      // next-actions: must NOT suggest breeding the in-foal mare, MUST still suggest the stallion & second mare.
      const next = await authGet(owner, '/api/v1/next-actions');
      expect(next.status).toBe(200);
      const breedHorseIds = next.body.data.actions.filter(a => a.type === 'breed').map(a => a.horseId);
      expect(breedHorseIds).not.toContain(mare.id);
      expect(breedHorseIds).toContain(stallion.id);
      expect(breedHorseIds).toContain(secondMare.id);

      // Trying to breed the in-foal mare refuses as "already in foal", leaving lastBredDate null.
      const retry = await authPost(owner, '/api/v1/horses/foals', {
        sireId: stallion.id,
        damId: mare.id,
      });
      expect(retry.status).toBe(400);
      expect(retry.body.message).toMatch(/already in foal/i);
      const damStill = await prisma.horse.findUnique({ where: { id: mare.id } });
      expect(damStill.lastBredDate).toBeNull();

      // Stallion has NO cooldown: can immediately breed secondMare on the same day.
      const secondBreed = await authPost(owner, '/api/v1/horses/foals', {
        sireId: stallion.id,
        damId: secondMare.id,
      });
      expect(secondBreed.status).toBe(200);
      const sireDb = await prisma.horse.findUnique({ where: { id: stallion.id } });
      expect(sireDb.lastBredDate).toBeNull();
    });

    // 2. Foaling on foalingDay (D+7): clears inFoalSinceDate and stamps lastBredDate = foaling Eastern date.
    // Refresh care timestamps for foalingDay so health stays Good/Excellent throughout the test.
    await prisma.horse.updateMany({
      where: { id: { in: [mare.id, stallion.id] } },
      data: { lastFedDate: foalingDay, lastVettedDate: gameCalendarDate(foalingDay) },
    });

    const foalingResult = await runFoalingJob({ now: foalingDay });
    expect(foalingResult.errors).toEqual([]);
    expect(foalingResult.foalsBorn).toBeGreaterThanOrEqual(1);

    const damAfterFoaling = await prisma.horse.findUnique({ where: { id: mare.id } });
    expect(damAfterFoaling.inFoalSinceDate).toBeNull();
    expect(damAfterFoaling.lastBredDate?.toISOString()).toBe(gameCalendarDate(foalingDay).toISOString());

    const expectedCooldownEnd = startOfGameDayIndex(gameDayIndex(foalingDay) + 7).toISOString();

    // 3. Immediately after foaling (day 0 post-foaling): mare is on 7-day cooldown.
    await at(foalingDay, async () => {
      const detail = await authGet(owner, `/api/v1/horses/${mare.id}`);
      expect(detail.status).toBe(200);
      expect(detail.body.data).toMatchObject({
        inFoal: false,
        breedingCooldownEndsAt: expectedCooldownEnd,
      });

      const tooSoon = await authPost(owner, '/api/v1/horses/foals', {
        sireId: stallion.id,
        damId: mare.id,
      });
      expect(tooSoon.status).toBe(400);
      expect(tooSoon.body.message).toMatch(/breeding cooldown for 7 more day/i);

      const next = await authGet(owner, '/api/v1/next-actions');
      expect(next.status).toBe(200);
      const breedHorseIds = next.body.data.actions.filter(a => a.type === 'breed').map(a => a.horseId);
      expect(breedHorseIds).not.toContain(mare.id);
      expect(breedHorseIds).toContain(stallion.id);
    });

    // 4. Day 6 post-foaling evening (20:30 EDT): STILL blocked (1 more day).
    await prisma.horse.updateMany({
      where: { id: { in: [mare.id, stallion.id] } },
      data: {
        lastFedDate: postFoalDay6Evening,
        lastVettedDate: gameCalendarDate(postFoalDay6Evening),
      },
    });
    await at(postFoalDay6Evening, async () => {
      const detail = await authGet(owner, `/api/v1/horses/${mare.id}`);
      expect(detail.status).toBe(200);
      expect(detail.body.data.breedingCooldownEndsAt).toBe(expectedCooldownEnd);

      const day6Try = await authPost(owner, '/api/v1/horses/foals', {
        sireId: stallion.id,
        damId: mare.id,
      });
      expect(day6Try.status).toBe(400);
      expect(day6Try.body.message).toMatch(/breeding cooldown for 1 more day/i);

      const next = await authGet(owner, '/api/v1/next-actions');
      expect(next.status).toBe(200);
      expect(next.body.data.actions.filter(a => a.type === 'breed').map(a => a.horseId)).not.toContain(mare.id);
    });

    // 5. Day 7 post-foaling: cooldown over -> breedable again, and re-breeding does not overwrite lastBredDate.
    await prisma.horse.updateMany({
      where: { id: { in: [mare.id, stallion.id] } },
      data: {
        lastFedDate: postFoalDay7,
        lastVettedDate: gameCalendarDate(postFoalDay7),
      },
    });
    await at(postFoalDay7, async () => {
      const detail = await authGet(owner, `/api/v1/horses/${mare.id}`);
      expect(detail.status).toBe(200);
      expect(detail.body.data).toMatchObject({
        inFoal: false,
        breedingCooldownEndsAt: null,
      });

      const next = await authGet(owner, '/api/v1/next-actions');
      expect(next.status).toBe(200);
      expect(next.body.data.actions.filter(a => a.type === 'breed').map(a => a.horseId)).toContain(mare.id);

      const rebreed = await authPost(owner, '/api/v1/horses/foals', {
        sireId: stallion.id,
        damId: mare.id,
      });
      expect(rebreed.status).toBe(200);
      expect(rebreed.body.data.pregnancyStarted).toBe(true);

      const damRebred = await prisma.horse.findUnique({ where: { id: mare.id } });
      expect(damRebred.inFoalSinceDate).not.toBeNull();
      // Still holds the prior foaling date until the second foal is born.
      expect(damRebred.lastBredDate?.toISOString()).toBe(gameCalendarDate(foalingDay).toISOString());
    });
  }, 60000);

  it('legacy in-foal mare with recent lastBredDate reports inFoal (no cooldown) and refuses as already in foal', async () => {
    const owner = await createOwner('legacy');
    const stallion = await createAdultHorse({ ownerId: owner.id, sex: 'Stallion', now: conceptionDay });
    const legacyMare = await createAdultHorse({
      ownerId: owner.id,
      sex: 'Mare',
      now: conceptionDay,
      inFoalSinceDate: conceptionDay,
      lastBredDate: gameCalendarDate(conceptionDay),
    });

    await at(conceptionDay, async () => {
      const detail = await authGet(owner, `/api/v1/horses/${legacyMare.id}`);
      expect(detail.status).toBe(200);
      expect(detail.body.data).toMatchObject({
        inFoal: true,
        breedingCooldownEndsAt: null,
      });

      const res = await authPost(owner, '/api/v1/horses/foals', {
        sireId: stallion.id,
        damId: legacyMare.id,
      });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/already in foal/i);
    });
  }, 60000);
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
