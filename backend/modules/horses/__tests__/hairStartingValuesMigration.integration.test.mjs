/**
 * The migration that gives the researched breeds their hair starting values, against the real database
 * (Equoria-8xxnf.16.1; owner rulings Q-DESK-643 and Q-DESK-760).
 *
 * Runs 20261223210000_breed_hair_starting_values from its own file, twice, over the real breed rows with the value taken
 * out again (the old contract: no breed carried one), inside transactions that are rolled back. The values themselves are
 * typed in appearanceHairBreedPriors.test.mjs. Real database, no mocks.
 *
 * Equoria-8xxnf.16.2: old contract, this migration alone turned its 22 rows into their seeds. New contract, the later
 * 20261226209000_breed_feather_starting_values adds feathering to three of those rows (Dales Pony, Shetland pony,
 * Auvergne), so it runs after this one before the rows are compared with the seeds.
 */
import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';

const memoryLimitBytes = 1.5 * 1024 * 1024 * 1024;
const migrationPath = fileURLToPath(
  new URL(
    '../../../../packages/database/prisma/migrations/20261223210000_breed_hair_starting_values/migration.sql',
    import.meta.url,
  ),
);
const featherMigrationPath = fileURLToPath(
  new URL(
    '../../../../packages/database/prisma/migrations/20261226209000_breed_feather_starting_values/migration.sql',
    import.meta.url,
  ),
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT, which the test's own transaction replaces; a prepared statement takes one command.
const statementsOfFile = path =>
  (existsSync(path) ? readFileSync(path, 'utf8') : 'SELECT 1;')
    .replace(/^--.*$/gm, '')
    .replace(/^(BEGIN|COMMIT);\r?$/gm, '')
    .split(/;\r?$/m)
    .map(statement => statement.trim())
    .filter(Boolean);
const statements = statementsOfFile(migrationPath);
const featherStatements = statementsOfFile(featherMigrationPath);

const breeds = [
  'Aegidienberger',
  'Akhal-Teke',
  'Andalusian',
  'Asturcón',
  'Auvergne',
  'Baise horse',
  'Barb horse',
  'Bardigiano',
  'Bhutia Horse',
  'Clydesdale',
  'Gypsy horse',
  'Friesian',
  'Dales Pony',
  'Shetland pony',
  'Exmoor pony',
  'Icelandic horse',
  'Haflinger',
  'Boulonnais',
  'Percheron',
  'Lusitano',
  'Menorquín horse',
  'Murgese',
];

class Rollback extends Error {}

/** Runs `work` in a transaction that is always rolled back, and returns what it returned. */
async function rolledBack(work) {
  let result;
  await expect(
    prisma.$transaction(
      async tx => {
        result = await work(tx);
        throw new Rollback('no changed row stays');
      },
      { timeout: 60000 },
    ),
  ).rejects.toBeInstanceOf(Rollback);
  return result;
}

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryLimitBytes);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('the hair starting value migration (Equoria-8xxnf.16.1)', () => {
  it('is one statement on the breed rows, and it names no horses row', () => {
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('UPDATE "breeds"');
    expect(statements[0]).not.toContain('"horses"');
  });

  it('the database rows are the seed files', async () => {
    const seeds = await loadBreedSourceRows();
    const rows = await prisma.breed.findMany({
      where: { name: { in: breeds } },
      select: { name: true, breedGeneticProfile: true },
    });
    expect(rows).toHaveLength(22);
    for (const { name, breedGeneticProfile } of rows) {
      expect([name, Object.keys(breedGeneticProfile.hairPriorScores ?? {}).length]).not.toEqual([name, 0]);
      expect([name, breedGeneticProfile]).toEqual([name, seeds.get(name).profile]);
    }
  });

  it('turns the 22 old rows into the seeds, changes nothing on a second run, and leaves every other row alone', async () => {
    const seeds = await loadBreedSourceRows();
    const { emptied, before, changed, after, changedAgain, featherChanged, others } = await rolledBack(async tx => {
      const planted = await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" =
        "breedGeneticProfile" - 'hairPriorScores' WHERE "name" = ANY(${breeds})`;
      const read = () =>
        tx.breed.findMany({
          where: { name: { in: breeds } },
          select: { name: true, breedGeneticProfile: true },
        });
      const otherRows = () =>
        tx.$queryRaw`SELECT "name", md5(b::text) AS row FROM "breeds" AS b WHERE NOT ("name" = ANY(${breeds})) ORDER BY "id"`;
      const oldRows = await read();
      const oldOthers = await otherRows();
      const first = await tx.$executeRawUnsafe(statements[0]);
      const second = await tx.$executeRawUnsafe(statements[0]);
      const feathered = await tx.$executeRawUnsafe(featherStatements[0]);
      const newRows = await read();
      const newOthers = await otherRows();
      return {
        featherChanged: feathered,
        emptied: planted,
        before: oldRows,
        changed: first,
        after: newRows,
        changedAgain: second,
        others: [oldOthers, newOthers],
      };
    });
    expect(emptied).toBe(22);
    expect(before.filter(row => row.breedGeneticProfile.hairPriorScores !== undefined)).toEqual([]);
    expect(changed).toBe(22);
    expect(changedAgain).toBe(0);
    expect(featherChanged).toBe(3);
    expect(after).toHaveLength(22);
    for (const { name, breedGeneticProfile } of after) {
      expect([name, breedGeneticProfile]).toEqual([name, seeds.get(name).profile]);
    }
    expect(others[0].length).toBeGreaterThan(400);
    expect(others[0].map(({ name }) => name)).toContain('Thoroughbred');
    expect(others[1]).toEqual(others[0]);
  }, 60000);

  it('leaves rows without a profile object untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (1, 'Percheron', NULL), (2, 'Percheron', 'null'::jsonb),
        (3, 'Percheron', '[]'::jsonb), (4, 'Percheron', '"legacy"'::jsonb), (5, 'Percheron', '{}'::jsonb)`;
      // Only the last row, a real object, takes the value: the statement did run over these rows.
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(1);
    });
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
