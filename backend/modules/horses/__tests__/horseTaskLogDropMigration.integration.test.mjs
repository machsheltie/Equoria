/**
 * The Horse.taskLog drop migration loses only the retired column (Equoria-6iqw, landing 2; owner
 * ruling 2026-12-04, BF-07-FINAL: FoalActivity and GroomInteraction are the records of groom care).
 *
 * The real migration file is applied, statement by statement, to a pre-drop fixture: a scratch schema
 * in the test database holding copies of one real horse and its foal_activities and groom_interactions
 * rows, plus the retired column filled with data. The migration runs with the scratch schema first on
 * the search path, so the public horses table is never touched by this test. Afterwards the column is
 * gone, every other horse value and both sets of rows are identical, and a second run changes nothing.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const { default: prisma } = await import('../../../../packages/database/prismaClient.mjs');
const { createCleanupTracker } = await import('../../../__tests__/helpers/failLoudCleanup.mjs');
const { testHorseData } = await import('../../../__tests__/helpers/createTestHorse.mjs');
const { fixtureColor } = await import('../../../tests/helpers/fixtureColor.mjs');
const { gameCalendarDate } = await import('../../../utils/gameTime.mjs');
const { groomInteractionSource } = await import('../../grooms/services/foalActivityStore.mjs');

const TAG = randomBytes(4).toString('hex');
const scratch = `task_log_drop_${TAG}`;
const migrationPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261224130000_drop_horse_task_log/migration.sql',
);
const userIds = [];
const horseIds = [];

const cleanup = createCleanupTracker();
cleanup.add(() => prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${scratch}" CASCADE`), 'scratchSchema');
cleanup.add(() => prisma.groomInteraction.deleteMany({ where: { foalId: { in: horseIds } } }), 'interactions');
cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: { in: horseIds } } }), 'activities');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.groom.deleteMany({ where: { userId: { in: userIds } } }), 'grooms');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
cleanup.add(() => prisma.$disconnect(), 'client');
afterAll(() => cleanup.run(), 60000);

const migrationStatements = readFileSync(migrationPath, 'utf8')
  .split('\n')
  .filter(line => !line.trim().startsWith('--'))
  .join('\n')
  .split(';')
  .map(s => s.trim())
  .filter(Boolean);

const columnNames = async schema =>
  (
    await prisma.$queryRawUnsafe(
      `SELECT column_name AS "columnName" FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = 'horses' ORDER BY column_name`,
      schema,
    )
  ).map(r => r.columnName);

/** Every row of a scratch table, every column, as the database holds it. */
const wholeRows = async table =>
  (await prisma.$queryRawUnsafe(`SELECT to_jsonb(t) AS "row" FROM "${scratch}"."${table}" t ORDER BY t."id"`)).map(
    r => r.row,
  );

const applyMigration = () =>
  prisma.$transaction(async tx => {
    await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${scratch}", public`);
    for (const statement of migrationStatements) {
      await tx.$executeRawUnsafe(statement);
    }
  });

