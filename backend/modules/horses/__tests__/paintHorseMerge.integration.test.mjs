/**
 * Owner ruling q441 (2026-12-02): 'Paint Horse' duplicated 'American Paint Horse'
 * and is merged into it. The migration 20261202120000_merge_paint_horse_into_american_paint_horse
 * moves every horse on 'Paint Horse' to 'American Paint Horse' and then deletes the
 * 'Paint Horse' row; nothing else changes.
 *
 * The migration runs here from its own file inside a transaction that is rolled back.
 * The test database has already run it, so the transaction first puts a 'Paint Horse'
 * row back; the rollback removes that row and every fixture again.
 *
 * Real DB, no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATION = resolve(
  HERE,
  '../../../../packages/database/prisma/migrations/20261202120000_merge_paint_horse_into_american_paint_horse/migration.sql',
);
const TAG = `TestFixture-q441-${randomBytes(4).toString('hex')}`;

class Rollback extends Error {}

describe("q441: 'Paint Horse' merges into 'American Paint Horse'", () => {
  it('moves the horses, deletes the duplicate row, leaves other breeds alone, and is idempotent', async () => {
    // One statement per call: a prepared statement holds a single command.
    const statements = readFileSync(MIGRATION, 'utf8')
      .replace(/^s*--.*$/gm, '')
      .split(';')
      .map(statement => statement.trim())
      .filter(Boolean);
    const runMigration = async tx => {
      for (const statement of statements) {
        await tx.$executeRawUnsafe(statement);
      }
    };
    let seen;

    await expect(
      prisma.$transaction(
        async tx => {
          const keep = await tx.breed.findUnique({ where: { name: 'American Paint Horse' } });
          const other = await tx.breed.findUnique({ where: { name: 'Thoroughbred' } });
          if (!keep || !other) {
            throw new Error('needs the seeded American Paint Horse and Thoroughbred rows; refusing to skip.');
          }
          const gone =
            (await tx.breed.findUnique({ where: { name: 'Paint Horse' } })) ??
            (await tx.breed.create({ data: { name: 'Paint Horse', defaultTrait: 'Western Pleasure' } }));
          const make = async (label, breedId) =>
            tx.horse.create({
              data: await testHorseData(tx, {
                ...fixtureColor(),
                name: `${TAG}-${label}`,
                sex: 'Mare',
                dateOfBirth: gameCalendarDate(new Date(), -5 * 365),
                breedId,
              }),
              select: { id: true },
            });
          await make('paintA', gone.id);
          await make('paintB', gone.id);
          await make('american', keep.id);
          await make('thoroughbred', other.id);
          const breedCount = await tx.breed.count();

          const read = async () =>
            Object.fromEntries(
              (
                await tx.horse.findMany({
                  where: { name: { startsWith: TAG } },
                  select: { name: true, breedId: true },
                })
              ).map(h => [h.name.slice(TAG.length + 1), h.breedId]),
            );

          await runMigration(tx);
          const first = {
            horses: await read(),
            paintRow: await tx.breed.findUnique({ where: { name: 'Paint Horse' } }),
            keepRow: await tx.breed.findUnique({ where: { id: keep.id }, select: { name: true } }),
            breedCount: await tx.breed.count(),
          };
          await runMigration(tx);
          seen = {
            keepId: keep.id,
            otherId: other.id,
            breedCount,
            first,
            second: { horses: await read(), breedCount: await tx.breed.count() },
          };
          throw new Rollback('roll back the merge and the fixtures');
        },
        { timeout: 60000 },
      ),
    ).rejects.toBeInstanceOf(Rollback);

    expect(seen.first.horses).toEqual({
      paintA: seen.keepId,
      paintB: seen.keepId,
      american: seen.keepId,
      thoroughbred: seen.otherId,
    });
    expect(seen.first.paintRow).toBeNull();
    expect(seen.first.keepRow).toEqual({ name: 'American Paint Horse' });
    expect(seen.first.breedCount).toBe(seen.breedCount - 1);
    expect(seen.second).toEqual({ horses: seen.first.horses, breedCount: seen.first.breedCount });
    // Rolled back: none of the fixtures exist.
    await expect(prisma.horse.count({ where: { name: { startsWith: TAG } } })).resolves.toBe(0);
  }, 90000);
});
