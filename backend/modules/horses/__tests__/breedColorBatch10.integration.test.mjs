/**
 * Breed color batch 10 against the real database (Equoria-wwrai: Breton horse, Bosnian Mountain Horse).
 *
 * The two rows equal their seed files, and the data-only migration 20261224110000_breed_color_batch_10 turns the two
 * prior rows into those seeds, twice over, without touching another row. Both contracts are typed here, never derived from
 * today's seed.
 *
 * Rulings: Q-DESK-682 B (one small step, receiving colors included); the orchestrator's decision of 2026-12-23 that the
 * Dun move is a half step. Real database (equoria_test or a private lane), real SQL, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261224110000_breed_color_batch_10/migration.sql',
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
const dun = ([first, second, third, fourth, fifth]) => ({
  'D/nd1': first,
  'D/nd2': second,
  'nd1/nd1': third,
  'nd1/nd2': fourth,
  'nd2/nd2': fifth,
});

// Old contract, only the keys this batch changes: what each row held before the migration.
const old = {
  'Breton horse': { E_Extension: extension(0.625, 0.2667, 0.1083), Rn_Roan: roan(0.775, 0.225) },
  'Bosnian Mountain Horse': { D_Dun: dun([0.02, 0.03, 0.098, 0.147, 0.705]) },
};

// New contract.
const approved = {
  'Breton horse': { E_Extension: extension(0.665, 0.2382, 0.0968), Rn_Roan: roan(0.8, 0.2) },
  'Bosnian Mountain Horse': { D_Dun: dun([0.03, 0.045, 0.0954, 0.1431, 0.6865]) },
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

describe('breed color batch 10 in the real database', () => {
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

  it('turns the two old rows into the seeds, changes nothing on a second run, and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      const stored = [
        ...breeds.map(breed => [breed, priorProfile(breed)]),
        ['Another Breed', priorProfile('Breton horse')],
      ];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: seeds[name].profile })),
        { id: breeds.length, name: 'Another Breed', breedGeneticProfile: priorProfile('Breton horse') },
      ];
      for (const changed of [breeds.length, 0]) {
        expect(await tx.$executeRawUnsafe(statements[0])).toBe(changed);
        expect(inOrder(await tx.$queryRaw`SELECT * FROM "breeds"`)).toEqual(wanted);
      }
    });
  }, 60000);

  it('leaves rows without a profile untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (1, 'Breton horse', NULL), (2, 'Breton horse', 'null'::jsonb), (3, 'Bosnian Mountain Horse', '[]'::jsonb), (4, 'Bosnian Mountain Horse', '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });
});
