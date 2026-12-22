/**
 * The Prestige schema migration changes no existing row (Equoria-jyf8c.2, Equoria-jyf8c.7,
 * the columns of Equoria-o9d15 and Equoria-ay5wq).
 *
 * The real migration file is applied, statement by statement, to a scratch schema holding
 * horses, shows and ledger rows in the shape they had before it. The scratch schema is first
 * on the search path, so the public tables are never touched.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { recordHorsePrestigeTx } from '../services/horsePrestige.mjs';

const TAG = randomBytes(4).toString('hex');
const scratch = `prestige_schema_${TAG}`;
const migrationPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261222750000_prestige_ranks_awards_run_facts/migration.sql',
);
const horseIds = [];
const showIds = [];

const cleanup = createCleanupTracker();
cleanup.add(() => prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${scratch}" CASCADE`), 'scratchSchema');
cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
afterAll(() => cleanup.run(), 60000);

// The statements of the migration file, without its comments and its own transaction.
const migrationStatements = readFileSync(migrationPath, 'utf8')
  .split('\n')
  .filter(line => !line.trim().startsWith('--'))
  .join('\n')
  .split(';')
  .map(s => s.trim())
  .filter(s => s && s !== 'BEGIN' && s !== 'COMMIT');

const newShowColumns = ['prestigeEventClass', 'prestigeOccurrenceKey'];
const newLedgerColumns = ['runOwnerId', 'runOwnerClubIds', 'ranAt', 'prestigeOccurrenceKey'];
const q = sql => prisma.$executeRawUnsafe(sql);

/** Every row of a scratch table as JSON, without the columns the migration adds. */
const oldColumnsOf = (table, added) =>
  prisma.$queryRawUnsafe(
    `SELECT to_jsonb(t) - $1::text[] AS "row" FROM "${scratch}"."${table}" t ORDER BY t."id"`,
    added,
  );

describe('the Prestige schema migration on a database that already has shows and ledger rows', () => {
  it('reads every show as regular and leaves every old value of every row as it was', async () => {
    const field = [];
    for (let i = 0; i < 2; i++) {
      const horse = await prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: `TestFixture-psm${i}-${TAG}`,
          sex: 'Mare',
          dateOfBirth: new Date('2020-01-01T00:00:00Z'),
          age: 6,
        }),
      });
      horseIds.push(horse.id);
      field.push({ horseId: horse.id, ownerId: `owner${i}`, placement: i + 1 });
    }
    for (const status of ['completed', 'open']) {
      const show = await prisma.show.create({
        data: {
          name: `TestFixture-psm-${status}-${TAG}`,
          discipline: 'Dressage',
          levelMin: 1,
          levelMax: 1,
          entryFee: 0,
          prize: 0,
          runDate: new Date('2026-12-20T12:00:00Z'),
          status,
        },
      });
      showIds.push(show.id);
      if (status === 'completed') {
        await prisma.$transaction(async tx => {
          for (const { horseId } of field) {
            await recordHorsePrestigeTx(tx, { show, field, horseId, settledAt: new Date('2026-12-20T13:00:00Z') });
          }
        });
      }
    }

    // The shape before the migration: the real tables' columns, less the new ones.
    await q(`CREATE SCHEMA "${scratch}"`);
    for (const [table, key, ids, added] of [
      ['horses', 'id', horseIds, []],
      ['shows', 'id', showIds, newShowColumns],
      ['horse_prestige_events', 'horseId', horseIds, newLedgerColumns],
    ]) {
      await q(`CREATE TABLE "${scratch}"."${table}" (LIKE "public"."${table}" INCLUDING DEFAULTS)`);
      await q(
        `INSERT INTO "${scratch}"."${table}" SELECT * FROM "public"."${table}" WHERE "${key}" IN (${ids.join(',')})`,
      );
      await q(`ALTER TABLE "${scratch}"."${table}" ADD PRIMARY KEY ("id")`);
      for (const column of added) {
        await q(`ALTER TABLE "${scratch}"."${table}" DROP COLUMN "${column}"`);
      }
    }

    const snapshot = async () => ({
      horses: await oldColumnsOf('horses', []),
      shows: await oldColumnsOf('shows', newShowColumns),
      ledger: await oldColumnsOf('horse_prestige_events', newLedgerColumns),
    });
    const before = await snapshot();
    expect([before.horses.length, before.shows.length, before.ledger.length]).toEqual([2, 2, 2]);

    await prisma.$transaction(async tx => {
      await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${scratch}", public`);
      for (const statement of migrationStatements) {
        await tx.$executeRawUnsafe(statement);
      }
    });

    expect(await snapshot()).toEqual(before);
    expect(
      await prisma.$queryRawUnsafe(
        `SELECT "prestigeEventClass", "prestigeOccurrenceKey" FROM "${scratch}"."shows" ORDER BY "id"`,
      ),
    ).toEqual(showIds.map(() => ({ prestigeEventClass: 'regular', prestigeOccurrenceKey: null })));
    expect(
      await prisma.$queryRawUnsafe(
        `SELECT "runOwnerId", "runOwnerClubIds", "ranAt", "prestigeOccurrenceKey" FROM "${scratch}"."horse_prestige_events" ORDER BY "id"`,
      ),
    ).toEqual(
      horseIds.map(() => ({ runOwnerId: null, runOwnerClubIds: null, ranAt: null, prestigeOccurrenceKey: null })),
    );
    const [{ made }] = await prisma.$queryRawUnsafe(
      `SELECT (SELECT COUNT(*) FROM "${scratch}"."horse_prestige_ranks")::int
            + (SELECT COUNT(*) FROM "${scratch}"."horse_prestige_awards")::int AS "made"`,
    );
    expect(made).toBe(0);
  }, 60000);
});
