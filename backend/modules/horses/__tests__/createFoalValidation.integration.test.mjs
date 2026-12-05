/**
 * Integration Test: createFoal Biological Validation Guards (Equoria-mhdul)
 *
 * Validates the four guards added to createFoal per Equoria-mhdul:
 *   1. Self-cross: sireId === damId -> 400
 *   2. Sex: sire must be Stallion; dam must be Mare -> 400 if wrong
 *   3. Age: both must be >= 3 game-years (21 real days) -> 400 if underage
 *   4. Cooldown: dam.lastBredDate within 7 real days -> 400
 *
 * Each guard arm MUST fail BEFORE the fix and pass after. Real-DB, no mocks.
 */

import { describe, beforeAll, afterAll, beforeEach, expect, it } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import bcrypt from 'bcryptjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const app = (await import('../../../app.mjs')).default;
const rand = () => randomBytes(4).toString('hex');
const msPerDay = 24 * 60 * 60 * 1000;

// dateOfBirth and lastBredDate are date-only columns on the Eastern game
// calendar (owner ruling 2026-10-09): store the Eastern date `n` game days
// back, exactly as production writers do (Equoria-4urzd).
function gameDaysAgo(n) {
  return gameCalendarDate(new Date(), -n);
}

function dobForAgeYears(ageYears) {
  return gameDaysAgo(ageYears * 7);
}

