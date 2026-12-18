/**
 * The ten-stat cutover, deploy 1 (Equoria-10u77.2): horses keep ten stats, and the retired
 * numeric endurance stat is never read or written by the app.
 *
 * Owner ruling 2026-12-08 (CHAT-1208-TEN-STAT): a horse has ten stats (precision, strength,
 * speed, agility, intelligence, stamina, balance, flexibility, obedience, focus). Numeric
 * boldness and endurance are removed (Bold stays a temperament, Endurance a discipline). Her
 * current horses are test horses: their stats may change, their identity, lineage and history
 * may not.
 *
 * Two-deploy rule (docs/migration-deploy-checklist.md): the physical "horses"."endurance" and
 * "horses"."boldness" columns stay, with every stored value, until a separate deploy drops
 * them. In this deploy:
 *   - endurance is no longer a Horse field, so no statement the app sends names it: not a
 *     SELECT or RETURNING list (implicit full-row reads included), not an INSERT column list;
 *   - no new horse (created horse, signup starter, foal) is given a value for either retired
 *     stat: the row holds the column default 0, whatever the caller or the parents carry;
 *   - a foal inherits the ten stats only, from legacy-shaped parents (stored boldness and
 *     endurance values) and ten-stat parents alike;
 *   - the roster, the visit page and the leaderboard horse card send the ten stats only;
 *   - legacy evidence and history are untouched: a parent's stored retired values and a
 *     settled result that recorded a retired stat gain read back exactly as they were.
 * Equoria-3z7ew (phase A of the column drop): boldness is undeclared too, now that the 24-discipline
 * map and the rewards no longer use it (Equoria-10u77.3, Equoria-10u77.4). Prisma therefore names
 * neither "boldness" nor "endurance" in any SELECT, RETURNING or INSERT column list; both physical
 * columns still exist (Int NOT NULL DEFAULT 0) until the drop migration of phase B, so the default
 * 0 fills every new row.
 *
 * The shared client handle is pointed (before the app loads) at a REAL PrismaClient with
 * query-event logging, as retiredStableNeverInSql does. Real database, real HTTP. No mocks.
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
const { fixtureColor } = await import('../../../tests/helpers/fixtureColor.mjs');
const { createCleanupTracker } = await import('../../../__tests__/helpers/failLoudCleanup.mjs');
const { testHorseData } = await import('../../../__tests__/helpers/createTestHorse.mjs');
const { gameCalendarDate } = await import('../../../utils/gameTime.mjs');
const { createHorse, getHorseById, starterStatKeys } = await import('../index.mjs');
const { createFoalFromPregnancy } = await import('../services/foalingService.mjs');
const { createStarterHorseForNewUser } = await import('../../auth/services/onboardingService.mjs');

const tenStats = [
  'precision',
  'strength',
  'speed',
  'agility',
  'intelligence',
  'stamina',
  'balance',
  'flexibility',
  'obedience',
  'focus',
];
const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
const userIds = [];
const horseIds = [];
const showIds = [];

const cleanup = createCleanupTracker();
cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
cleanup.add(
  () =>
    prisma.horse.updateMany({
      where: { userId: { in: userIds } },
      data: { sireId: null, damId: null, pregnancySireId: null },
    }),
  'detachParentage',
);
cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds } } }), 'horsesByFixtureOwner');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
cleanup.add(() => observedClient.$disconnect(), 'client');
afterAll(() => cleanup.run(), 60000);

// A column is quoted in every statement Prisma sends: qualified in a SELECT or RETURNING list,
// bare in an INSERT column list or an UPDATE SET. Values are bound parameters, so the
// Endurance discipline never appears in statement text.
const endurancePattern = /"endurance"/;
const boldnessPattern = /"boldness"/;
const naming = (statements, pattern) => statements.filter(sql => pattern.test(sql));
const inserts = statements => statements.filter(sql => /^\s*INSERT INTO "public"\."horses"/i.test(sql));

/** The physical retired columns, read by raw SQL (the client no longer models endurance). */
async function retiredColumns(id) {
  const [row] = await prisma.$queryRaw`
    SELECT "endurance" AS "enduranceValue", "boldness" AS "boldnessValue"
    FROM "horses" WHERE "id" = ${id}`;
  return row;
}

