/**
 * The groom showHandlingSkill drop migration loses only the retired column (Equoria-car5d.8, deploy 2 of
 * the Groom.showHandlingSkill retirement; owner ruling 2026-12-04, Q-G6-FINAL).
 *
 * The real migration file is applied, statement by statement, to a pre-drop fixture: a scratch schema
 * in the test database holding a copy of a real groom row (created through the shared client) plus the
 * retired column filled with data. The migration runs with the scratch schema first on the search path,
 * so the public grooms table is never touched by this test. Afterwards the column is gone while the
 * groom keeps its id, its owner and every other column, and a second run changes nothing (IF EXISTS).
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

const TAG = randomBytes(4).toString('hex');
const scratch = `groom_drop_${TAG}`;
const migrationPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261221900000_drop_groom_show_handling_skill/migration.sql',
);
const userIds = [];

const cleanup = createCleanupTracker();
cleanup.add(() => prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${scratch}" CASCADE`), 'scratchSchema');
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
       WHERE table_schema = $1 AND table_name = 'grooms' ORDER BY column_name`,
      schema,
    )
  ).map(r => r.columnName);

const applyMigration = () =>
  prisma.$transaction(async tx => {
    await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${scratch}", public`);
    for (const statement of migrationStatements) {
      await tx.$executeRawUnsafe(statement);
    }
  });

describe('the groom showHandlingSkill drop migration', () => {
  it('names the retired column and nothing else', () => {
    expect(migrationStatements).toEqual(['ALTER TABLE "grooms" DROP COLUMN IF EXISTS "showHandlingSkill"']);
  });

  it('drops the column and keeps every groom, owner and other column', async () => {
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `gd-${TAG}@test.com`,
        username: `gd${TAG}`,
        password: 'irrelevant-hash',
        firstName: 'Groom',
        lastName: 'Drop',
        money: 0,
      },
    });
    userIds.push(user.id);
    const groom = await prisma.groom.create({
      data: { name: `TestFixture-car5d8-${TAG}`, personality: 'gentle', userId: user.id },
    });

    // The pre-drop fixture: the real grooms columns, the groom row, and the retired column holding data.
    await prisma.$executeRawUnsafe(`CREATE SCHEMA "${scratch}"`);
    await prisma.$executeRawUnsafe(`CREATE TABLE "${scratch}"."grooms" (LIKE "public"."grooms" INCLUDING DEFAULTS)`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "${scratch}"."grooms" ADD COLUMN "showHandlingSkill" TEXT`);
    await prisma.$executeRawUnsafe(
      `INSERT INTO "${scratch}"."grooms" SELECT * FROM "public"."grooms" WHERE "id" = $1`,
      groom.id,
    );
    await prisma.$executeRawUnsafe(`UPDATE "${scratch}"."grooms" SET "showHandlingSkill" = 'expert'`);

    const before = await columnNames(scratch);
    expect(before).toContain('showHandlingSkill');
    const kept = before.filter(name => name !== 'showHandlingSkill');
    const keptList = kept.map(name => `"${name}"`).join(', ');
    const rowBefore = (
      await prisma.$queryRawUnsafe(`SELECT ${keptList}, "showHandlingSkill" FROM "${scratch}"."grooms"`)
    )[0];
    expect(rowBefore.showHandlingSkill).toBe('expert');

    await applyMigration();

    const after = await columnNames(scratch);
    expect(after).toEqual(kept);
    const rowAfter = (await prisma.$queryRawUnsafe(`SELECT ${keptList} FROM "${scratch}"."grooms"`))[0];
    const { showHandlingSkill: _dropped, ...keptRow } = rowBefore;
    expect(rowAfter).toEqual(keptRow);
    expect(rowAfter.userId).toBe(user.id);

    // Idempotent: a second run (IF EXISTS) changes nothing.
    await applyMigration();
    expect(await columnNames(scratch)).toEqual(after);
    // The owner and the public groom are untouched.
    expect(await prisma.groom.count({ where: { id: groom.id, userId: user.id } })).toBe(1);
  }, 120000);
});
