/**
 * The stables drop migration loses only the retired metadata (Equoria-qey6y, deploy 2 of
 * Equoria-2o4x; owner ruling 2026-12-04, Q-3H-2, "drop it cleanly").
 *
 * The real migration file is applied, statement by statement, to a pre-drop fixture: a scratch
 * schema in equoria_test holding a stables table, a horses table (rows copied from real horses
 * created through the shared client) with the nullable stableId column, its foreign key and both
 * stableId indexes, and a child table that references the horses. The migration runs with the
 * scratch schema first on the search path, so the public tables of the test database are never
 * touched by this test. Afterwards the indexes, the foreign key, the column and the stables table
 * are gone, while every horse keeps its id, its owner and every other column, the owners still
 * exist, and the child rows still reference their horses.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { default: prisma } = await import('../../../../packages/database/prismaClient.mjs');
const { fixtureColor } = await import('../../../tests/helpers/fixtureColor.mjs');
const { createCleanupTracker } = await import('../../../__tests__/helpers/failLoudCleanup.mjs');
const { testHorseData } = await import('../../../__tests__/helpers/createTestHorse.mjs');
const { gameCalendarDate } = await import('../../../utils/gameTime.mjs');

const TAG = randomBytes(4).toString('hex');
const scratch = `stables_drop_${TAG}`;
const migrationPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261211140000_drop_retired_stables_table_and_horse_stableid/migration.sql',
);
const userIds = [];
const horseIds = [];

const cleanup = createCleanupTracker();
cleanup.add(() => prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${scratch}" CASCADE`), 'scratchSchema');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
cleanup.add(() => prisma.$disconnect(), 'client');
afterAll(() => cleanup.run(), 60000);

// The statements of the migration file, without its comments.
const migrationStatements = readFileSync(migrationPath, 'utf8')
  .split('\n')
  .filter(line => !line.trim().startsWith('--'))
  .join('\n')
  .split(';')
  .map(s => s.trim())
  .filter(Boolean);

const columnsOf = table =>
  prisma.$queryRawUnsafe(
    `SELECT column_name AS "columnName" FROM information_schema.columns
     WHERE table_schema = $1 AND table_name = $2`,
    scratch,
    table,
  );
const indexNames = () =>
  prisma
    .$queryRawUnsafe('SELECT indexname AS "indexName" FROM pg_indexes WHERE schemaname = $1', scratch)
    .then(rows => rows.map(r => r.indexName));
const constraintNames = () =>
  prisma
    .$queryRawUnsafe(
      'SELECT c.conname AS "name" FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = $1',
      scratch,
    )
    .then(rows => rows.map(r => r.name));

describe('the stables drop migration', () => {
  it('names the retired objects and nothing else', () => {
    expect(migrationStatements).toHaveLength(5);
    expect(migrationStatements[0]).toMatch(/^DROP INDEX IF EXISTS "idx_horses_ownerid_stableid"$/);
    expect(migrationStatements[1]).toMatch(/^DROP INDEX IF EXISTS "horses_stableId_idx"$/);
    expect(migrationStatements[2]).toMatch(/DROP CONSTRAINT IF EXISTS "horses_stableId_fkey"$/);
    expect(migrationStatements[3]).toMatch(/DROP COLUMN IF EXISTS "stableId"$/);
    expect(migrationStatements[4]).toMatch(/^DROP TABLE IF EXISTS "stables"$/);
  });

  it('drops the metadata and keeps every horse, owner and related row', async () => {
    const owners = [];
    for (const n of [1, 2]) {
      const user = await prisma.user.create({
        data: {
          emailVerified: true,
          email: `sd${n}-${TAG}@test.com`,
          username: `sd${n}${TAG}`,
          password: 'irrelevant-hash',
          firstName: 'Stable',
          lastName: 'Drop',
          money: 0,
        },
      });
      userIds.push(user.id);
      owners.push(user);
    }
    const breed = await prisma.breed.upsert({
      where: { name: 'Thoroughbred' },
      update: {},
      create: { name: 'Thoroughbred', description: 'Shared test breed' },
    });
    const born = gameCalendarDate(new Date(), -5 * 365);
    for (const [i, owner] of [owners[0], owners[0], owners[1]].entries()) {
      const horse = await prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: `SdHorse${i}-${TAG}`,
          sex: i === 1 ? 'Stallion' : 'Mare',
          dateOfBirth: born,
          age: 5,
          breedId: breed.id,
          userId: owner.id,
          healthStatus: 'Good',
        }),
      });
      horseIds.push(horse.id);
    }

    // Pre-drop fixture: stables, horses with the stableId column, its FK and both indexes, a child.
    const q = s => prisma.$executeRawUnsafe(s);
    await q(`CREATE SCHEMA "${scratch}"`);
    await q(`CREATE TABLE "${scratch}"."stables" ("id" SERIAL NOT NULL, "name" TEXT NOT NULL, "location" TEXT,
             CONSTRAINT "stables_pkey" PRIMARY KEY ("id"))`);
    await q(`CREATE TABLE "${scratch}"."horses" (LIKE "public"."horses" INCLUDING DEFAULTS)`);
    await q(
      `ALTER TABLE "${scratch}"."horses" ADD COLUMN "stableId" INTEGER, ADD CONSTRAINT "horses_pkey" PRIMARY KEY ("id")`,
    );
    await q(`CREATE INDEX "horses_stableId_idx" ON "${scratch}"."horses"("stableId")`);
    await q(`CREATE INDEX "idx_horses_ownerid_stableid" ON "${scratch}"."horses"("userId", "stableId")`);
    await q(`ALTER TABLE "${scratch}"."horses" ADD CONSTRAINT "horses_stableId_fkey" FOREIGN KEY ("stableId")
             REFERENCES "${scratch}"."stables"("id") ON DELETE SET NULL ON UPDATE CASCADE`);
    await q(`CREATE TABLE "${scratch}"."horseRecords" ("id" SERIAL PRIMARY KEY, "horseId" INTEGER NOT NULL, "entry" TEXT NOT NULL,
             CONSTRAINT "horseRecords_horseId_fkey" FOREIGN KEY ("horseId") REFERENCES "${scratch}"."horses"("id") ON DELETE CASCADE)`);
    await q(
      `INSERT INTO "${scratch}"."stables" ("name", "location") VALUES ('North Barn', 'Hill'), ('South Barn', NULL)`,
    );
    await q(`INSERT INTO "${scratch}"."horses" SELECT * FROM "public"."horses" WHERE "id" IN (${horseIds.join(',')})`);
    await q(
      `UPDATE "${scratch}"."horses" SET "stableId" = (SELECT MIN("id") FROM "${scratch}"."stables") WHERE "id" IN (${horseIds[0]}, ${horseIds[2]})`,
    );
    for (const id of horseIds) {
      await q(`INSERT INTO "${scratch}"."horseRecords" ("horseId", "entry") VALUES (${id}, 'record-${id}')`);
    }

    // Preconditions: the fixture really is pre-drop, with horses referencing stables.
    expect((await columnsOf('horses')).map(c => c.columnName)).toContain('stableId');
    expect(await indexNames()).toEqual(expect.arrayContaining(['horses_stableId_idx', 'idx_horses_ownerid_stableid']));
    expect(await constraintNames()).toContain('horses_stableId_fkey');
    const [{ referenced }] = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*)::int AS "referenced" FROM "${scratch}"."horses" WHERE "stableId" IS NOT NULL`,
    );
    expect(referenced).toBe(2);

    const snapshot = () =>
      prisma.$queryRawUnsafe(
        `SELECT "id", "userId", to_jsonb(h) - 'stableId' AS "row" FROM "${scratch}"."horses" h ORDER BY "id"`,
      );
    const before = await snapshot();
    const publicOwnersBefore = await prisma.user.count({ where: { id: { in: userIds } } });

    // Apply the real migration to the fixture.
    await prisma.$transaction(async tx => {
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${scratch}", public`);
      for (const statement of migrationStatements) {
        await tx.$executeRawUnsafe(statement);
      }
    });

    // Only the retired metadata is gone.
    expect((await columnsOf('horses')).map(c => c.columnName)).not.toContain('stableId');
    expect(await indexNames()).not.toContain('horses_stableId_idx');
    expect(await indexNames()).not.toContain('idx_horses_ownerid_stableid');
    expect(await constraintNames()).not.toContain('horses_stableId_fkey');
    expect(await columnsOf('stables')).toEqual([]);

    // Horse ids, owner ids and every other column survive unchanged.
    const after = await snapshot();
    expect(after).toEqual(before);
    expect(after.map(r => r.id)).toEqual([...horseIds].sort((a, b) => a - b));
    expect(after.map(r => r.userId)).toEqual(horseIds.map((_, i) => owners[i === 2 ? 1 : 0].id));
    expect(await prisma.user.count({ where: { id: { in: userIds } } })).toBe(publicOwnersBefore);

    // Related rows survive and still reference their horses.
    const records = await prisma.$queryRawUnsafe(
      `SELECT r."horseId", r."entry" FROM "${scratch}"."horseRecords" r
       JOIN "${scratch}"."horses" h ON h."id" = r."horseId" ORDER BY r."horseId"`,
    );
    expect(records).toEqual([...horseIds].sort((a, b) => a - b).map(id => ({ horseId: id, entry: `record-${id}` })));

    // Idempotent: a second run (IF EXISTS everywhere) is a no-op.
    await prisma.$transaction(async tx => {
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${scratch}", public`);
      for (const statement of migrationStatements) {
        await tx.$executeRawUnsafe(statement);
      }
    });
  }, 60000);
});