let owner;
let token;
let breed;

beforeAll(async () => {
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `ts-${tag}@test.com`,
      username: `ts${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Ten',
      lastName: 'Stats',
      money: 0,
    },
  });
  userIds.push(owner.id);
  token = generateTestToken({ id: owner.id, email: owner.email, role: 'user' });
  breed = await prisma.breed.upsert({
    where: { name: 'Thoroughbred' },
    update: {},
    create: { name: 'Thoroughbred', description: 'Shared test breed' },
  });
}, 60000);

async function adultHorse(label, data) {
  const row = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `Ts${label}-${tag}`,
      dateOfBirth: gameCalendarDate(new Date(), -6 * 365),
      age: 6,
      breedId: breed.id,
      userId: owner.id,
      healthStatus: 'Good',
      ...data,
    }),
  });
  horseIds.push(row.id);
  return row;
}

describe('the detector can fail', () => {
  it('a statement naming a retired column is flagged; the Endurance discipline as a value is not', () => {
    const statements = [
      'SELECT "public"."horses"."endurance" FROM "public"."horses" WHERE "public"."horses"."id" = $1',
      'INSERT INTO "public"."horses" ("name","boldness") VALUES ($1,$2)',
      'SELECT "public"."shows"."id" FROM "public"."shows" WHERE "public"."shows"."discipline" = $1',
    ];
    expect(naming(statements, endurancePattern)).toHaveLength(1);
    expect(naming(statements, boldnessPattern)).toHaveLength(1);
    expect(inserts(statements)).toHaveLength(1);
  });

  it('the physical columns are kept for the follow-up deploy (no drop yet: phase B is the drop migration)', async () => {
    const rows = await prisma.$queryRaw`
      SELECT column_name AS "columnName", is_nullable AS "isNullable", column_default AS "columnDefault"
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'horses' AND column_name IN ('endurance', 'boldness')
      ORDER BY column_name`;
    expect(rows).toEqual([
      { columnName: 'boldness', isNullable: 'NO', columnDefault: '0' },
      { columnName: 'endurance', isNullable: 'NO', columnDefault: '0' },
    ]);
  });
});

describe('ten-stat cutover, deploy 1 (Equoria-10u77.2)', () => {
  it('a plain whole-row create, read, update and list send neither retired column (Equoria-3z7ew)', async () => {
    const { result, statements } = await recorder.measure(async () => {
      const created = await observedClient.horse.create({
        data: await testHorseData(observedClient, {
          ...fixtureColor(),
          name: `TsWhole-${tag}`,
          sex: 'Mare',
          dateOfBirth: gameCalendarDate(new Date(), -6 * 365),
          age: 6,
          breedId: breed.id,
          userId: owner.id,
          healthStatus: 'Good',
          ...Object.fromEntries(tenStats.map(stat => [stat, 9])),
        }),
      });
      horseIds.push(created.id);
      const read = await observedClient.horse.findUnique({ where: { id: created.id } });
      const updated = await observedClient.horse.update({ where: { id: created.id }, data: { speed: 10 } });
      const listed = await observedClient.horse.findMany({ where: { userId: owner.id, id: created.id } });
      return { created, read, updated, listed };
    });

    expect(inserts(statements)).toHaveLength(1);
    expect(naming(statements, endurancePattern)).toEqual([]);
    expect(naming(statements, boldnessPattern)).toEqual([]);
    for (const row of [result.created, result.read, result.updated, result.listed[0]]) {
      expect(row).not.toHaveProperty('endurance');
      expect(row).not.toHaveProperty('boldness');
    }
    // The physical columns hold the column default for the new row.
    expect(await retiredColumns(result.created.id)).toEqual({ enduranceValue: 0, boldnessValue: 0 });
  }, 60000);

  it('new horses get no retired stat; a foal inherits the ten from a legacy-shaped and a ten-stat parent', async () => {
    // A legacy-shaped sire: a horse from before the cutover, with stored boldness and
    // endurance (written by raw SQL, the only way left to write a column the app no longer
    // models).
    const sire = await adultHorse('Sire', {
      sex: 'Stallion',
      ...Object.fromEntries(tenStats.map((stat, i) => [stat, 40 + i * 4])),
    });
    await prisma.$executeRaw`UPDATE "horses" SET "endurance" = 80, "boldness" = 70 WHERE "id" = ${sire.id}`;
    // A ten-stat dam, as Equoria-10u77.1's generator makes them: the retired columns hold the
    // default 0.
    const dam = await adultHorse('Dam', {
      sex: 'Mare',
      ...Object.fromEntries(tenStats.map((stat, i) => [stat, 20 + i * 2])),
      inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
      pregnancySireId: sire.id,
      pregnancyFeedingsByTier: {},
    });
    const starterOwner = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `ts-new-${tag}@test.com`,
        username: `tsn${tag}`,
        password: 'irrelevant-hash',
        firstName: 'New',
        lastName: 'Player',
        money: 0,
      },
    });
    userIds.push(starterOwner.id);

    const { result, statements } = await recorder.measure(async () => {
      // A caller that still hands over the retired stats: they are ignored.
      const created = await createHorse(
        {
          ...fixtureColor(),
          name: `TsCreated-${tag}`,
          age: 4,
          sex: 'Mare',
          dateOfBirth: '2020-04-01T00:00:00.000Z',
          breedId: breed.id,
          ownerId: owner.id,
          ...Object.fromEntries(tenStats.map(stat => [stat, 12])),
          boldness: 99,
          endurance: 99,
        },
        observedClient,
      );
      horseIds.push(created.id);
      const starter = await createStarterHorseForNewUser(starterOwner);
      // rng 0.5 makes each birth stat exactly the parents' average (factor 1).
      const { foal } = await createFoalFromPregnancy({
        damId: dam.id,
        options: { dueBy: new Date(), rng: () => 0.5 },
      });
      horseIds.push(foal.id);
      const byId = await getHorseById(created.id);
      return { created, starter, foal, byId };
    });

    // No statement on these paths names either retired column. Old contract (10u77.2): boldness
    // was still declared, so Prisma sent its @default (0) in every INSERT and only the stored
    // values proved it. Ruling CHAT-1208-TEN-STAT, Equoria-3z7ew: it is undeclared, so the
    // statements prove it; the stored values below still prove no caller or parent value arrives.
    expect(naming(statements, endurancePattern)).toEqual([]);
    expect(naming(statements, boldnessPattern)).toEqual([]);
    expect(inserts(statements)).toHaveLength(3);
    for (const insert of inserts(statements)) {
      expect(insert).not.toMatch(/"endurance"|"boldness"/);
    }

    // The created horse keeps the ten stats it was given; the retired values were ignored.
    for (const stat of tenStats) {
      expect(result.created[stat]).toBe(12);
    }
    expect(result.created).not.toHaveProperty('endurance');
    expect(result.created).not.toHaveProperty('boldness');
    expect(result.byId).not.toHaveProperty('boldness');
    expect(result.byId).not.toHaveProperty('endurance');
    expect(await retiredColumns(result.created.id)).toEqual({ enduranceValue: 0, boldnessValue: 0 });

    // The signup starter is rolled on the ten stats and gets no retired stat.
    const starter = await prisma.horse.findFirst({ where: { userId: starterOwner.id } });
    expect(starter).not.toBeNull();
    for (const stat of starterStatKeys) {
      expect(starter[stat]).toBeGreaterThanOrEqual(1);
      expect(starter[stat]).toBeLessThanOrEqual(20);
    }
    expect(await retiredColumns(starter.id)).toEqual({ enduranceValue: 0, boldnessValue: 0 });

    // The foal: each of the ten stats is the parents' average (half up); nothing comes from the
    // sire's stored boldness 70 / endurance 80 (an inherited average would be 35 / 40).
    const foal = await prisma.horse.findUnique({ where: { id: result.foal.id } });
    tenStats.forEach((stat, i) => {
      expect(foal[stat]).toBe(Math.round((40 + i * 4 + (20 + i * 2)) / 2));
    });
    expect(foal.sireId).toBe(sire.id);
    expect(foal.damId).toBe(dam.id);
    expect(await retiredColumns(foal.id)).toEqual({ enduranceValue: 0, boldnessValue: 0 });

    // Legacy evidence stays: the sire's stored retired values and its ten stats are unchanged.
    expect(await retiredColumns(sire.id)).toEqual({ enduranceValue: 80, boldnessValue: 70 });
    const sireAfter = await prisma.horse.findUnique({ where: { id: sire.id } });
    for (const stat of tenStats) {
      expect(sireAfter[stat]).toBe(sire[stat]);
    }
  }, 120000);

  it('the roster, the visit page and the leaderboard horse card send the ten stats, and history reads back unchanged', async () => {
    const horse = await adultHorse('Shown', {
      sex: 'Gelding',
      ...Object.fromEntries(tenStats.map(stat => [stat, 15])),
    });
    await prisma.$executeRaw`UPDATE "horses" SET "endurance" = 55, "boldness" = 66 WHERE "id" = ${horse.id}`;
    // A settled result from before the cutover that recorded a retired stat gain.
    const show = await prisma.show.create({
      data: {
        name: `TsShow-${tag}`,
        discipline: 'Endurance',
        levelMin: 1,
        levelMax: 20,
        entryFee: 10,
        prize: 100,
        runDate: new Date(Date.now() - 2 * dayMs),
      },
    });
    showIds.push(show.id);
    const settled = await prisma.competitionResult.create({
      data: {
        horseId: horse.id,
        showId: show.id,
        score: 71.5,
        placement: 1,
        discipline: 'Endurance',
        runDate: show.runDate,
        showName: show.name,
        statGains: { stat: 'endurance', gain: 1 },
      },
    });

    const { result, statements } = await recorder.measure(async () => {
      const roster = await request(app).get('/api/v1/horses').set('Authorization', `Bearer ${token}`);
      const visit = await request(app).get(`/api/v1/horses/${horse.id}/visit`).set('Authorization', `Bearer ${token}`);
      const card = await request(app)
        .get(`/api/v1/leaderboards/horse/${horse.id}`)
        .set('Authorization', `Bearer ${token}`);
      return { roster, visit, card };
    });

    expect(naming(statements, endurancePattern)).toEqual([]);
    expect(naming(statements, boldnessPattern)).toEqual([]);

    expect(result.roster.status).toBe(200);
    const listed = result.roster.body.data.find(row => row.id === horse.id);
    expect(listed).toBeDefined();
    for (const stat of tenStats) {
      expect(listed[stat]).toBe(15);
    }
    expect(listed).not.toHaveProperty('boldness');
    expect(listed).not.toHaveProperty('endurance');

    expect(result.visit.status).toBe(200);
    expect(Object.keys(result.visit.body.data.stats).sort()).toEqual([...tenStats].sort());

    expect(result.card.status).toBe(200);
    expect(result.card.body.data.stats).not.toHaveProperty('boldness');
    expect(result.card.body.data.stats).not.toHaveProperty('endurance');

    // History and legacy evidence are untouched.
    const settledAfter = await prisma.competitionResult.findUnique({ where: { id: settled.id } });
    expect(settledAfter.statGains).toEqual({ stat: 'endurance', gain: 1 });
    expect(Number(settledAfter.score)).toBe(71.5);
    expect(await retiredColumns(horse.id)).toEqual({ enduranceValue: 55, boldnessValue: 66 });
  }, 120000);
});
