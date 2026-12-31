/**
 * The migration that lowers Sabino 1 in two breeds and raises W20 in one, against the real database (Equoria-izb82,
 * Equoria-tm7x6).
 *
 * The two rows equal their seed files, and the data-only migration 20261223211000_quarter_horse_paint_sabino_and_paint_w20
 * turns the two prior rows into those seeds, twice over, without touching another row or another key. Both contracts are
 * typed here, never derived from today's seed.
 *
 * Rulings: Q-DESK-1040 C (Sabino 1 straight down to about 1 founder in 200), Q-DESK-1041 A (W20 one small step up). Splash
 * White is not part of either. Real database (equoria_test or a private lane), real SQL, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const memoryLimitBytes = 1.5 * 1024 * 1024 * 1024;
const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261223211000_quarter_horse_paint_sabino_and_paint_w20/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^--.*$/gm, '')
  .replace(/^(BEGIN|COMMIT);$/gm, '')
  .split(/;$/m)
  .map(statement => statement.trim())
  .filter(Boolean);

const sabino = (none, carrier) => ({ 'n/n': none, 'SB1/n': carrier });
const paintWhite = (none, w20) => ({ 'w/w': none, 'W10/w': 0.004, 'W22/w': 0.005, 'W20/w': w20 });

// Old contract, only the keys this migration changes: what each row held before it.
const old = {
  'American Quarter Horse': { SB1_Sabino1: sabino(0.93, 0.07) },
  'American Paint Horse': { SB1_Sabino1: sabino(0.7, 0.3), W_DominantWhite: paintWhite(0.987, 0.004) },
};
// New contract, and the neighbours that must not move.
const approved = {
  'American Quarter Horse': {
    SB1_Sabino1: sabino(0.995, 0.005),
    W_DominantWhite: { 'w/w': 0.987, 'W10/w': 0.005, 'W22/w': 0.005, 'W20/w': 0.003 },
    SW_SplashWhite: { 'n/n': 0.955, 'SW1/n': 0.03, 'SW2/n': 0.005, 'SW3/n': 0.005, 'SW6/n': 0.005 },
  },
  'American Paint Horse': {
    SB1_Sabino1: sabino(0.995, 0.005),
    W_DominantWhite: paintWhite(0.941, 0.05),
    SW_SplashWhite: { 'n/n': 0.835, 'SW1/n': 0.1, 'SW2/n': 0.05, 'SW3/n': 0.005, 'SW5/n': 0.005, 'SW6/n': 0.005 },
  },
};

const breeds = Object.keys(old);
const seeds = Object.fromEntries(breeds.map(breed => [breed, readBreed(breed)]));

function priorProfile(breed) {
  const previous = JSON.parse(JSON.stringify(seeds[breed].profile));
  Object.assign(previous.alleleWeights, old[breed]);
  return previous;
}

const inOrder = rows => [...rows].sort((a, b) => a.id - b.id);

describe('the Sabino 1 and W20 migration in the real database', () => {
  let rows;

  beforeAll(async () => {
    rows = await prisma.breed.findMany({
      where: { name: { in: breeds } },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
    });
  }, 60000);

  afterEach(() => {
    expect(process.memoryUsage().rss).toBeLessThan(memoryLimitBytes);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('is one statement on the breed rows, and it names no horses row', () => {
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('UPDATE "breeds"');
    expect(statements[0]).not.toContain('"horses"');
  });

  it.each(breeds)('%s: the database row is the seed file, with the approved weights and splash unchanged', breed => {
    const row = rows.find(({ name }) => name === breed);
    expect(row).toBeDefined();
    expect(row.breedGeneticProfile).toEqual(seeds[breed].profile);
    expect(row.defaultTrait).toBe(seeds[breed].defaultTrait);
    for (const [gene, weights] of Object.entries(approved[breed])) {
      expect([gene, row.breedGeneticProfile.alleleWeights[gene]]).toEqual([gene, weights]);
    }
  });

  it('turns the two old rows into the seeds, changes nothing on a second run, and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      const other = priorProfile('American Paint Horse');
      const stored = [...breeds.map(breed => [breed, priorProfile(breed)]), ['Another Breed', other]];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: seeds[name].profile })),
        { id: breeds.length, name: 'Another Breed', breedGeneticProfile: other },
      ];
      for (const changed of [breeds.length, 0]) {
        expect(await tx.$executeRawUnsafe(statements[0])).toBe(changed);
        expect(inOrder(await tx.$queryRaw`SELECT * FROM "breeds"`)).toEqual(wanted);
      }
    });
  }, 60000);

  it('leaves rows without gene weights untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (1, 'American Paint Horse', NULL),
        (2, 'American Paint Horse', 'null'::jsonb), (3, 'American Paint Horse', '[]'::jsonb),
        (4, 'American Paint Horse', '"legacy"'::jsonb), (5, 'American Paint Horse', '{}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
