/**
 * Horse.phenotype.shade is the sole stored shade; the standalone Horse.shade
 * column is retired (Equoria-u7xr5.3, owner ruling 2026-12-03 #2,
 * .claude/rules/genetics-coat-color.md section 5).
 *
 * 1. The migration 20261208100000_retire_horse_shade_column copies a usable
 *    standalone shade into phenotype.shade only where the phenotype has no
 *    usable shade of its own. Where both exist the phenotype's shade wins.
 *    Every other phenotype property is kept, the coat name and the portrait
 *    do not change, and then the column is dropped.
 *    The migration runs here from its own file inside a transaction that is
 *    rolled back. The transaction first puts the column back if the test
 *    database has already dropped it, so this file proves the same thing
 *    before and after the migration is applied, and the rollback leaves the
 *    table exactly as it was.
 * 2. createHorse never writes a standalone shade.
 *
 * Real DB, no mocks.
 *
 * Game-wide suite lock exclusive: the file alters the horses table inside its
 * transaction (it puts the column back, then the migration drops it). A
 * table-level lock beside another file queues behind that file's held row
 * lock and holds up its next write to the table.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createHorse } from '../services/horseCreation.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATION = resolve(
  HERE,
  '../../../../packages/database/prisma/migrations/20261208100000_retire_horse_shade_column/migration.sql',
);
const TAG = `TestFixture-u7xr53-${randomBytes(4).toString('hex')}`;

class Rollback extends Error {}

const standaloneColumnCount = async client =>
  Number(
    (
      await client.$queryRaw`
        SELECT count(*)::int AS n FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'horses' AND column_name = 'shade'
      `
    )[0].n,
  );

/**
 * Each fixture: the phenotype as stored (jsonb text; null is SQL NULL), the
 * standalone shade, and the phenotype expected after the migration.
 */
const cases = {
  // Both exist: the phenotype's shade wins and is never overwritten.
  bothConflict: {
    phenotype: { colorName: 'Bay', shade: 'light', faceMarking: 'star' },
    standalone: 'dark',
    expected: { colorName: 'Bay', shade: 'light', faceMarking: 'star' },
  },
  // 'standard' is a real phenotype shade (the engine's default): it wins too.
  standardWins: {
    phenotype: { colorName: 'Bay', shade: 'standard' },
    standalone: 'dark',
    expected: { colorName: 'Bay', shade: 'standard' },
  },
  // The shade is only in the column: it is copied, every other property kept.
  standaloneOnly: {
    phenotype: { colorName: 'Bay', faceMarking: 'star', legMarkings: { frontLeft: 'sock' } },
    standalone: 'dark',
    expected: { colorName: 'Bay', faceMarking: 'star', legMarkings: { frontLeft: 'sock' }, shade: 'dark' },
  },
  // The old seed shape: a phenotype without a shade, the shade in the column.
  legacySeedShape: {
    phenotype: { colorName: 'Smoky Black Tobiano', markings: { face: 'Blaze', legs: ['Sock', 'Stocking'] } },
    standalone: 'Dark',
    expected: {
      colorName: 'Smoky Black Tobiano',
      markings: { face: 'Blaze', legs: ['Sock', 'Stocking'] },
      shade: 'Dark',
    },
  },
  // A blank or non-string phenotype shade is no shade: the column's is copied.
  blankPhenotypeShade: {
    phenotype: { colorName: 'Chestnut', shade: '   ' },
    standalone: 'flaxen',
    expected: { colorName: 'Chestnut', shade: 'flaxen' },
  },
  nonStringPhenotypeShade: {
    phenotype: { colorName: 'Chestnut', shade: 7 },
    standalone: 'flaxen',
    expected: { colorName: 'Chestnut', shade: 'flaxen' },
  },
  emptyPhenotype: {
    phenotype: {},
    standalone: 'dark',
    expected: { shade: 'dark' },
  },
  // No phenotype at all, or one no reader can use: the shade is the only thing to keep.
  sqlNullPhenotype: {
    phenotypeText: null,
    standalone: 'Dark',
    expected: { shade: 'Dark' },
  },
  jsonNullPhenotype: {
    phenotypeText: 'null',
    standalone: 'Golden',
    expected: { shade: 'Golden' },
  },
  arrayPhenotype: {
    phenotype: ['Bay'],
    standalone: 'Light',
    expected: { shade: 'Light' },
  },
  // Nothing usable in the column: the phenotype is left exactly as it was.
  blankStandalone: {
    phenotype: { colorName: 'Bay' },
    standalone: '   ',
    expected: { colorName: 'Bay' },
  },
  noStandalone: {
    phenotype: { colorName: 'Bay', shade: 'dark' },
    standalone: null,
    expected: { colorName: 'Bay', shade: 'dark' },
  },
  nullPhenotypeNoStandalone: {
    phenotypeText: null,
    standalone: null,
    expected: null,
  },
};

