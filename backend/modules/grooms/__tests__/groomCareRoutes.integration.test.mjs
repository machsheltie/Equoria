/**
 * Daily care: "groom horse", the care status and the not-yet-groomed list
 * (Equoria-l7xag, Equoria-35qwc, Equoria-08luj, Equoria-j765w.2, Equoria-gveno).
 *
 * Owner rulings under test:
 *  - grooming happens only when the player presses "groom horse", once per
 *    horse per Eastern game day, and needs a groom who can work (2026-10-20);
 *  - bond starts at 0 and each groom adds +5, capped at 100 (q87, 2026-10-26);
 *  - a foal (days 1..21 of life) follows one band schedule and the player picks
 *    one of the band's activities (q67, q70, 2026-10-26);
 *  - GroomInteraction and FoalActivity rows are the record of care (BF-07-FINAL, 2026-12-04,
 *    Equoria-6iqw). Old contract here: a press also added one to the count in Horse.taskLog.
 *    New: a press adds one FoalActivity row of that type, and the map is gone.
 *
 * Real DB, real HTTP, real auth, real CSRF, no mocks. Scoped fail-loud fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  createBarrierClient,
  holdLock,
  horseRowLock,
  raceBehindLock,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameCalendarDate, gameDayBounds, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { giveStaffGrowthProfile } from '../../../__tests__/helpers/staffGrowthFixture.mjs';

const ORIGIN = 'http://localhost:3000';
const runTag = `care-${randomBytes(4).toString('hex')}`;
const barrierClient = createBarrierClient();
const cleanup = createCleanupTracker();

const userIds = [];
const horseIds = [];
const groomIds = [];

async function makeUser(label) {
  const name = `${runTag}-${label}`;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${name}@test.com`,
      username: name,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Care',
      lastName: 'Test',
      money: 1000,
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  return { user, token, csrf };
}

/** A horse born `ageDays` Eastern days ago (0 = born today, day 1 of life). */
async function makeHorse(owner, label, { ageDays = 2100, bondScore = 0 } = {}) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${runTag}-${label}`,
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(new Date(), -ageDays),
      age: Math.floor(ageDays / 7),
      bondScore,
      temperament: 'Calm',
      userId: owner.user.id,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

async function makeGroom(owner, label, extra = {}) {
  const groom = await prisma.groom.create({
    data: {
      name: `${runTag}-${label}`,
      personality: 'patient',
      experience: 5,
      sessionRate: 20,
      userId: owner.user.id,
      isActive: true,
      ...extra,
    },
  });
  groomIds.push(groom.id);
  // No hidden growth items (q331): each grooming here is exactly +5 bond.
  await giveStaffGrowthProfile(prisma, 'groom', groom.id);
  return groom;
}

async function assign(owner, horse, groom) {
  return prisma.groomAssignment.create({
    data: { foalId: horse.id, groomId: groom.id, userId: owner.user.id, isActive: true },
  });
}

const get = (owner, url) => request(app).get(url).set('Origin', ORIGIN).set('Authorization', `Bearer ${owner.token}`);

const post = (owner, url, body = {}) =>
  request(app)
    .post(url)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${owner.token}`)
    .set('X-CSRF-Token', owner.csrf.csrfToken)
    .set('Cookie', owner.csrf.cookieHeader)
    .send(body);

/** The activity type of every FoalActivity row of one horse. */
const activityTypesOf = async horse =>
  (await prisma.foalActivity.findMany({ where: { foalId: horse.id }, orderBy: { id: 'asc' } })).map(
    row => row.activityType,
  );

const groomUrl = horse => `/api/v1/grooms/care/${horse.id}/groom`;
const statusUrl = horse => `/api/v1/grooms/care/${horse.id}`;

let alice;
let bob;

beforeAll(async () => {
  cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: horseIds } } }), 'groomInteraction');
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: horseIds } } }), 'foalActivity');
  cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { horseId: { in: horseIds } } }), 'groomHorseSynergy');
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { foalId: { in: horseIds } } }), 'groomAssignment');
  cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: { in: horseIds } } }), 'horseSale');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  alice = await makeUser('alice');
  bob = await makeUser('bob');
}, 60000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await barrierClient.$disconnect();
  }
}, 60000);

