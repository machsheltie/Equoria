/**
 * No SQL statement names the retired Stable record or Horse.stableId (Equoria-2o4x, deploy 1; the table and column dropped in deploy 2, Equoria-qey6y).
 *
 * Owner ruling 2026-12-04 (Q-3H-2, "drop it cleanly"): the standalone Stable record and
 * Horse.stableId are retired; a player's stable is the set of horses whose userId is theirs. The
 * table and the nullable column stayed in the database until the follow-up deploy dropped them, so
 * a server still running while they went never named them: not in a SELECT or RETURNING list,
 * not in an INSERT column list, not in a JOIN.
 *
 * This file observes the SQL Prisma actually sends (a source scan cannot see a column Prisma
 * adds on its own), as staffRetiredColumnsNeverInSql does for the retired staff columns. The
 * shared client handle is pointed (before the app loads) at a REAL PrismaClient with query-event
 * logging. No mock, no spy. The paths covered: horse creation, a foal's birth, the by-id read,
 * and the owner's My Stable roster (GET /api/v1/horses). It also proves the detector can fail:
 * a raw statement that names the column or the table is flagged.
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

const {
  default: prisma,
  PrismaClient,
  sharedClientOmit,
} = await import('../../../../packages/database/prismaClient.mjs');
const { buildDatabaseUrl } = await import('../../../../packages/database/dbPoolConfig.mjs');

const clientOptions = {
  datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
  log: [{ emit: 'event', level: 'query' }],
  errorFormat: 'minimal',
};
observedClient = new PrismaClient({ ...clientOptions, omit: sharedClientOmit });

const { createQueryEventRecorder } = await import('../../../__tests__/helpers/queryEventRecorder.mjs');
const recorder = createQueryEventRecorder(observedClient);

const { default: request } = await import('supertest');
const { default: app } = await import('../../../app.mjs');
const { generateTestToken } = await import('../../../tests/helpers/authHelper.mjs');
const { fixtureColor } = await import('../../../tests/helpers/fixtureColor.mjs');
const { createCleanupTracker } = await import('../../../__tests__/helpers/failLoudCleanup.mjs');
const { testHorseData } = await import('../../../__tests__/helpers/createTestHorse.mjs');
const { gameCalendarDate } = await import('../../../utils/gameTime.mjs');
const { createHorse, getHorseById } = await import('../index.mjs');
const { createFoalFromPregnancy } = await import('../services/foalingService.mjs');

const dayMs = 24 * 60 * 60 * 1000;
const TAG = randomBytes(4).toString('hex');
const userIds = [];
const horseIds = [];

const cleanup = createCleanupTracker();
cleanup.add(
  () =>
    prisma.horse.updateMany({
      where: { id: { in: horseIds } },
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

// A column is qualified with its table in a SELECT or RETURNING list and listed bare in an
// INSERT column list or an UPDATE SET; the table name appears in FROM and JOIN. The retired names
// never occur in any statement a horse path sends. ("stables" is the table, "stableId" the column.)
const retiredName = /"stableId"|"stables"/;
const leaks = statements => statements.filter(sql => retiredName.test(sql));

describe('the detector can fail', () => {
  it('a statement that names the column or the table is flagged', () => {
    // The column and the table no longer exist, so a raw statement naming them would error before
    // it could be observed; the detector is proven on the statement text itself.
    const flagged = leaks([
      'SELECT "horses"."stableId" FROM "horses" WHERE "horses"."name" = $1',
      'SELECT "stables"."id" FROM "stables" WHERE "stables"."name" = $1',
      'SELECT "horses"."name" FROM "horses" WHERE "horses"."id" = $1',
    ]);
    expect(flagged).toHaveLength(2);
  });

  it('the column and the table are gone from the database (Equoria-qey6y, deploy 2)', async () => {
    const rows = await observedClient.$queryRawUnsafe(
      `SELECT table_name AS "tableName", column_name AS "columnName"
       FROM information_schema.columns
       WHERE table_schema = 'public' AND ((table_name = 'horses' AND column_name = 'stableId') OR table_name = 'stables')`,
    );
    expect(rows).toEqual([]);
    const objects = await observedClient.$queryRawUnsafe(
      `SELECT indexname AS "name" FROM pg_indexes
       WHERE schemaname = 'public' AND indexname IN ('idx_horses_ownerid_stableid', 'horses_stableId_idx')
       UNION ALL
       SELECT conname AS "name" FROM pg_constraint WHERE conname = 'horses_stableId_fkey'`,
    );
    expect(objects).toEqual([]);
  });
});

describe('horse paths send no stable column or table', () => {
  it('creation, a foal birth, the by-id read and the My Stable roster never name them', async () => {
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `rs-${TAG}@test.com`,
        username: `rs${TAG}`,
        password: 'irrelevant-hash',
        firstName: 'Retired',
        lastName: 'Stable',
        money: 0,
      },
    });
    userIds.push(user.id);
    const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
    const breed = await prisma.breed.upsert({
      where: { name: 'Thoroughbred' },
      update: {},
      create: { name: 'Thoroughbred', description: 'Shared test breed' },
    });
    const fiveYearsAgo = gameCalendarDate(new Date(), -5 * 365);
    const sire = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `RsSire-${TAG}`,
        sex: 'Stallion',
        dateOfBirth: fiveYearsAgo,
        age: 5,
        breedId: breed.id,
        userId: user.id,
        healthStatus: 'Good',
      }),
    });
    horseIds.push(sire.id);
    const dam = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `RsDam-${TAG}`,
        sex: 'Mare',
        dateOfBirth: fiveYearsAgo,
        age: 5,
        breedId: breed.id,
        userId: user.id,
        healthStatus: 'Good',
        inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
        pregnancySireId: sire.id,
        pregnancyFeedingsByTier: {},
      }),
    });
    horseIds.push(dam.id);

    const { result, statements } = await recorder.measure(async () => {
      const created = await createHorse(
        {
          ...fixtureColor(),
          name: `RsCreated-${TAG}`,
          age: 4,
          sex: 'Mare',
          dateOfBirth: '2020-04-01T00:00:00.000Z',
          breedId: breed.id,
          ownerId: user.id,
        },
        observedClient,
      );
      horseIds.push(created.id);
      const { foal } = await createFoalFromPregnancy({ damId: dam.id, options: { dueBy: new Date() } });
      horseIds.push(foal.id);
      const byId = await getHorseById(created.id);
      const roster = await request(app).get('/api/v1/horses').set('Authorization', `Bearer ${token}`);
      return { created, foal, byId, roster };
    });

    expect(leaks(statements)).toEqual([]);
    // The paths really ran: the horse persisted, the foal belongs to the mare's owner, and the
    // roster lists the owner's horses (the sire, the dam, the created horse and the foal).
    expect(result.created.userId).toBe(user.id);
    expect(result.foal.userId).toBe(user.id);
    expect(result.byId.id).toBe(result.created.id);
    expect(result.roster.status).toBe(200);
    const listed = JSON.stringify(result.roster.body);
    for (const name of [`RsSire-${TAG}`, `RsDam-${TAG}`, `RsCreated-${TAG}`]) {
      expect(listed).toContain(name);
    }
    expect(listed).not.toContain('stableId');
    // A statement was recorded for each path (guards against an observer that sees nothing).
    expect(statements.some(sql => /INSERT INTO "public"\."horses"/.test(sql))).toBe(true);
    expect(statements.some(sql => /FROM "public"\."horses"/.test(sql))).toBe(true);
  }, 60000);
});
