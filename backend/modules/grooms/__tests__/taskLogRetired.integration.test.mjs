/**
 * Horse.taskLog is retired, landing 1 (Equoria-6iqw).
 *
 * Owner ruling 2026-12-04 (BF-07-FINAL): FoalActivity and GroomInteraction are the records of groom
 * care; the duplicate Horse.taskLog count map is dropped. It overrides the older "keep taskLog as a
 * count cache" decision (Equoria-2emg).
 *
 * Two landings (docs/migration-deploy-checklist.md): in this one the field leaves the Prisma model and
 * nothing reads or writes the column. The physical "horses"."taskLog" column stays until the drop
 * migration of landing 2, so the raw statements below can still set and read it.
 *
 * The shared client handle is pointed (before the app loads) at a REAL PrismaClient with query-event
 * logging, as tenStatCutoverDeploy1 does. Real database, real HTTP, real auth and CSRF. No mocks.
 */

import { describe, it, expect, afterAll, beforeAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

let observedClient = null;
const appClientHandle = new Proxy(
  {},
  {
    get(_target, prop) {
      if (!observedClient) {
        return prop === '$disconnect' ? async () => {} : undefined;
      }
      const value = Reflect.get(observedClient, prop);
      return typeof value === 'function' ? value.bind(observedClient) : value;
    },
  },
);
globalThis.__prisma = appClientHandle;

const {
  default: prisma,
  PrismaClient,
  sharedClientOmit,
} = await import('../../../../packages/database/prismaClient.mjs');
const { buildDatabaseUrl } = await import('../../../../packages/database/dbPoolConfig.mjs');

observedClient = new PrismaClient({
  datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
  log: [{ emit: 'event', level: 'query' }],
  errorFormat: 'minimal',
  omit: sharedClientOmit,
});

const { createQueryEventRecorder } = await import('../../../__tests__/helpers/queryEventRecorder.mjs');
const recorder = createQueryEventRecorder(observedClient);

const { default: request } = await import('supertest');
const { default: app } = await import('../../../app.mjs');
const { generateTestToken } = await import('../../../tests/helpers/authHelper.mjs');
const { fetchCsrf } = await import('../../../tests/helpers/csrfHelper.mjs');
const { fixtureColor } = await import('../../../tests/helpers/fixtureColor.mjs');
const { createCleanupTracker } = await import('../../../__tests__/helpers/failLoudCleanup.mjs');
const { testHorseData } = await import('../../../__tests__/helpers/createTestHorse.mjs');
const { giveStaffGrowthProfile } = await import('../../../__tests__/helpers/staffGrowthFixture.mjs');
const { gameCalendarDate, gameDayIndex, startOfGameDayIndex } = await import('../../../utils/gameTime.mjs');
const { detectAndRecordFoalMilestonesCore } = await import('../../horses/index.mjs');
const { evaluateHorseTraitReveal } = await import('../../traits/services/traitRevealEngine.mjs');
const { traitRevealSettings } = await import('../../traits/config/traitRevealSettings.mjs');
const { groomHorse } = await import('../services/groomCareService.mjs');
const { deriveTaskCountsFromActivities, groomInteractionSource } = await import('../services/foalActivityStore.mjs');

const ORIGIN = 'http://localhost:3000';
const hourMs = 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
const userIds = [];
const horseIds = [];
const groomIds = [];

const cleanup = createCleanupTracker();
cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: horseIds } } }), 'interactions');
cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: horseIds } } }), 'activities');
cleanup.add(() => prisma.groomHorseSynergy.deleteMany({ where: { horseId: { in: horseIds } } }), 'synergy');
cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { foalId: { in: horseIds } } }), 'assignments');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
cleanup.add(() => observedClient.$disconnect(), 'client');
afterAll(() => cleanup.run(), 60000);

// A column is quoted in every statement Prisma sends: qualified in a SELECT or RETURNING list,
// bare in an INSERT column list or an UPDATE SET.
const taskLogPattern = /"taskLog"/;
const naming = statements => statements.filter(sql => taskLogPattern.test(sql));

let owner;
let token;
let csrf;
let breed;