describe('groom horse: a grown horse', () => {
  it('shows it can be groomed, then grooming adds +5 bond once and records one session', async () => {
    const horse = await makeHorse(alice, 'adult', { bondScore: 40 });
    const groom = await makeGroom(alice, 'adult-groom');
    const assignment = await assign(alice, horse, groom);

    const before = await get(alice, statusUrl(horse));
    expect(before.status).toBe(200);
    expect(before.body.data).toMatchObject({
      horseId: horse.id,
      bond: 40,
      lastGroomedAt: null,
      groomedToday: false,
      canGroomToday: true,
      refusal: null,
      groom: { id: groom.id, name: groom.name },
      foal: null,
    });

    const res = await post(alice, groomUrl(horse));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      bond: 45,
      groomedToday: true,
      canGroomToday: false,
      refusal: { code: 'alreadyGroomedToday' },
      foal: null,
    });
    expect(res.body.data.lastGroomedAt).not.toBeNull();
    // No receipt: the answer is the care status, nothing else.
    expect(Object.keys(res.body)).toEqual(['success', 'data']);

    const row = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(row.bondScore).toBe(45);
    expect(row.daysGroomedInARow).toBe(1);

    const interactions = await prisma.groomInteraction.findMany({ where: { foalId: horse.id } });
    expect(interactions).toHaveLength(1);
    expect(interactions[0]).toMatchObject({
      groomId: groom.id,
      assignmentId: assignment.id,
      interactionType: 'groomHorse',
      taskType: 'groomHorse',
      bondingChange: 5,
      milestoneWindowId: null,
    });
    expect(await activityTypesOf(horse)).toEqual(['groomHorse']);
    const synergy = await prisma.groomHorseSynergy.findFirst({
      where: { horseId: horse.id, groomId: groom.id },
    });
    expect(synergy.sessionsTogether).toBe(1);
  }, 60000);

  // Equoria-car5d.5: these pair-bond checks read GET /grooms/enhanced/relationship and
  // /interactions, which were unmounted with their controller (owner ruling
  // 2026-12-03 #6; no screen called them). The read-side cap and the relationship
  // labels went with them; the durable pair bond the care path writes is checked on
  // its rows, with the grooming and the reassignment done through canonical routes.
  it('keeps each groom pair bond across reassignment through the canonical routes', async () => {
    const horse = await makeHorse(alice, 'pair-read', { ageDays: 35, bondScore: 40 });
    const firstGroom = await makeGroom(alice, 'pair-read-first');
    const replacement = await makeGroom(alice, 'pair-read-second');
    await assign(alice, horse, firstGroom);
    await prisma.groomHorseSynergy.create({
      data: { horseId: horse.id, groomId: firstGroom.id, synergyScore: 95 },
    });

    const groomed = await post(alice, groomUrl(horse));
    expect(groomed.status).toBe(200);
    expect(groomed.body.data.bond).toBe(45);

    const replacePrimary = groom =>
      post(alice, '/api/v1/groom-assignments', { horseId: horse.id, groomId: groom.id, replacePrimary: true });
    const pairOf = groom =>
      prisma.groomHorseSynergy.findUnique({
        where: { groomIdHorseId: { groomId: groom.id, horseId: horse.id } },
        select: { synergyScore: true, sessionsTogether: true },
      });

    expect((await replacePrimary(replacement)).status).toBe(201);
    expect(await pairOf(replacement)).toBeNull();
    const status = await get(alice, statusUrl(horse));
    expect(status.status).toBe(200);
    expect(status.body.data.groom.id).toBe(replacement.id);
    expect(status.body.data.bond).toBe(45);

    expect((await replacePrimary(firstGroom)).status).toBe(201);
    // Equoria-40uae, owner ruling Q-DESK-445: OLD 95 + 5 x 1.1 capped at 100; NEW the
    // pair gains its day by the familiarity rules, a Calm horse suiting every groom:
    // base 2 + 1 = 95 + 3.
    expect(await pairOf(firstGroom)).toEqual({ synergyScore: 98, sessionsTogether: 1 });
    expect(await pairOf(replacement)).toBeNull();
    const interactions = await prisma.groomInteraction.findMany({
      where: { foalId: horse.id },
      select: { groomId: true, bondingChange: true },
    });
    expect(interactions).toEqual([{ groomId: firstGroom.id, bondingChange: 5 }]);
  }, 60000);

  it('refuses a second groom the same Eastern day and changes nothing', async () => {
    const horse = await makeHorse(alice, 'twice', { bondScore: 10 });
    await assign(alice, horse, await makeGroom(alice, 'twice-groom'));

    expect((await post(alice, groomUrl(horse))).status).toBe(200);
    const again = await post(alice, groomUrl(horse));
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ success: false, data: { code: 'alreadyGroomedToday' } });
    expect(again.body.message).toContain('already been groomed today');

    expect((await prisma.horse.findUnique({ where: { id: horse.id } })).bondScore).toBe(15);
    expect(await prisma.groomInteraction.count({ where: { foalId: horse.id } })).toBe(1);
  }, 60000);

  it('a groom on the previous Eastern day does not use up today', async () => {
    const horse = await makeHorse(alice, 'yesterday', { bondScore: 20 });
    const groom = await makeGroom(alice, 'yesterday-groom');
    await assign(alice, horse, groom);
    const lateYesterday = new Date(gameDayBounds().start.getTime() - 60_000);
    await prisma.groomInteraction.create({
      data: {
        foalId: horse.id,
        groomId: groom.id,
        interactionType: 'groomHorse',
        duration: 0,
        timestamp: lateYesterday,
      },
    });
    await prisma.horse.update({
      where: { id: horse.id },
      data: { lastGroomed: lateYesterday, daysGroomedInARow: 3 },
    });

    const res = await post(alice, groomUrl(horse));
    expect(res.status).toBe(200);
    expect(res.body.data.bond).toBe(25);
    const row = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(row.daysGroomedInARow).toBe(4);
    // Yesterday's interaction had no activity row, so today's press leaves exactly one.
    expect(await activityTypesOf(horse)).toEqual(['groomHorse']);
  }, 60000);

  // The care streak allows the configured grace (careStreakGraceDays, 2 game days).
  it.each([
    { daysAgo: 2, streak: 4 },
    { daysAgo: 3, streak: 1 },
  ])(
    'a horse last groomed $daysAgo Eastern days ago with a streak of 3 then has $streak',
    async ({ daysAgo, streak }) => {
      const horse = await makeHorse(alice, `gap-${daysAgo}`);
      await assign(alice, horse, await makeGroom(alice, `gap-${daysAgo}-groom`));
      const tenInTheMorning = 10 * 60 * 60 * 1000;
      const lastGroomed = new Date(startOfGameDayIndex(gameDayIndex(new Date()) - daysAgo).getTime() + tenInTheMorning);
      await prisma.horse.update({
        where: { id: horse.id },
        data: { lastGroomed, daysGroomedInARow: 3 },
      });

      expect((await post(alice, groomUrl(horse))).status).toBe(200);
      const row = await prisma.horse.findUnique({ where: { id: horse.id } });
      expect(row.daysGroomedInARow).toBe(streak);
    },
    60000,
  );

  it('bond never goes past 100', async () => {
    const nearly = await makeHorse(alice, 'cap98', { bondScore: 98 });
    const full = await makeHorse(alice, 'cap100', { bondScore: 100 });
    const groom = await makeGroom(alice, 'cap-groom');
    await assign(alice, nearly, groom);
    await assign(alice, full, groom);

    expect((await post(alice, groomUrl(nearly))).body.data.bond).toBe(100);
    expect((await post(alice, groomUrl(full))).body.data.bond).toBe(100);
    const changes = await prisma.groomInteraction.findMany({
      where: { foalId: { in: [nearly.id, full.id] } },
      orderBy: { foalId: 'asc' },
    });
    expect(changes.map(c => c.bondingChange)).toEqual([2, 0]);
  }, 60000);

  // Equoria-tvmyx: the old flag-multiplier path turned a base gain of 5 into 6.5
  // (Affectionate) or 3.5 (Aloof), which an Int column rejects. Grooming now adds
  // the ruled +5 and no trait or flag changes it, so the write is always an integer.
  // (The stale Aloof flag this horse also carried went with the epigeneticFlags
  // store: owner ruling 2026-10-29, q300, Equoria-efs4j.)
  it('an Affectionate horse still gains exactly +5, a whole number', async () => {
    const horse = await makeHorse(alice, 'flags', { bondScore: 20 });
    await prisma.horse.update({
      where: { id: horse.id },
      data: {
        epigeneticModifiers: { positive: ['affectionate'], negative: [], hidden: [] },
      },
    });
    const groom = await makeGroom(alice, 'flags-groom');
    await assign(alice, horse, groom);

    const res = await post(alice, groomUrl(horse));
    expect(res.status).toBe(200);
    expect(res.body.data.bond).toBe(25);

    const row = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(row.bondScore).toBe(25);
    const [interaction] = await prisma.groomInteraction.findMany({ where: { foalId: horse.id } });
    expect(interaction.bondingChange).toBe(5);
    expect(Number.isInteger(interaction.bondingChange)).toBe(true);
  }, 60000);

  it('refuses an activity for a grown horse', async () => {
    const horse = await makeHorse(alice, 'adult-activity');
    await assign(alice, horse, await makeGroom(alice, 'adult-activity-groom'));
    const res = await post(alice, groomUrl(horse), { activity: 'leading' });
    expect(res.status).toBe(400);
    expect(res.body.data.code).toBe('activityNotOffered');
    expect(await prisma.groomInteraction.count({ where: { foalId: horse.id } })).toBe(0);
  }, 60000);
});