describe('the Horse.taskLog drop migration', () => {
  it('names the retired column and nothing else, in one statement', () => {
    expect(migrationStatements).toEqual(['ALTER TABLE "horses" DROP COLUMN IF EXISTS "taskLog"']);
  });

  it('has been applied: the horses table has no taskLog column', async () => {
    const columns = await columnNames('public');
    expect(columns).toContain('bondScore');
    expect(columns).not.toContain('taskLog');
  });

  it('drops the column and keeps every other horse value and every activity and interaction row', async () => {
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `tld-${TAG}@test.com`,
        username: `tld${TAG}`,
        password: 'irrelevant-hash',
        firstName: 'Task',
        lastName: 'Drop',
        money: 0,
      },
    });
    userIds.push(user.id);
    const breed = await prisma.breed.upsert({
      where: { name: 'Thoroughbred' },
      update: {},
      create: { name: 'Thoroughbred', description: 'Shared test breed' },
    });
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-6iqw-${TAG}`,
        sex: 'Mare',
        dateOfBirth: gameCalendarDate(new Date(), -3),
        age: 0,
        temperament: 'Calm',
        breedId: breed.id,
        userId: user.id,
        healthStatus: 'Good',
        bondScore: 22,
        daysGroomedInARow: 3,
        epigeneticModifiers: { positive: ['brave'], negative: [], hidden: ['heart'] },
      }),
    });
    horseIds.push(horse.id);
    const groom = await prisma.groom.create({
      data: { name: `TestFixture-6iqw-${TAG}`, personality: 'patient', userId: user.id },
    });
    for (const [day, activityType] of ['gentleTouch', 'leading'].entries()) {
      await prisma.foalActivity.create({
        data: {
          foalId: horse.id,
          day,
          activityType,
          outcome: 'good',
          bondingChange: 5,
          description: activityType,
          source: groomInteractionSource,
        },
      });
      await prisma.groomInteraction.create({
        data: { foalId: horse.id, groomId: groom.id, interactionType: activityType, duration: 0 },
      });
    }

    // The pre-drop fixture: the real tables' columns, this horse's rows, and the retired column with data.
    await prisma.$executeRawUnsafe(`CREATE SCHEMA "${scratch}"`);
    for (const [table, key] of [
      ['horses', 'id'],
      ['foal_activities', 'foalId'],
      ['groom_interactions', 'foalId'],
    ]) {
      await prisma.$executeRawUnsafe(`CREATE TABLE "${scratch}"."${table}" (LIKE "public"."${table}" INCLUDING ALL)`);
      await prisma.$executeRawUnsafe(
        `INSERT INTO "${scratch}"."${table}" SELECT * FROM "public"."${table}" WHERE "${key}" = $1`,
        horse.id,
      );
    }
    await prisma.$executeRawUnsafe(`ALTER TABLE "${scratch}"."horses" ADD COLUMN IF NOT EXISTS "taskLog" JSONB`);
    await prisma.$executeRawUnsafe(
      `UPDATE "${scratch}"."horses" SET "taskLog" = '{"gentleTouch": 1, "leading": 1}'::jsonb`,
    );

    const columnsBefore = await columnNames(scratch);
    expect(columnsBefore).toContain('taskLog');
    const horsesBefore = await wholeRows('horses');
    expect(horsesBefore).toHaveLength(1);
    const { taskLog, ...keptHorse } = horsesBefore[0];
    expect(taskLog).toEqual({ gentleTouch: 1, leading: 1 });
    expect(keptHorse).toMatchObject({ id: horse.id, userId: user.id, bondScore: 22, daysGroomedInARow: 3 });
    const activitiesBefore = await wholeRows('foal_activities');
    const interactionsBefore = await wholeRows('groom_interactions');
    expect(activitiesBefore).toHaveLength(2);
    expect(interactionsBefore).toHaveLength(2);

    // The second run finds no column (IF EXISTS) and changes nothing.
    for (const run of ['first', 'second']) {
      await applyMigration();
      expect({ run, columns: await columnNames(scratch) }).toEqual({
        run,
        columns: columnsBefore.filter(name => name !== 'taskLog'),
      });
      expect(await wholeRows('horses')).toEqual([keptHorse]);
      expect(await wholeRows('foal_activities')).toEqual(activitiesBefore);
      expect(await wholeRows('groom_interactions')).toEqual(interactionsBefore);
    }

    // The real horse and its rows are untouched.
    expect(await prisma.horse.count({ where: { id: horse.id, userId: user.id } })).toBe(1);
    expect(await prisma.foalActivity.count({ where: { foalId: horse.id } })).toBe(2);
    expect(await prisma.groomInteraction.count({ where: { foalId: horse.id } })).toBe(2);
  }, 120000);
});