const phenotypeTextOf = spec =>
  Object.hasOwn(spec, 'phenotypeText') ? spec.phenotypeText : JSON.stringify(spec.phenotype);

describe('Equoria-u7xr5.3: the standalone shade column is retired (migration)', () => {
  it('copies a shade found only in the column into the phenotype, keeps every phenotype shade, coat name and portrait, then drops the column', async () => {
    const statements = readFileSync(MIGRATION, 'utf8')
      .replace(/^\s*--.*$/gm, '')
      .split(';')
      .map(statement => statement.trim())
      .filter(Boolean);
    const columnBefore = await standaloneColumnCount(prisma);
    let seen;

    await expect(
      prisma.$transaction(
        async tx => {
          await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '20s'");
          // The column is put back first if this database has already run the migration.
          await tx.$executeRawUnsafe('ALTER TABLE "horses" ADD COLUMN IF NOT EXISTS "shade" TEXT');

          const ids = {};
          for (const [label, spec] of Object.entries(cases)) {
            const { id } = await tx.horse.create({
              data: await testHorseData(tx, {
                name: `${TAG}-${label}`,
                sex: 'Mare',
                imageUrl: `/images/u7xr53/${label}.png`,
              }),
              select: { id: true },
            });
            await tx.$executeRawUnsafe(
              'UPDATE "horses" SET "phenotype" = $1::jsonb, "shade" = $2 WHERE "id" = $3',
              phenotypeTextOf(spec),
              spec.standalone,
              id,
            );
            ids[label] = id;
          }

          const read = async () =>
            Object.fromEntries(
              (
                await tx.$queryRawUnsafe(
                  'SELECT "id", "phenotype", "imageUrl" FROM "horses" WHERE "id" = ANY($1::int[])',
                  Object.values(ids),
                )
              ).map(row => [Object.keys(ids).find(label => ids[label] === row.id), row]),
            );
          const before = await read();

          for (const statement of statements) {
            await tx.$executeRawUnsafe(statement);
          }

          seen = { before, after: await read(), columnAfter: await standaloneColumnCount(tx) };
          throw new Rollback('roll back the migration and the fixtures');
        },
        { timeout: 60000, maxWait: 30000 },
      ),
    ).rejects.toBeInstanceOf(Rollback);

    // The column is gone once the migration has run.
    expect(seen.columnAfter).toBe(0);

    for (const [label, spec] of Object.entries(cases)) {
      expect({ label, phenotype: seen.after[label].phenotype }).toEqual({ label, phenotype: spec.expected });
      // Coat name and portrait are stable.
      const colorNameOf = phenotype =>
        phenotype !== null && typeof phenotype === 'object' && !Array.isArray(phenotype)
          ? (phenotype.colorName ?? null)
          : null;
      expect({ label, colorName: colorNameOf(seen.after[label].phenotype) }).toEqual({
        label,
        colorName: colorNameOf(seen.before[label].phenotype),
      });
      expect(seen.after[label].imageUrl).toBe(seen.before[label].imageUrl);
    }

    // Rolled back: the table is as it was and none of the fixtures exist.
    await expect(standaloneColumnCount(prisma)).resolves.toBe(columnBefore);
    await expect(prisma.horse.count({ where: { name: { startsWith: TAG } } })).resolves.toBe(0);
  }, 120000);
});

describe('Equoria-u7xr5.3: createHorse writes no standalone shade', () => {
  let breed;
  const createdIds = [];

  beforeAll(async () => {
    breed = await prisma.breed.findFirst({ where: { name: 'Thoroughbred' }, select: { id: true } });
    if (!breed) {
      throw new Error('Seeded breed "Thoroughbred" is missing; run npm run seed:breeds.');
    }
  });

  afterAll(async () => {
    if (createdIds.length > 0) {
      await prisma.horse.deleteMany({ where: { id: { in: createdIds } } });
    }
  });

  it('a caller-passed shade is not stored; the phenotype keeps its own shade', async () => {
    const horse = await createHorse({
      name: `${TAG}-created`,
      age: 3,
      sex: 'Mare',
      breedId: breed.id,
      dateOfBirth: gameCalendarDate(new Date(), -3 * 365),
      colorGenotype: { E_Extension: 'E/e', A_Agouti: 'A/a' },
      phenotype: { colorName: 'Bay', shade: 'dark' },
      shade: 'light',
    });
    createdIds.push(horse.id);

    // to_jsonb reads the row whether or not the column still exists.
    const [row] = await prisma.$queryRaw`
      SELECT to_jsonb(h) -> 'shade' AS "columnShade", h.phenotype
      FROM horses h WHERE h.id = ${horse.id}
    `;
    expect(row.columnShade).toBeNull();
    expect(row.phenotype).toEqual({ colorName: 'Bay', shade: 'dark' });
  });
});
// throwaway: run by name for Equoria-lvdh1