describe('groom horse: refusals before any change', () => {
  it('a horse with no groom cannot be groomed', async () => {
    const horse = await makeHorse(alice, 'nogroom');
    const status = await get(alice, statusUrl(horse));
    expect(status.body.data).toMatchObject({
      canGroomToday: false,
      groom: null,
      refusal: { code: 'noGroomAssigned' },
    });
    const res = await post(alice, groomUrl(horse));
    expect(res.status).toBe(409);
    expect(res.body.data.code).toBe('noGroomAssigned');
    expect(await prisma.groomInteraction.count({ where: { foalId: horse.id } })).toBe(0);
  }, 60000);

  it('a groom waiting on its fee cannot work', async () => {
    const horse = await makeHorse(alice, 'unpaid', { bondScore: 30 });
    await assign(alice, horse, await makeGroom(alice, 'unpaid-groom', { feeUnpaidSince: new Date() }));
    const res = await post(alice, groomUrl(horse));
    expect(res.status).toBe(409);
    expect(res.body.data.code).toBe('groomCannotWork');
    expect(res.body.message).toContain("this week's fee");
    expect((await prisma.horse.findUnique({ where: { id: horse.id } })).bondScore).toBe(30);
  }, 60000);

  it("another player's horse is not found, for status and for grooming", async () => {
    const horse = await makeHorse(alice, 'private');
    await assign(alice, horse, await makeGroom(alice, 'private-groom'));
    expect((await get(bob, statusUrl(horse))).status).toBe(404);
    expect((await post(bob, groomUrl(horse))).status).toBe(404);
    expect(await prisma.groomInteraction.count({ where: { foalId: horse.id } })).toBe(0);
  }, 60000);

  it('two presses in flight groom the horse exactly once', async () => {
    const horse = await makeHorse(alice, 'race', { bondScore: 0 });
    await assign(alice, horse, await makeGroom(alice, 'race-groom'));
    const responses = await raceBehindLock(barrierClient, horseRowLock(horse.id), [
      () => post(alice, groomUrl(horse)),
      () => post(alice, groomUrl(horse)),
    ]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.groomInteraction.count({ where: { foalId: horse.id } })).toBe(1);
    expect((await prisma.horse.findUnique({ where: { id: horse.id } })).bondScore).toBe(5);
  }, 120000);

  it('no interaction row is visible before the bond change commits', async () => {
    const horse = await makeHorse(alice, 'atomic', { bondScore: 10 });
    await assign(alice, horse, await makeGroom(alice, 'atomic-groom'));
    // FOR SHARE lets a child insert through (FOR KEY SHARE) but blocks the horse
    // lock the groom takes first, so a non-atomic write order would show here.
    const barrier = await holdLock(barrierClient, horseRowLock(horse.id, 'SHARE'));
    const inFlight = Promise.resolve(post(alice, groomUrl(horse)));
    let visibleWhileBlocked;
    try {
      await barrier.waitForQueued(1);
      visibleWhileBlocked = await barrierClient.groomInteraction.count({ where: { foalId: horse.id } });
    } finally {
      await barrier.release();
    }
    const res = await inFlight;
    expect(visibleWhileBlocked).toBe(0);
    expect(res.status).toBe(200);
    expect((await prisma.horse.findUnique({ where: { id: horse.id } })).bondScore).toBe(15);
    expect(await prisma.groomInteraction.count({ where: { foalId: horse.id } })).toBe(1);
  }, 120000);
});