beforeAll(async () => {
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `tl-${tag}@test.com`,
      username: `tl${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Task',
      lastName: 'Log',
      money: 1000,
    },
  });
  userIds.push(owner.id);
  token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
  csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  breed = await prisma.breed.upsert({
    where: { name: 'Thoroughbred' },
    update: {},
    create: { name: 'Thoroughbred', description: 'Shared test breed' },
  });
}, 60000);

/** The data of a horse born `ageDays` Eastern days before `now` (day `ageDays + 1` of life). */
function horseData(label, { ageDays, now = new Date(), ...rest }) {
  return testHorseData(prisma, {
    ...fixtureColor(),
    name: `Tl${label}-${tag}`,
    sex: 'Mare',
    dateOfBirth: gameCalendarDate(now, -ageDays),
    age: Math.floor(ageDays / 7),
    temperament: 'Calm',
    breedId: breed.id,
    userId: owner.id,
    healthStatus: 'Good',
    ...rest,
  });
}

async function makeHorse(label, options) {
  const horse = await prisma.horse.create({ data: await horseData(label, options) });
  horseIds.push(horse.id);
  return horse;
}

async function giveGroom(horse, label) {
  const groom = await prisma.groom.create({
    data: {
      name: `Tl${label}-${tag}`,
      personality: 'patient',
      experience: 5,
      sessionRate: 20,
      userId: owner.id,
      isActive: true,
    },
  });
  groomIds.push(groom.id);
  // No hidden growth items (q331): each grooming here is exactly +5 bond.
  await giveStaffGrowthProfile(prisma, 'groom', groom.id);
  await prisma.groomAssignment.create({
    data: { foalId: horse.id, groomId: groom.id, userId: owner.id, isActive: true },
  });
  return groom;
}

const get = url => request(app).get(url).set('Origin', ORIGIN).set('Authorization', `Bearer ${token}`);

const press = (horse, body = {}) =>
  request(app)
    .post(`/api/v1/grooms/care/${horse.id}/groom`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('X-CSRF-Token', csrf.csrfToken)
    .set('Cookie', csrf.cookieHeader)
    .send(body);

// The column outlives the Prisma field until landing 2, so only raw SQL reaches it now.
const setColumn = (horseId, value) =>
  prisma.$executeRaw`UPDATE "horses" SET "taskLog" = ${JSON.stringify(value)}::jsonb WHERE "id" = ${horseId}`;

async function readColumn(horseId) {
  const [row] = await prisma.$queryRaw`SELECT "taskLog" AS "stored" FROM "horses" WHERE "id" = ${horseId}`;
  return row.stored;
}

describe('the detector can fail', () => {
  it('a statement naming "taskLog" is flagged and another is not', () => {
    const statements = [
      'SELECT "public"."horses"."id", "public"."horses"."taskLog" FROM "public"."horses"',
      'UPDATE "public"."horses" SET "bondScore" = $1 WHERE "public"."horses"."id" = $2',
    ];
    expect(naming(statements)).toEqual([statements[0]]);
  });
});

describe('Horse.taskLog is neither read nor written (BF-07-FINAL, landing 1)', () => {
  it('create, whole-row read, update, list, the horse page and a groom press never name it', async () => {
    const data = await horseData('seen', { ageDays: 3 });
    const { result: row, statements: createStatements } = await recorder.measure(() =>
      observedClient.horse.create({ data }),
    );
    horseIds.push(row.id);
    await giveGroom(row, 'seen');

    const { result, statements } = await recorder.measure(async () => ({
      read: await observedClient.horse.findUnique({ where: { id: row.id } }),
      updated: await observedClient.horse.update({ where: { id: row.id }, data: { bondScore: 1 } }),
      listed: await observedClient.horse.findMany({ where: { id: row.id } }),
      page: await get(`/api/v1/horses/${row.id}`),
      pressed: await press(row, { activity: 'leading' }),
    }));

    expect(result.page.status).toBe(200);
    expect(result.page.body.data.id).toBe(row.id);
    expect(result.pressed.status).toBe(200);
    const sent = [...createStatements, ...statements];
    // Not vacuous: the measured statements include the horse insert and horse reads.
    expect(sent.some(sql => /^\s*INSERT INTO "public"\."horses"/i.test(sql))).toBe(true);
    expect(sent.some(sql => /FROM "public"\."horses"/i.test(sql))).toBe(true);
    expect(naming(sent)).toEqual([]);
    for (const horse of [
      row,
      result.read,
      result.updated,
      result.listed[0],
      result.page.body.data,
      result.pressed.body.data,
    ]) {
      expect(horse).not.toHaveProperty('taskLog');
    }
  }, 60000);

  it('one foal press writes one interaction row and one activity row, and counts come from rows', async () => {
    const foal = await makeHorse('rows', { ageDays: 3 });
    await giveGroom(foal, 'rows');

    expect((await press(foal, { activity: 'leading' })).status).toBe(200);

    expect(await prisma.groomInteraction.count({ where: { foalId: foal.id } })).toBe(1);
    expect(await prisma.foalActivity.count({ where: { foalId: foal.id } })).toBe(1);
    expect(await deriveTaskCountsFromActivities(foal.id)).toEqual({ leading: 1 });
  }, 60000);

  // Landing 2 drops the column and this case with it.
  it('a press leaves the retired column as it found it: no count cache is written', async () => {
    const untouched = await makeHorse('empty', { ageDays: 2100 });
    const old = await makeHorse('old', { ageDays: 2100 });
    await setColumn(old.id, { groomHorse: 7 });
    for (const horse of [untouched, old]) {
      await giveGroom(horse, `cache-${horse.id}`);
      expect((await press(horse)).status).toBe(200);
    }
    expect(await readColumn(untouched.id)).toBeNull();
    expect(await readColumn(old.id)).toEqual({ groomHorse: 7 });
  }, 60000);

  // A check of unchanged behaviour, green before and after: the old count map never decided these.
  it('trait changes, milestones, streak and bond are the same whatever the old map held', async () => {
    const now = new Date();
    const today = gameDayIndex(now);
    const groomedDaysOfLife = [
      { day: 1, type: 'gentleTouch' },
      { day: 2, type: 'gentleTouch' },
      { day: 3, type: 'leading' },
    ];

    /** A day-4 foal groomed on days 1 to 3, with its rows, and the given old map. */
    async function makeCaredFoal(label, oldMap) {
      const foal = await makeHorse(label, {
        ageDays: 3,
        now,
        bondScore: 22,
        lastGroomed: new Date(startOfGameDayIndex(today - 1).getTime() + 10 * hourMs),
        daysGroomedInARow: 3,
        epigeneticModifiers: { positive: [], negative: [], hidden: ['brave', 'heart'] },
      });
      const groom = await giveGroom(foal, label);
      for (const { day, type } of groomedDaysOfLife) {
        const timestamp = new Date(startOfGameDayIndex(today - 4 + day).getTime() + 10 * hourMs);
        await prisma.groomInteraction.create({
          data: { foalId: foal.id, groomId: groom.id, interactionType: type, duration: 0, timestamp },
        });
        await prisma.foalActivity.create({
          data: {
            foalId: foal.id,
            day: day - 1,
            activityType: type,
            outcome: 'good',
            bondingChange: 5,
            description: type,
            source: groomInteractionSource,
          },
        });
      }
      await setColumn(foal.id, oldMap);
      return foal;
    }

    async function careFor(foal) {
      const { changes } = await evaluateHorseTraitReveal(foal.id, {
        settings: traitRevealSettings,
        rng: () => 0,
        now,
      });
      const first = await prisma.$transaction(tx => detectAndRecordFoalMilestonesCore(tx, foal.id, { now }));
      const status = await groomHorse({ horseId: foal.id, activity: 'leading', now });
      const horse = await prisma.horse.findUnique({
        where: { id: foal.id },
        select: { bondScore: true, daysGroomedInARow: true, epigeneticModifiers: true },
      });
      const development = await prisma.foalDevelopment.findUnique({
        where: { foalId: foal.id },
        select: { completedMilestones: true },
      });
      return {
        changes,
        milestonesBeforePress: first.newMilestones,
        milestones: Object.keys(development.completedMilestones).sort(),
        bondShown: status.bond,
        bond: horse.bondScore,
        streak: horse.daysGroomedInARow,
        traits: horse.epigeneticModifiers,
        rowCounts: await deriveTaskCountsFromActivities(foal.id),
      };
    }

    const matching = await careFor(await makeCaredFoal('match', { gentleTouch: 2, leading: 1 }));
    const wrong = await careFor(await makeCaredFoal('wrong', { gentleTouch: 400, hoofHandling: 90 }));

    const expected = {
      changes: [{ trait: 'brave', change: 'revealed', polarity: 'positive', dayOfLife: 3, groomed: true }],
      milestonesBeforePress: ['first-trait'],
      milestones: ['bond-25', 'first-trait'],
      bondShown: 27,
      bond: 27,
      streak: 4,
      traits: {
        positive: ['brave'],
        negative: [],
        hidden: ['heart'],
        dormant: [],
        revealEvaluatedThroughDay: 3,
      },
      rowCounts: { gentleTouch: 2, leading: 2 },
    };
    expect(matching).toEqual(expected);
    expect(wrong).toEqual(expected);
  }, 120000);
});
