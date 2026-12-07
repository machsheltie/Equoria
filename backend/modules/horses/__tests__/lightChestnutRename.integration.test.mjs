/**
 * Horses stored as "Light Yellow Chestnut" become "Light Chestnut" (Equoria-mg8dm).
 *
 * Owner ruling 2026-12-07: "Light yellow chestnut needs to be renamed game-wide as
 * light chestnut." A name change only. New horses get the new name from
 * familyShadeNames; horses already stored with the old name are renamed by the
 * data migration 20261207220000_light_chestnut_coat_name.
 *
 * The migration runs here from its own file inside a transaction that is rolled
 * back, so no row outside this test's fixtures is changed.
 *
 * Real DB, no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATION = resolve(
  HERE,
  '../../../../packages/database/prisma/migrations/20261207220000_light_chestnut_coat_name/migration.sql',
);
const TAG = `TestFixture-mg8dm-${randomBytes(4).toString('hex')}`;

class Rollback extends Error {}

describe('stored Light Yellow Chestnut horses are renamed Light Chestnut (migration)', () => {
  it('renames only the exact old name in every phenotype name key, keeps the rest, and is idempotent', async () => {
    const sql = readFileSync(MIGRATION, 'utf8');
    let seen;

    await expect(
      prisma.$transaction(
        async tx => {
          const make = async (label, phenotype) =>
            tx.horse.create({
              data: await testHorseData(tx, { name: `${TAG}-${label}`, sex: 'Mare', phenotype }),
              select: { id: true },
            });
          await make('old', {
            colorName: 'Light Yellow Chestnut',
            shade: 'standard',
            faceMarking: 'star',
            legMarkings: { frontLeft: 'sock' },
          });
          await make('underlying', {
            colorName: 'Light Yellow Chestnut',
            underlyingColorName: 'Light Yellow Chestnut',
            baseColorName: 'Light Yellow Chestnut',
            shade: 'standard',
          });
          await make('golden', { colorName: 'Golden Chestnut', shade: 'standard' });
          await make('alreadyNew', { colorName: 'Light Chestnut', shade: 'standard' });

          await tx.$executeRawUnsafe(sql);
          const read = async () =>
            Object.fromEntries(
              (
                await tx.horse.findMany({
                  where: { name: { startsWith: TAG } },
                  select: { name: true, phenotype: true },
                })
              ).map(h => [h.name.slice(TAG.length + 1), h.phenotype]),
            );
          const first = await read();
          await tx.$executeRawUnsafe(sql);
          seen = { first, second: await read() };
          throw new Rollback('roll back the rename and the fixtures');
        },
        { timeout: 60000 },
      ),
    ).rejects.toBeInstanceOf(Rollback);

    expect(seen.first).toEqual({
      old: {
        colorName: 'Light Chestnut',
        shade: 'standard',
        faceMarking: 'star',
        legMarkings: { frontLeft: 'sock' },
      },
      underlying: {
        colorName: 'Light Chestnut',
        underlyingColorName: 'Light Chestnut',
        baseColorName: 'Light Chestnut',
        shade: 'standard',
      },
      golden: { colorName: 'Golden Chestnut', shade: 'standard' },
      alreadyNew: { colorName: 'Light Chestnut', shade: 'standard' },
    });
    expect(seen.second).toEqual(seen.first);
    // Rolled back: none of the fixtures exist.
    await expect(prisma.horse.count({ where: { name: { startsWith: TAG } } })).resolves.toBe(0);
  }, 90000);
});