describe('groom horse: foals follow the band schedule', () => {
  it.each([
    { age: 0, ageDays: 0, expectedDay: 1 },
    { age: 1, ageDays: 7, expectedDay: 8 },
    { age: 2, ageDays: 14, expectedDay: 15 },
    { age: 3, ageDays: 21, expectedDay: null },
  ])(
    'game age $age uses the under-3 enrichment boundary',
    async ({ age, ageDays, expectedDay }) => {
      const horse = await makeHorse(alice, `age-${age}`, { ageDays });
      await assign(alice, horse, await makeGroom(alice, `age-${age}-groom`));

      const before = await get(alice, statusUrl(horse));
      expect(before.status).toBe(200);
      expect(before.body.data.foal?.day ?? null).toBe(expectedDay);

      const activity = before.body.data.foal?.activities[0]?.id;
      const groomed = await post(alice, groomUrl(horse), activity === undefined ? {} : { activity });
      expect(groomed.status).toBe(200);

      const interaction = await prisma.groomInteraction.findFirstOrThrow({
        where: { foalId: horse.id },
        select: { interactionType: true, milestoneWindowId: true },
      });
      if (expectedDay === null) {
        expect(interaction).toEqual({ interactionType: 'groomHorse', milestoneWindowId: null });
      } else {
        expect(interaction).toEqual({
          interactionType: activity,
          milestoneWindowId: expect.any(String),
        });
      }
    },
    60000,
  );

  it('a day-4 foal offers the Socialization and Environment activities', async () => {
    const foal = await makeHorse(alice, 'day4', { ageDays: 3 });
    await assign(alice, foal, await makeGroom(alice, 'day4-groom'));
    const res = await get(alice, statusUrl(foal));
    expect(res.status).toBe(200);
    expect(res.body.data.foal).toEqual({
      day: 4,
      band: {
        id: 'socialEnvironment',
        label: 'Socialization and Environment',
        firstDay: 3,
        lastDay: 4,
      },
      activities: [
        { id: 'leading', label: 'Leading' },
        { id: 'tyingPractice', label: 'Tying' },
        { id: 'hoofHandling', label: 'Hoof Handling' },
        { id: 'desensitization', label: 'Desensitization' },
        { id: 'stableExposure', label: 'Stable Life' },
      ],
      // Equoria-iwf1a (Q-DESK-862 A): the foal block also lists its groomed days; none yet.
      groomedDays: [],
      todaysActivity: null,
    });
  }, 60000);

  it('a foal needs one of today’s activities, and the chosen one is recorded', async () => {
    const foal = await makeHorse(alice, 'pick', { ageDays: 3 });
    await assign(alice, foal, await makeGroom(alice, 'pick-groom'));

    const none = await post(alice, groomUrl(foal));
    expect(none.status).toBe(400);
    expect(none.body.data.code).toBe('activityRequired');

    const wrongBand = await post(alice, groomUrl(foal), { activity: 'gentleTouch' });
    expect(wrongBand.status).toBe(400);
    expect(wrongBand.body.data.code).toBe('activityNotOffered');
    expect(await prisma.groomInteraction.count({ where: { foalId: foal.id } })).toBe(0);

    const ok = await post(alice, groomUrl(foal), { activity: 'leading' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.bond).toBe(5);
    expect(ok.body.data.foal.todaysActivity).toEqual({ id: 'leading', label: 'Leading' });

    const row = await prisma.groomInteraction.findFirst({ where: { foalId: foal.id } });
    expect(row).toMatchObject({
      interactionType: 'leading',
      taskType: 'leading',
      milestoneWindowId: 'socialEnvironment',
      bondingChange: 5,
    });
    const activity = await prisma.foalActivity.findFirst({ where: { foalId: foal.id } });
    expect(activity).toMatchObject({ activityType: 'leading', day: 3 });
    expect(await activityTypesOf(foal)).toEqual(['leading']);
  }, 60000);

  it('development shows the committed bond, activity and badge together when grooming overlaps', async () => {
    const foal = await makeHorse(alice, 'development-race', { ageDays: 3, bondScore: 22 });
    const groom = await makeGroom(alice, 'development-race-groom');
    await assign(alice, foal, groom);
    const synergy = await prisma.groomHorseSynergy.create({
      data: { horseId: foal.id, groomId: groom.id },
    });
    const developmentUrl = `/api/v1/foals/${foal.id}/development`;

    // Grooming writes bond, the badge and activity before updating synergy.
    // Pause its final update so the GET arrives just before grooming commits.
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "groom_horse_synergies" WHERE "id" = ${synergy.id} FOR UPDATE`,
    );
    const grooming = Promise.resolve(post(alice, groomUrl(foal), { activity: 'leading' }));
    let development;
    try {
      await barrier.waitForQueued(1, 4000);
      development = Promise.resolve(get(alice, developmentUrl));
      await barrier.waitForQueued(2, 4000);
    } finally {
      await barrier.release();
      await Promise.allSettled([grooming, development]);
    }

    expect((await grooming).status).toBe(200);
    const response = await development;
    expect(response.status).toBe(200);
    // Old contract: the activity also carried bondingChange 5. Owner ruling Q-DESK-540 A
    // (2026-12-08, Equoria-tj2j9): the per-grooming bond change is no longer sent; the
    // bond number is. Other tests in this file check the stored change on the rows.
    expect(response.body.data).toMatchObject({
      bondScore: 27,
      activityHistory: [expect.objectContaining({ activityType: 'leading' })],
      completedMilestones: [{ id: 'bond-25', timestamp: expect.any(String) }],
    });
    expect(response.body.data.activityHistory[0]).not.toHaveProperty('bondingChange');
    const retry = await get(alice, developmentUrl);
    expect(retry.status).toBe(200);
    expect(retry.body.data).toEqual(response.body.data);
  }, 60000);

  it('rejects the seller’s development read queued behind a marketplace purchase', async () => {
    const foal = await makeHorse(alice, 'development-sale', { ageDays: 3, bondScore: 25 });
    const assignment = await assign(alice, foal, await makeGroom(alice, 'development-sale-groom'));
    await prisma.horse.update({
      where: { id: foal.id },
      data: { forSale: true, salePrice: 100 },
    });
    const developmentUrl = `/api/v1/foals/${foal.id}/development`;
    const nonOwner = await get(bob, developmentUrl);
    expect(nonOwner.status).toBe(404);

    // The purchase changes the owner before ending the old groom assignment.
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "groom_assignments" WHERE "id" = ${assignment.id} FOR UPDATE`,
    );
    const purchase = Promise.resolve(post(bob, `/api/v1/marketplace/buy/${foal.id}`));
    let sellerRead;
    try {
      await barrier.waitForQueued(1, 4000);
      sellerRead = Promise.resolve(get(alice, developmentUrl));
      await barrier.waitForQueued(2, 4000);
    } finally {
      await barrier.release();
      await Promise.allSettled([purchase, sellerRead]);
    }

    expect((await purchase).status).toBe(200);
    const denied = await sellerRead;
    expect(denied.status).toBe(404);
    expect(denied.body).toEqual({
      success: false,
      message: 'Foal not found',
      status: 'fail',
    });
    expect(denied.body).toEqual(nonOwner.body);
    expect(await prisma.foalDevelopment.count({ where: { foalId: foal.id } })).toBe(0);

    const allowed = await get(bob, developmentUrl);
    expect(allowed.status).toBe(200);
    expect(allowed.body.data).toMatchObject({
      foal: { id: foal.id },
      bondScore: 25,
      completedMilestones: [{ id: 'bond-25', timestamp: expect.any(String) }],
    });
  }, 60000);

  it('the birth day is day 1, day 21 is the last foal day, and day 22 is grown', async () => {
    const newborn = await makeHorse(alice, 'born-today', { ageDays: 0 });
    const lastDay = await makeHorse(alice, 'day21', { ageDays: 20 });
    const grown = await makeHorse(alice, 'day22', { ageDays: 21 });

    const a = (await get(alice, statusUrl(newborn))).body.data.foal;
    expect(a.day).toBe(1);
    expect(a.band.id).toBe('imprintingTrust');
    const b = (await get(alice, statusUrl(lastDay))).body.data.foal;
    expect(b.day).toBe(21);
    expect(b.band.id).toBe('showgroundReady');
    expect((await get(alice, statusUrl(grown))).body.data.foal).toBeNull();
  }, 60000);
});

