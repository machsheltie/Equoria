/**
 * The migration that gives sixteen researched breeds their leg-feather starting value, against the real database
 * (Equoria-8xxnf.16.2; owner rulings Q-DESK-760, Q-DESK-1134 A and Q-DESK-1142 A).
 *
 * Runs 20261226209000_breed_feather_starting_values from its own file, twice, over every real breed row with the
 * feathering value taken out of the sixteen again, inside transactions that are rolled back. The change MERGES: it adds
 * one key and keeps every mane and tail value already there. The values themselves are typed in
 * appearanceHairBreedPriors.test.mjs. Real database, no mocks.
 */
import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { loadBreedSourceRows } from '../../../seed/syncBreedGeneticProfiles.mjs';

const memoryLimitBytes = 1.5 * 1024 * 1024 * 1024;
const migrationPath = fileURLToPath(
  new URL(
    '../../../../packages/database/prisma/migrations/20261226209000_breed_feather_starting_values/migration.sql',
    import.meta.url,
  ),
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT, which the test's own transaction replaces; a prepared statement takes one command.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^--.*$/gm, '')
  .replace(/^(BEGIN|COMMIT);\r?$/gm, '')
  .split(/;\r?$/m)
  .map(statement => statement.trim())
  .filter(Boolean);

const breeds = [
  'Dales Pony',
  'Fell pony',
  'Shetland pony',
  'Newfoundland pony',
  'Auvergne',
  'Criollo',
  'Hispano-Bretón',
  'Barraquand horse',
  'Shire horse',
  'Highland pony',
  'Belgian Draft',
  'Jutland horse',
  'Schleswig Coldblood',
  'Coldblood Trotter',
  'Dolehest',
  'Poitevin',
];
// These three held mane or tail values before; the other thirteen held no hair values at all.
const breedsWithOlderValues = ['Auvergne', 'Dales Pony', 'Shetland pony'];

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

/**
 * Every breed row, in the database's own canonical text: the columns other than the profile, the profile keys other than
 * the hair values, and the hair values other than feathering.
 */
const snapshot = tx => tx.$queryRaw`
  SELECT "name",
    md5((to_jsonb(b) - 'breedGeneticProfile')::text) AS "columns",
    md5(("breedGeneticProfile" - 'hairPriorScores')::text) AS "otherKeys",
    (COALESCE("breedGeneticProfile" -> 'hairPriorScores', '{}'::jsonb) - 'feathering')::text AS "otherHair",
    ("breedGeneticProfile" -> 'hairPriorScores' -> 'feathering')::text AS "feathering",
    md5(b::text) AS "row"
  FROM "breeds" AS b ORDER BY "id"`;

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryLimitBytes);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('the feather starting value migration (Equoria-8xxnf.16.2)', () => {
  it('is one statement on the breed rows, and it names no horses row', () => {
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('UPDATE "breeds"');
    expect(sql).not.toContain('"horses"');
  });

  it('the database rows are the seed files', async () => {
    const seeds = await loadBreedSourceRows();
    const rows = await prisma.breed.findMany({
      where: { name: { in: breeds } },
      select: { name: true, breedGeneticProfile: true },
    });
    expect(rows).toHaveLength(16);
    for (const { name, breedGeneticProfile } of rows) {
      expect([name, breedGeneticProfile.hairPriorScores?.feathering]).toEqual([name, expect.any(Object)]);
      expect([name, breedGeneticProfile]).toEqual([name, seeds.get(name).profile]);
    }
  });

  it('adds only the feathering key to the 16 old rows, changes nothing else in any breed, and nothing on a second run', async () => {
    const seeds = await loadBreedSourceRows();
    const result = await rolledBack(async tx => {
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" =
        "breedGeneticProfile" #- '{hairPriorScores,feathering}' WHERE "name" = ANY(${breeds})`;
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = "breedGeneticProfile" - 'hairPriorScores'
        WHERE "name" = ANY(${breeds}) AND "breedGeneticProfile" -> 'hairPriorScores' = '{}'::jsonb`;
      const holding = await tx.$queryRaw`SELECT "name" FROM "breeds"
        WHERE "name" = ANY(${breeds}) AND "breedGeneticProfile" -> 'hairPriorScores' IS NOT NULL`;
      const before = await snapshot(tx);
      const changed = await tx.$executeRawUnsafe(statements[0]);
      const after = await snapshot(tx);
      const rows = await tx.breed.findMany({
        where: { name: { in: breeds } },
        select: { name: true, breedGeneticProfile: true },
      });
      const changedAgain = await tx.$executeRawUnsafe(statements[0]);
      const afterAgain = await snapshot(tx);
      return { holding, before, changed, after, rows, changedAgain, afterAgain };
    });

    expect(result.holding.map(row => row.name).sort()).toEqual(breedsWithOlderValues);
    expect(result.changed).toBe(16);
    expect(result.changedAgain).toBe(0);
    expect(result.afterAgain).toEqual(result.after);

    expect(result.before.length).toBeGreaterThan(400);
    expect(result.after.map(row => row.name)).toEqual(result.before.map(row => row.name));
    const beforeByName = new Map(result.before.map(row => [row.name, row]));
    for (const row of result.after) {
      const old = beforeByName.get(row.name);
      if (breeds.includes(row.name)) {
        expect([row.name, old.feathering]).toEqual([row.name, null]);
        expect([row.name, row.columns, row.otherKeys, row.otherHair]).toEqual([
          row.name,
          old.columns,
          old.otherKeys,
          old.otherHair,
        ]);
        expect([row.name, row.feathering]).toEqual([row.name, expect.any(String)]);
      } else {
        expect(row).toEqual(old);
      }
    }
    // Breeds that already had feathering are among the untouched rows.
    for (const name of ['Clydesdale', 'Friesian', 'Gypsy horse']) {
      expect([name, beforeByName.get(name).feathering]).toEqual([name, expect.any(String)]);
    }

    expect(result.rows).toHaveLength(16);
    for (const { name, breedGeneticProfile } of result.rows) {
      expect([name, breedGeneticProfile]).toEqual([name, seeds.get(name).profile]);
    }
  }, 60000);

  it('merges into the values a row already has, and leaves rows it cannot merge into untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (1, 'Fell pony', NULL), (2, 'Fell pony', 'null'::jsonb), (3, 'Fell pony', '[]'::jsonb),
        (4, 'Fell pony', '"legacy"'::jsonb), (5, 'Fell pony', '{"hairPriorScores": null}'::jsonb),
        (6, 'Fell pony', '{"hairPriorScores": []}'::jsonb), (7, 'Fell pony', '{}'::jsonb),
        (8, 'Fell pony', '{"other": 1, "hairPriorScores": {"maneLength": {"value": 1}}}'::jsonb),
        (9, 'Thoroughbred', '{}'::jsonb)`;
      const untouched = () => tx.$queryRaw`SELECT "id", "breedGeneticProfile"::text AS "profile"
        FROM "breeds" WHERE "id" NOT IN (7, 8) ORDER BY "id"`;
      const old = await untouched();
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(2);
      expect(await untouched()).toEqual(old);
      const [empty, holding] = await tx.$queryRaw`SELECT "breedGeneticProfile" AS "profile"
        FROM "breeds" WHERE "id" IN (7, 8) ORDER BY "id"`;
      expect(Object.keys(empty.profile.hairPriorScores)).toEqual(['feathering']);
      expect(holding.profile.other).toBe(1);
      expect(Object.keys(holding.profile.hairPriorScores).sort()).toEqual(['feathering', 'maneLength']);
      expect(holding.profile.hairPriorScores.maneLength).toEqual({ value: 1 });
    });
  });
});