describe('createFoal - biological validation guards (Equoria-mhdul)', () => {
  const cleanup = createCleanupTracker();
  // Equoria-zalyb: a horse name is capped at 40 characters, and the `name`s below
  // are PLAYER-SUPPLIED payloads on POST /horses/foals, so they are held to the
  // same rule a player's name is. The prefix is short for that reason.
  const ts = `${rand()}_${rand()}`;

  let authToken, __csrf__, testUser, testBreed;
  let adultStallion, adultMare, anotherAdultMare, youngHorse;

  beforeAll(async () => {
    const hashedPassword = await bcrypt.hash('TestPw123!', 1);
    const horseIds = () => [adultStallion?.id, adultMare?.id, anotherAdultMare?.id, youngHorse?.id].filter(Boolean);

    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds() } } }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: testUser.id } }), 'user');

    testUser = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `mhdul_user_${ts}`,
        email: `mhdul_${ts}@example.com`,
        password: hashedPassword,
        firstName: 'Mhdul',
        lastName: 'Tester',
        money: 50000,
      },
    });

    authToken = generateTestToken({ id: testUser.id, role: 'user' });
    __csrf__ = await fetchCsrf(app, { extraCookies: [`accessToken=${authToken}`] });

    testBreed = await prisma.breed.upsert({
      where: { name: 'Thoroughbred' },
      update: {},
      create: { name: 'Thoroughbred', description: 'Shared integration-test breed' },
    });

    adultStallion = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TFmhdul-Stallion_${ts}`,
        sex: 'Stallion',
        dateOfBirth: dobForAgeYears(5),
        age: 5,
        breedId: testBreed.id,
        userId: testUser.id,
        lastFedDate: new Date(),
      }),
    });

    adultMare = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TFmhdul-Mare_${ts}`,
        sex: 'Mare',
        dateOfBirth: dobForAgeYears(5),
        age: 5,
        breedId: testBreed.id,
        userId: testUser.id,
        lastFedDate: new Date(),
        lastBredDate: null,
      }),
    });

    anotherAdultMare = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TFmhdul-Mare2_${ts}`,
        sex: 'Mare',
        dateOfBirth: dobForAgeYears(5),
        age: 5,
        breedId: testBreed.id,
        userId: testUser.id,
        lastFedDate: new Date(),
        lastBredDate: null,
      }),
    });

    youngHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TFmhdul-Young_${ts}`,
        sex: 'Stallion',
        dateOfBirth: dobForAgeYears(2),
        age: 2,
        breedId: testBreed.id,
        userId: testUser.id,
        lastFedDate: new Date(),
      }),
    });
  }, 120000);

  afterAll(() => cleanup.run(), 120000);

  beforeEach(async () => {
    for (const id of [adultMare?.id, anotherAdultMare?.id].filter(Boolean)) {
      await prisma.horse.update({
        where: { id },
        data: {
          inFoalSinceDate: null,
          pregnancySireId: null,
          pregnancyFeedingsByTier: {},
          lastBredDate: null,
          pendingFoalName: null,
        },
      });
    }
  });

  function postFoals(body) {
    return request(app)
      .post('/api/v1/horses/foals')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send(body);
  }

  it('rejects self-cross (sireId === damId) with 400', async () => {
    const res = await postFoals({
      name: `TFmhdul-SelfCross_${ts}`,
      breedId: testBreed.id,
      sireId: adultMare.id,
      damId: adultMare.id,
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/same horse/i);
    const dbDam = await prisma.horse.findUnique({ where: { id: adultMare.id } });
    expect(dbDam.inFoalSinceDate).toBeNull();
  });

  it('rejects when sire is a Mare (not a Stallion) with 400', async () => {
    const res = await postFoals({
      name: `TFmhdul-MareAsSire_${ts}`,
      breedId: testBreed.id,
      sireId: anotherAdultMare.id,
      damId: adultMare.id,
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/stallion/i);
    const dbDam = await prisma.horse.findUnique({ where: { id: adultMare.id } });
    expect(dbDam.inFoalSinceDate).toBeNull();
  });

  it('rejects when dam is not a Mare (Stallion used as dam) with 400', async () => {
    const res = await postFoals({
      name: `TFmhdul-StallionAsDam_${ts}`,
      breedId: testBreed.id,
      sireId: adultStallion.id,
      damId: youngHorse.id,
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    const dbYoung = await prisma.horse.findUnique({ where: { id: youngHorse.id } });
    expect(dbYoung.inFoalSinceDate).toBeNull();
  });

  it('rejects when sire is under 3 game-years with 400', async () => {
    const res = await postFoals({
      name: `TFmhdul-YoungSire_${ts}`,
      breedId: testBreed.id,
      sireId: youngHorse.id,
      damId: adultMare.id,
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/age|year|young|breed/i);
    const dbDam = await prisma.horse.findUnique({ where: { id: adultMare.id } });
    expect(dbDam.inFoalSinceDate).toBeNull();
  });

  it('rejects when dam is under 3 game-years with 400', async () => {
    const youngMare = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TFmhdul-YoungMare_${ts}`,
        sex: 'Mare',
        dateOfBirth: dobForAgeYears(2),
        age: 2,
        breedId: testBreed.id,
        userId: testUser.id,
        lastFedDate: new Date(),
      }),
    });
    try {
      const res = await postFoals({
        name: `TFmhdul-YoungDam_${ts}`,
        breedId: testBreed.id,
        sireId: adultStallion.id,
        damId: youngMare.id,
      });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/age|year|young|breed/i);
      const dbYoungMare = await prisma.horse.findUnique({ where: { id: youngMare.id } });
      expect(dbYoungMare.inFoalSinceDate).toBeNull();
    } finally {
      await prisma.horse
        .delete({ where: { id: youngMare.id } })
        .catch(err => console.warn(`[cleanup youngMare] ${err.message}`));
    }
  });

  it('rejects dam re-breed within 7-day cooldown (bred 3 days ago) with 400', async () => {
    await prisma.horse.update({
      where: { id: adultMare.id },
      data: { lastBredDate: gameDaysAgo(3) },
    });
    const res = await postFoals({
      name: `TFmhdul-Cooldown_${ts}`,
      breedId: testBreed.id,
      sireId: adultStallion.id,
      damId: adultMare.id,
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/cooldown|game year|day/i);
    const dbDam = await prisma.horse.findUnique({ where: { id: adultMare.id } });
    expect(dbDam.inFoalSinceDate).toBeNull();
  });

  // Old contract: "exactly 7 UTC calendar days ago". Owner ruling 2026-10-09:
  // every day count is an Eastern calendar day, so the cooldown is 7 Eastern
  // game days. The value still carries 23:59:59.999 on that date to prove the
  // date-only column ignores the time of day.
  it('allows breeding when lastBredDate is exactly 7 Eastern game days ago', async () => {
    const sevenDaysAgo = new Date(gameDaysAgo(7).getTime() + msPerDay - 1);
    await prisma.horse.update({
      where: { id: adultMare.id },
      // doctrine-allow: utc-date-only-fixture — 23:59:59.999 on the Eastern date on purpose; the date-only column drops the time
      data: { lastBredDate: sevenDaysAgo },
    });
    const res = await postFoals({
      name: `TFmhdul-CdExpired_${ts}`,
      breedId: testBreed.id,
      sireId: adultStallion.id,
      damId: adultMare.id,
    });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('allows dam with null lastBredDate (never bred) to breed - null-check trap arm', async () => {
    const res = await postFoals({
      name: `TFmhdul-NullCooldown_${ts}`,
      breedId: testBreed.id,
      sireId: adultStallion.id,
      damId: adultMare.id,
    });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.pregnancyStarted).toBe(true);
  });

  it('happy path: adult stallion + adult mare + no cooldown returns 200', async () => {
    const res = await postFoals({
      name: `TFmhdul-HappyPath_${ts}`,
      breedId: testBreed.id,
      sireId: adultStallion.id,
      damId: adultMare.id,
    });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.pregnancyStarted).toBe(true);
    expect(res.body.data.damId).toBe(adultMare.id);
    expect(res.body.data.sireId).toBe(adultStallion.id);
    const dbDam = await prisma.horse.findUnique({ where: { id: adultMare.id } });
    expect(dbDam.inFoalSinceDate).toBeTruthy();
    expect(dbDam.pregnancySireId).toBe(adultStallion.id);
    // Equoria-kvire (BF-06): mare cooldown starts at foaling, not conception.
    expect(dbDam.lastBredDate).toBeNull();
  });
});