describe('horses not yet groomed today', () => {
  it('lists only horses with a groom and no groom today, foals first', async () => {
    const owner = await makeUser('list');
    const groom = await makeGroom(owner, 'list-groom');
    const unpaid = await makeGroom(owner, 'list-unpaid', { feeUnpaidSince: new Date() });
    const adult = await makeHorse(owner, 'list-adult');
    const foal = await makeHorse(owner, 'list-foal', { ageDays: 5 });
    const done = await makeHorse(owner, 'list-done');
    const waiting = await makeHorse(owner, 'list-waiting');
    await makeHorse(owner, 'list-nogroom');
    await assign(owner, adult, groom);
    await assign(owner, foal, groom);
    await assign(owner, done, groom);
    await assign(owner, waiting, unpaid);
    expect((await post(owner, groomUrl(done))).status).toBe(200);

    const res = await get(owner, '/api/v1/grooms/care/ungroomed-today');
    expect(res.status).toBe(200);
    expect(res.body.data.horses).toEqual([
      { horseId: foal.id, horseName: foal.name, isFoal: true, canGroomToday: true },
      { horseId: adult.id, horseName: adult.name, isFoal: false, canGroomToday: true },
      { horseId: waiting.id, horseName: waiting.name, isFoal: false, canGroomToday: false },
    ]);
  }, 60000);
});

