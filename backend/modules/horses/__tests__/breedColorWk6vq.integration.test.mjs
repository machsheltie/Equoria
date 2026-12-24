/**
 * Breed color batch 11 against the real database (Equoria-wk6vq: Spanish Trotter, Senner, Standardbred).
 *
 * The three rows equal their seed files, and the data-only migration 20261224120000_breed_color_batch_11 turns the three
 * prior rows into those seeds, twice over, without touching another row. Both contracts are typed here, never derived from
 * today's seed.
 *
 * Rulings: Q-DESK-681 A (roan known from a few registered Trotters is very rare), Q-DESK-682 B (one small step, receiving
 * colors included), Q-DESK-1091 A (the Spanish Jennet keeps its sabino, so its row does not change). Real database
 * (equoria_test or a private lane), real SQL, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261224120000_breed_color_batch_11/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
// Every other statement is kept, whatever table it names, so an added one fails the count below.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^--.*$/gm, '')
  .replace(/^(BEGIN|COMMIT);$/gm, '')
  .split(/;$/m)
  .filter(statement => statement.trim());

const extension = (ee, Ee, EE) => ({ 'e/e': ee, 'E/e': Ee, 'E/E': EE });
const roan = (plain, carrier) => ({ 'rn/rn': plain, 'Rn/rn': carrier });
const gray = (plain, carrier) => ({ 'g/g': plain, 'G/g': carrier });

// Old contract, only the keys this batch changes: what each row held before the migration.
const old = {
  'Spanish Trotter': { Rn_Roan: roan(0.95, 0.05) },
  Senner: { G_Gray: gray(0.7, 0.3) },
  Standardbred: { E_Extension: extension(0.15, 0.45, 0.4) },
};

// New contract.
const approved = {
  'Spanish Trotter': { Rn_Roan: roan(0.995, 0.005) },
  Senner: { G_Gray: gray(0.75, 0.25) },
  Standardbred: { E_Extension: extension(0.1, 0.45, 0.45) },
};

const breeds = Object.keys(old);
const seeds = Object.fromEntries(breeds.map(breed => [breed, readBreed(breed)]));
const copyOf = value => JSON.parse(JSON.stringify(value));

function priorProfile(breed) {
  const previous = copyOf(seeds[breed].profile);
  Object.assign(previous.alleleWeights, copyOf(old[breed]));
  return previous;
}

const inOrder = rows => [...rows].sort((a, b) => a.id - b.id);

describe('breed color batch 11 in the real database', () => {
  let rows;

  beforeAll(async () => {
    rows = await prisma.breed.findMany({
      where: { name: { in: breeds } },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
    });
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('has one committed statement, and it names no horses row', () => {
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('UPDATE "breeds"');
    expect(statements[0]).not.toContain('"horses"');
  });

  it.each(breeds)('%s: the database row is the seed file, with the approved values', breed => {
    const row = rows.find(({ name }) => name === breed);
    expect(row).toBeDefined();
    expect(row.breedGeneticProfile).toEqual(seeds[breed].profile);
    expect(row.defaultTrait).toBe(seeds[breed].defaultTrait);
    for (const [key, value] of Object.entries(approved[breed])) {
      expect([key, row.breedGeneticProfile.alleleWeights[key]]).toEqual([key, value]);
    }
  });

  it('turns the three old rows into the seeds, changes nothing on a second run, and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      const stored = [...breeds.map(breed => [breed, priorProfile(breed)]), ['Another Breed', priorProfile('Senner')]];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: seeds[name].profile })),
        { id: breeds.length, name: 'Another Breed', breedGeneticProfile: priorProfile('Senner') },
      ];
      for (const changed of [breeds.length, 0]) {
        expect(await tx.$executeRawUnsafe(statements[0])).toBe(changed);
        expect(inOrder(await tx.$queryRaw`SELECT * FROM "breeds"`)).toEqual(wanted);
      }
    });
  }, 60000);

  it('Spanish Jennet: sabino does not move', async () => {
    const row = await prisma.breed.findFirst({
      where: { name: 'Spanish Jennet' },
      select: { breedGeneticProfile: true },
    });
    expect(row.breedGeneticProfile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.95, 'SB1/n': 0.05 });
  });

  it('leaves rows without a profile untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (1, 'Senner', NULL), (2, 'Senner', 'null'::jsonb), (3, 'Standardbred', '[]'::jsonb), (4, 'Spanish Trotter', '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });
});
