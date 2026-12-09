/**
 * No SQL statement reads or returns the four retired staff columns (Equoria-2yb2b.3, phase 1,
 * Codex round-1209c).
 *
 * Owner ruling 2026-12-03 #3 (.claude/rules/riders-trainers.md): Rider.weeklyRate,
 * Rider.experience, Trainer.sessionRate and Trainer.experience are retired. The column-drop
 * migration is its own later deploy, so a phase-1 server still running while the columns go
 * must never name them. Prisma names every scalar column in the RETURNING list of a create or
 * update, and in the SELECT list of any find without a `select`, so a source scan for the four
 * words cannot see the leak: the words are not in the call text. The shared client therefore
 * omits the four columns once (`sharedClientOmit` in packages/database/prismaClient.mjs).
 *
 * This file observes the SQL Prisma actually sends. The routes run against the real app and the
 * real test database; the shared client handle is pointed (before the app loads, as in
 * showSettlementTransactionBudget) at a REAL PrismaClient with query-event logging, built with
 * the same `sharedClientOmit` the shared client uses. No mock, no spy.
 *
 * It also proves the detector can fail: a control client built WITHOUT the omit sends the
 * columns for the very same kind of call. That the real shared client carries the omit is
 * asserted in staffStarFeeNotStoredRate.integration.test.mjs, which runs on it unmodified.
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

const { default: prisma, PrismaClient, sharedClientOmit } = await import('../../packages/database/prismaClient.mjs');
const { buildDatabaseUrl } = await import('../../packages/database/dbPoolConfig.mjs');

const clientOptions = {
  datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
  log: [{ emit: 'event', level: 'query' }],
  errorFormat: 'minimal',
};
observedClient = new PrismaClient({ ...clientOptions, omit: sharedClientOmit });
const controlClient = new PrismaClient(clientOptions);

const { createQueryEventRecorder } = await import('./helpers/queryEventRecorder.mjs');
const recorder = createQueryEventRecorder(observedClient);
const controlRecorder = createQueryEventRecorder(controlClient);

const { default: request } = await import('supertest');
const { default: app } = await import('../app.mjs');
const { generateTestToken } = await import('../tests/helpers/authHelper.mjs');
const { fetchCsrf } = await import('../tests/helpers/csrfHelper.mjs');
const { fixtureColor } = await import('../tests/helpers/fixtureColor.mjs');
const { createCleanupTracker } = await import('./helpers/failLoudCleanup.mjs');
const { birthDateForAge } = await import('../utils/horseAge.mjs');
const { testHorseData } = await import('./helpers/createTestHorse.mjs');

const TAG = randomBytes(4).toString('hex');
const PREFIX = `TestFixture-2yb2b3sql-${TAG}`;

const userIds = [];
const horseIds = [];
let seq = 0;

const cleanup = createCleanupTracker();
cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'trainingLogs');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.riderSalaryPayment.deleteMany({ where: { userId: { in: userIds } } }), 'riderPayments');
cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'ledger');
cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
cleanup.add(() => prisma.staffMarketplaceState.deleteMany({ where: { userId: { in: userIds } } }), 'marketplaceState');
cleanup.add(() => prisma.rider.deleteMany({ where: { userId: { in: userIds } } }), 'riders');
cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: { in: userIds } } }), 'trainers');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
cleanup.add(async () => {
  await controlClient.$disconnect();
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

// Prisma qualifies every column with its table in a SELECT or RETURNING list, and lists the
// written columns bare in an UPDATE's SET. A statement that touches the riders table must name
// neither retired Rider column in any of those; the same for trainers.
//
// The column list of an INSERT is the one part not checked: the query engine writes each
// field's schema `@default` there (weeklyRate, sessionRate and experience carry one), whatever
// the client omits. Only dropping the field from schema.prisma ends that; it is the schema
// half of Equoria-2yb2b.3 phase 1, outside this file's reach. What an INSERT RETURNS is checked.
const touchesRider = sql => /"riders"/.test(sql);
const touchesTrainer = sql => /"trainers"/.test(sql);
const riderLeak = /"weeklyRate"|"experience"/;
const trainerLeak = /"sessionRate"|"experience"/;
const insertColumnList = /(INSERT INTO "public"\."(?:riders|trainers)" )\([^)]*\)/;

function leaks(statements) {
  return statements
    .map(sql => sql.replace(insertColumnList, '$1(...)'))
    .filter(sql => (touchesRider(sql) && riderLeak.test(sql)) || (touchesTrainer(sql) && trainerLeak.test(sql)));
}

describe('the detector can fail', () => {
  it('a client without the omit does send the retired columns for rider and trainer queries', async () => {
    const { statements } = await controlRecorder.measure(async () => {
      await controlClient.rider.findFirst({ where: { firstName: PREFIX } });
      await controlClient.trainer.findFirst({ where: { firstName: PREFIX } });
    });
    const found = leaks(statements);
    expect(found.length).toBe(2);
    expect(found.some(sql => /"riders"\."weeklyRate"/.test(sql))).toBe(true);
    expect(found.some(sql => /"riders"\."experience"/.test(sql))).toBe(true);
    expect(found.some(sql => /"trainers"\."sessionRate"/.test(sql))).toBe(true);
    expect(found.some(sql => /"trainers"\."experience"/.test(sql))).toBe(true);
  });
});

describe('rider paths send no retired column', () => {
  it('hire, listings, assignment, payday status and payday never name weeklyRate or experience', async () => {
    const { user, post, get } = await makeUser();
    const horse = await makeHorse(user.id);
    const marketplaceId = `rid-${TAG}`;
    await prisma.staffMarketplaceState.create({
      data: {
        userId: user.id,
        staffType: 'rider',
        refreshCount: 0,
        offers: [
          {
            marketplaceId,
            firstName: PREFIX,
            lastName: `Offer-${seq}`,
            personality: 'daring',
            starLevel: 'rookie',
            bio: 'fixture',
          },
        ],
      },
    });

    // A rider hired by marketplace pays its first week at hire; this one has not been paid.
    const unpaid = await prisma.rider.create({
      data: {
        userId: user.id,
        firstName: PREFIX,
        lastName: `Unpaid-${seq}`,
        personality: 'daring',
        starLevel: 'advanced',
      },
    });

    let riderId;
    const { statements } = await recorder.measure(async () => {
      const hired = await post('/api/v1/riders/marketplace/hire').send({ marketplaceId });
      expect(hired.status).toBe(201);
      riderId = hired.body.data.rider.id;
      expect((await get('/api/v1/riders/marketplace')).status).toBe(200);
      expect((await get('/api/v1/riders/free-agents')).status).toBe(200);
      expect((await get(`/api/v1/riders/user/${user.id}`)).status).toBe(200);
      const assigned = await post('/api/v1/riders/assignments').send({ riderId, horseId: horse.id });
      expect(assigned.status).toBe(201);
      expect((await get('/api/v1/riders/assignments')).status).toBe(200);
      const status = await get('/api/v1/riders/pay-status');
      expect(status.status).toBe(200);
      const paid = await post(`/api/v1/riders/${unpaid.id}/pay`);
      expect(paid.status).toBe(200);
    });

    // Not vacuous: the paths really queried and wrote the Rider table.
    expect(statements.filter(touchesRider).length).toBeGreaterThan(5);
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
      const trained = await post('/api/v1/training/train').send({ horseId: horse.id, discipline: 'Dressage' });
      expect(trained.status).toBe(200);
      expect(trained.body.trainingFee).toBe(500);
    });

    expect(statements.filter(touchesTrainer).length).toBeGreaterThan(5);
    expect(statements.some(sql => /INSERT INTO "public"\."trainers"/.test(sql))).toBe(true);
    expect(leaks(statements)).toEqual([]);
  });
});