describe('home reminder: next-actions groom-foal', () => {
  it('leaves out a foal already groomed today and keeps one that is not', async () => {
    const owner = await makeUser('nextact');
    const groom = await makeGroom(owner, 'nextact-groom');
    const groomed = await makeHorse(owner, 'nextact-groomed', { ageDays: 2 });
    const waiting = await makeHorse(owner, 'nextact-waiting', { ageDays: 2 });
    cleanup.add(
      () => prisma.foalDevelopment.deleteMany({ where: { foalId: { in: [groomed.id, waiting.id] } } }),
      'foalDevelopment',
    );
    for (const foal of [groomed, waiting]) {
      await assign(owner, foal, groom);
      await prisma.foalDevelopment.create({ data: { foalId: foal.id } });
    }
    expect((await post(owner, groomUrl(groomed), { activity: 'leading' })).status).toBe(200);

    const res = await get(owner, '/api/v1/next-actions');
    expect(res.status).toBe(200);
    const foalIds = res.body.data.actions.filter(a => a.type === 'groom-foal').map(a => a.horseId);
    expect(foalIds).toEqual([waiting.id]);
  }, 60000);
});

// Equoria-car5d.5: POST /grooms/enhanced/interact answered 410 here too until owner
// ruling 2026-12-03 #6 unmounted /grooms/enhanced; it is now a 404 that grooms
// nothing (groomCanonicalRoutes.integration.test.mjs).
describe('the old grooming doors are retired', () => {
  it.each([
    ['/api/v1/grooms/interact', h => ({ foalId: h.id, groomId: 1, interactionType: 'brushing', duration: 30 })],
  ])(
    '%s answers 410 and grooms nothing',
    async (url, bodyFor) => {
      const horse = await makeHorse(alice, `retired-${url.length}`);
      await assign(alice, horse, await makeGroom(alice, `retired-groom-${url.length}`));
      const res = await post(alice, url, bodyFor(horse));
      expect(res.status).toBe(410);
      expect(res.body.data.code).toBe('useGroomHorse');
      expect(await prisma.groomInteraction.count({ where: { foalId: horse.id } })).toBe(0);
    },
    60000,
  );
});
