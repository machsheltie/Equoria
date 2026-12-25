/**
 * Old contract: hire by private offer ID. Q-DESK-873 B: hire by shared pool rider ID.
 *
 * No SQL statement names the four retired staff columns, and the columns are gone
 * (Equoria-2yb2b.3 phase 1, Codex round-1209c; the column drop is Equoria-f96c0).
 *
 * Owner ruling 2026-12-03 #3 (.claude/rules/riders-trainers.md): Rider.weeklyRate,
 * Rider.experience, Trainer.sessionRate and Trainer.experience are retired. The four fields
 * stopped being fields of the Rider and Trainer Prisma models in deploy 1 (Equoria-onszr,
 * 933d9f131), so Prisma names them in no SELECT list, RETURNING list, UPDATE SET or INSERT column
 * list. Deploy 2 (Equoria-f96c0, migration 20261211120000_staff_drop_retired_experience_and_rates)
 * drops the columns themselves; the rider and trainer routes below run against the table without
 * them, and the SQL they send is scanned to show no statement names a column that no longer exists.
 *
 * A newcomer hire inserts a replacement in the same transaction as its claim.
 *
 * This file observes the SQL Prisma actually sends, because a source scan for the four words
 * cannot see a column Prisma adds on its own. The routes run against the real app and the real
 * test database; the shared client handle is pointed (before the app loads, as in
 * showSettlementTransactionBudget) at a REAL PrismaClient with query-event logging. No mock,
 * no spy.
 *
 * It also proves the detector can fail: a statement that names a retired column, in a SELECT
 * list, an UPDATE SET or an INSERT column list, is flagged; and the database refuses such a
 * statement now that the columns are gone.
 *
 * Old contract (Equoria-onszr): the four columns were still in the database, each NOT NULL
 * DEFAULT, and the detector was shown to fail by running raw statements that named them. They
 * are gone, so those statements cannot run; the detector is shown on statement text instead.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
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

const { default: prisma, PrismaClient } = await import('../../packages/database/prismaClient.mjs');
const { buildDatabaseUrl } = await import('../../packages/database/dbPoolConfig.mjs');

const clientOptions = {
  datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
  log: [{ emit: 'event', level: 'query' }],
  errorFormat: 'minimal',
};
observedClient = new PrismaClient(clientOptions);

const { createQueryEventRecorder } = await import('./helpers/queryEventRecorder.mjs');
const recorder = createQueryEventRecorder(observedClient);

const { default: request } = await import('supertest');
const { default: app } = await import('../app.mjs');
const { generateTestToken } = await import('../tests/helpers/authHelper.mjs');
const { fetchCsrf } = await import('../tests/helpers/csrfHelper.mjs');
const { fixtureColor } = await import('../tests/helpers/fixtureColor.mjs');
const { createCleanupTracker } = await import('./helpers/failLoudCleanup.mjs');
const { birthDateForAge } = await import('../utils/horseAge.mjs');
const { testHorseData } = await import('./helpers/createTestHorse.mjs');

const { makeWaitingRider, trackNewcomerReplacements } =
  await import('../modules/riders/__tests__/helpers/riderPayFixtures.mjs');

const TAG = randomBytes(4).toString('hex');

const PREFIX = `TestFixture-2yb2b3sql-${TAG}`;

const userIds = [];
const horseIds = [];
let seq = 0;

const cleanup = createCleanupTracker();
const poolCleanup = createCleanupTracker();
cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'trainingLogs');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.riderSalaryPayment.deleteMany({ where: { userId: { in: userIds } } }), 'riderPayments');
cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'ledger');
cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
cleanup.add(() => prisma.staffMarketplaceState.deleteMany({ where: { userId: { in: userIds } } }), 'marketplaceState');
cleanup.add(() => prisma.rider.deleteMany({ where: { userId: { in: userIds } } }), 'riders');
cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: { in: userIds } } }), 'trainers');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
cleanup.add(() => poolCleanup.run(), 'pool riders');
cleanup.add(async () => {
  await observedClient.$disconnect();
}, 'clients');
afterAll(() => cleanup.run(), 60000);

async function makeUser() {
  seq += 1;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${PREFIX}-${seq}@test.com`,
      username: `sq2b${TAG}${seq}`,
      password: 'irrelevant-hash',
      firstName: 'Sql',
      lastName: 'Scan',
      level: 3,
      money: 5000,
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  const post = path =>
    request(app)
      .post(path)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken);
  const get = path => request(app).get(path).set('Authorization', `Bearer ${token}`);
  return { user, post, get };
}

async function makeHorse(userId) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${PREFIX}-horse-${seq}`,
      sex: 'Mare',
      dateOfBirth: birthDateForAge(6),
      age: 6,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      trainingCooldown: null,
      userId,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

// Prisma qualifies every column with its table in a SELECT or RETURNING list, lists the written
// columns bare in an UPDATE's SET, and lists every column of an INSERT bare in the column list. A
// statement that touches the riders table must name neither retired Rider column in any of those;
// the same for trainers.
//
// The INSERT column list is the part a read-side omit could never reach: the query engine writes
// each modeled field's schema `@default` there. It stays clean because the four fields are gone
// from the Rider and Trainer models (Equoria-onszr); the columns themselves are now gone too
// (Equoria-f96c0), so a statement that names one would be rejected by the database.
const touchesRider = sql => /"riders"/.test(sql);
const touchesTrainer = sql => /"trainers"/.test(sql);
const riderLeak = /"weeklyRate"|"experience"/;
const trainerLeak = /"sessionRate"|"experience"/;

function leaks(statements) {
  return statements.filter(
    sql => (touchesRider(sql) && riderLeak.test(sql)) || (touchesTrainer(sql) && trainerLeak.test(sql)),
  );
}

describe('the detector can fail', () => {
  it('a statement that names a retired column, in a SELECT list, an UPDATE SET or an INSERT column list, is flagged', () => {
    const found = leaks([
      'SELECT "riders"."weeklyRate", "riders"."experience" FROM "riders" WHERE "riders"."firstName" = $1',
      'SELECT "trainers"."sessionRate", "trainers"."experience" FROM "trainers" WHERE "trainers"."firstName" = $1',
      'INSERT INTO "public"."riders" ("firstName","lastName","personality","weeklyRate","experience","updatedAt") VALUES ($1,$2,$3,200,0,now())',
      'UPDATE "public"."trainers" SET "sessionRate" = $1 WHERE ("trainers"."id" = $2)',
      'SELECT "riders"."id", "riders"."starLevel" FROM "riders" WHERE "riders"."userId" = $1',
      'SELECT "horses"."id" FROM "horses" WHERE "horses"."userId" = $1',
    ]);
    expect(found.length).toBe(4);
    expect(found.some(sql => /"riders"\."weeklyRate"/.test(sql))).toBe(true);
    expect(found.some(sql => /"riders"\."experience"/.test(sql))).toBe(true);
    expect(found.some(sql => /"trainers"\."sessionRate"/.test(sql))).toBe(true);
    expect(found.some(sql => /"trainers"\."experience"/.test(sql))).toBe(true);
    expect(found.some(sql => /INSERT INTO "public"\."riders" \([^)]*"weeklyRate"/.test(sql))).toBe(true);
    expect(found.some(sql => /UPDATE "public"\."trainers" SET "sessionRate"/.test(sql))).toBe(true);
  });

  it('the four columns are gone from the database, and the database refuses a statement that names one', async () => {
    const columns = await prisma.$queryRawUnsafe(
      `SELECT table_name AS "tableName", column_name AS "columnName" FROM information_schema.columns
       WHERE table_schema = 'public' AND (
         (table_name = 'riders' AND column_name IN ('weeklyRate', 'experience')) OR
         (table_name = 'trainers' AND column_name IN ('sessionRate', 'experience')))`,
    );
    expect(columns).toEqual([]);

    // The columns the game still uses are there, so the empty result above is not an empty schema.
    const kept = await prisma.$queryRawUnsafe(
      `SELECT table_name AS "tableName", column_name AS "columnName" FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name = 'starLevel' AND table_name IN ('riders', 'trainers')`,
    );
    expect(kept.length).toBe(2);

    const refusal = async statement => {
      try {
        await prisma.$queryRawUnsafe(statement);
      } catch (error) {
        return String(error.message);
      }
      return null;
    };
    expect(await refusal('SELECT "weeklyRate" FROM "riders" LIMIT 1')).toMatch(/weeklyRate/);
    expect(await refusal('SELECT "experience" FROM "riders" LIMIT 1')).toMatch(/experience/);
    expect(await refusal('SELECT "sessionRate" FROM "trainers" LIMIT 1')).toMatch(/sessionRate/);
    expect(await refusal('SELECT "experience" FROM "trainers" LIMIT 1')).toMatch(/experience/);
  });
});

describe('rider paths send no retired column', () => {
  it('hire, listings, assignment, payday status and payday never name weeklyRate or experience', async () => {
    const { user, post, get } = await makeUser();
    const horse = await makeHorse(user.id);
    const waiting = await makeWaitingRider(poolCleanup, { isNew: true });

    // A pool hire pays its first week. This rider has not yet been paid.
    const unpaid = await prisma.rider.create({
      data: {
        userId: user.id,
        firstName: PREFIX,
        lastName: `Unpaid-${seq}`,
        personality: 'daring',
        starLevel: 'advanced',
      },
    });

    const { statements } = await recorder.measure(async () => {
      // Track the replacement before assignment rewrites the hired rider's PostgreSQL xmin.
      const hired = await trackNewcomerReplacements(poolCleanup, waiting.id, () =>
        post('/api/v1/riders/free-agents/hire').send({ riderId: waiting.id }),
      );
      expect(hired.status).toBe(201);
      const riderId = hired.body.data.rider.id;
      expect(riderId).toBe(waiting.id);
      expect((await get('/api/v1/riders/free-agents')).status).toBe(200);
      expect((await get(`/api/v1/riders/user/${user.id}`)).status).toBe(200);
      const assigned = await post('/api/v1/riders/assignments').send({ riderId, horseId: horse.id });
      expect(assigned.status).toBe(201);
      expect((await get('/api/v1/riders/assignments')).status).toBe(200);
      const status = await get('/api/v1/riders/pay-status');
      expect(status.status).toBe(200);
      // Equoria-6ylxn.2 (old contract: no amount sent): the press sends the amount its button shows.
      const paid = await post(`/api/v1/riders/${unpaid.id}/pay`).send({ price: 400 });
      expect(paid.status).toBe(200);
      expect(paid.body.data.paid).toEqual({ riderId: unpaid.id, amount: 400 });
    });

    // Payment history keeps the level price the rider was paid (an Advanced rider's week is 400).
    const payments = await prisma.riderSalaryPayment.findMany({ where: { riderId: unpaid.id } });
    expect(payments.map(payment => payment.amount)).toEqual([400]);

    // Not vacuous: the paths really queried and wrote the Rider table.
    // The recorder also sees the fixture tracker SELECT, so require more than five route queries.
    expect(statements.filter(touchesRider).length).toBeGreaterThan(6);
    expect(statements.some(sql => /INSERT INTO "public"\."riders"/.test(sql))).toBe(true);
    expect(leaks(statements)).toEqual([]);
  });
});

describe('trainer paths send no retired column', () => {
  it('hire, listings, assignment and a training session fee never name sessionRate or experience', async () => {
    const { user, post, get } = await makeUser();
    const horse = await makeHorse(user.id);
    const marketplaceId = `trn-${TAG}`;
    await prisma.staffMarketplaceState.create({
      data: {
        userId: user.id,
        staffType: 'trainer',
        refreshCount: 0,
        offers: [
          {
            marketplaceId,
            firstName: PREFIX,
            lastName: `Offer-${seq}`,
            personality: 'focused',
            starLevel: 'expert',
            speciality: 'Dressage',
            bio: 'fixture',
          },
        ],
      },
    });

    const { statements } = await recorder.measure(async () => {
      const hired = await post('/api/v1/trainers/marketplace/hire').send({ marketplaceId });
      expect(hired.status).toBe(201);
      const trainerId = hired.body.data.trainer.id;
      expect((await get('/api/v1/trainers/marketplace')).status).toBe(200);
      expect((await get(`/api/v1/trainers/user/${user.id}`)).status).toBe(200);
      const assigned = await post('/api/v1/trainers/assignments').send({ trainerId, horseId: horse.id });
      expect(assigned.status).toBe(201);
      expect((await get('/api/v1/trainers/assignments')).status).toBe(200);
      // Equoria-6ylxn.3 (old contract: no price sent): the fee the Train button shows.
      const trained = await post('/api/v1/training/train').send({
        horseId: horse.id,
        discipline: 'Dressage',
        price: 500,
      });
      expect(trained.status).toBe(200);
      expect(trained.body.trainingFee).toBe(500);
    });

    expect(statements.filter(touchesTrainer).length).toBeGreaterThan(5);
    expect(statements.some(sql => /INSERT INTO "public"\."trainers"/.test(sql))).toBe(true);
    expect(leaks(statements)).toEqual([]);
  });
});
