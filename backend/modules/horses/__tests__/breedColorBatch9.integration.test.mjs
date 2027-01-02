/**
 * Breed color batch 9 against the real database (Equoria-2b6fq: Breton horse, Bosnian Mountain Horse, Boulonnais, Burguete
 * horse; the steps batch 7 held back).
 *
 * The four rows equal their seed files, and the data-only migration 20261223170000_breed_color_batch_9 turns the four
 * prior rows into what it wrote, twice over, without touching another row. Both contracts are typed here, never derived
 * from today's seed.
 *
 * Rulings: Q-DESK-682 B (one small step, receiving colors included), Q-DESK-692 A (fewer Bosnian chestnuts), Q-DESK-760
 * (no pure-breed evidence for a black Burguete). Real database (equoria_test or a private lane), real SQL, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261223170000_breed_color_batch_9/migration.sql',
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
const pairs = ['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A', 'A+/a'];
const agouti = weights =>
  Object.fromEntries(pairs.map((pair, i) => [pair, weights[i]]).filter(([, weight]) => weight !== null));
const bayMean = value => ({ bayBlackDistribution: { value, status: 'derived' } });
const agoutiWithoutBlack = ['A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/a', 'A+/A', 'A+/At'];

// Old contract, only the keys this batch changes: what each row held before the migration.
const old = {
  'Breton horse': { alleleWeights: { E_Extension: extension(0.58, 0.2987, 0.1213), Rn_Roan: roan(0.75, 0.25) } },
  'Bosnian Mountain Horse': {
    alleleWeights: {
      E_Extension: extension(0.1, 0.5082, 0.3918),
      A_Agouti: agouti([0.386, 0.3125, 0.139, 0.0702, 0.0088, 0.0789, 0.0014, 0.0032]),
    },
    appearanceTendencyMeans: bayMean(545),
  },
  Boulonnais: {
    alleleWeights: {
      E_Extension: extension(0.35, 0.3714, 0.2786),
      A_Agouti: agouti([0.5153, 0.2559, 0.1024, 0.0517, 0.0065, 0.0646, 0.001, 0.0026]),
    },
    appearanceTendencyMeans: bayMean(549),
  },
  'Burguete horse': {
    allowedAlleles: { A_Agouti: ['a/a', ...agoutiWithoutBlack] },
    alleleWeights: { A_Agouti: agouti([0.1, 0.4009, 0.2495, 0.126, 0.0157, 0.1013, 0.0025, 0.0041]) },
    appearanceTendencyMeans: bayMean(535),
  },
};

// New contract.
const approved = {
  'Breton horse': { alleleWeights: { E_Extension: extension(0.625, 0.2667, 0.1083), Rn_Roan: roan(0.775, 0.225) } },
  'Bosnian Mountain Horse': {
    alleleWeights: {
      E_Extension: extension(0.05, 0.5364, 0.4136),
      A_Agouti: agouti([0.4, 0.3054, 0.1358, 0.0686, 0.0086, 0.0771, 0.0014, 0.0031]),
    },
    appearanceTendencyMeans: bayMean(546),
  },
  Boulonnais: {
    alleleWeights: {
      E_Extension: extension(0.4, 0.3428, 0.2572),
      A_Agouti: agouti([0.475, 0.2772, 0.1109, 0.056, 0.007, 0.07, 0.0011, 0.0028]),
    },
    appearanceTendencyMeans: bayMean(548),
  },
  'Burguete horse': {
    allowedAlleles: { A_Agouti: agoutiWithoutBlack },
    alleleWeights: { A_Agouti: agouti([null, 0.4454, 0.2772, 0.14, 0.0175, 0.1125, 0.0028, 0.0046]) },
    appearanceTendencyMeans: bayMean(531),
  },
};

const breeds = Object.keys(old);
const seeds = Object.fromEntries(breeds.map(breed => [breed, readBreed(breed)]));
const copyOf = value => JSON.parse(JSON.stringify(value));

// Equoria-wwrai (owner ruling Q-DESK-682 B; it authorises changing this test). Old contract: this migration leaves today's
// seed file. New contract: batch 10 moved the Breton keys below again, so this one still ends at the values recorded here,
// and breedColorBatch10.integration.test.mjs takes them on to the seed.
// Equoria-dklvd.2 (owner ruling Q-DESK-1327, which authorises changing this test). 20270103195200_rare_chestnut_and_black moved the
// Burguete Agouti keys again (rare black); foalColorsSoldMigrations.integration.test.mjs takes them on to the seed. Its
// mean did not move.
const movedAgain = {
  'Breton horse': { alleleWeights: approved['Breton horse'].alleleWeights },
  'Burguete horse': {
    allowedAlleles: approved['Burguete horse'].allowedAlleles,
    alleleWeights: approved['Burguete horse'].alleleWeights,
  },
};
const replayed = breed => {
  const profile = copyOf(seeds[breed].profile);
  for (const [section, entries] of Object.entries(movedAgain[breed] ?? {})) {
    Object.assign(profile[section], copyOf(entries));
  }
  return profile;
};

function priorProfile(breed) {
  const previous = replayed(breed);
  for (const [section, entries] of Object.entries(old[breed])) {
    Object.assign(previous[section], copyOf(entries));
  }
  return previous;
}

const inOrder = rows => [...rows].sort((a, b) => a.id - b.id);

describe('breed color batch 9 in the real database', () => {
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

  it.each(breeds)('%s: the database row is the seed file, with the approved values no later batch moved', breed => {
    const row = rows.find(({ name }) => name === breed);
    expect(row).toBeDefined();
    expect(row.breedGeneticProfile).toEqual(seeds[breed].profile);
    expect(row.defaultTrait).toBe(seeds[breed].defaultTrait);
    for (const [section, entries] of Object.entries(approved[breed])) {
      for (const [key, value] of Object.entries(entries)) {
        if (!movedAgain[breed]?.[section]?.[key]) {
          expect([section, key, row.breedGeneticProfile[section][key]]).toEqual([section, key, value]);
        }
      }
    }
  });

  it('turns the four old rows into what it wrote, changes nothing on a second run, and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      const stored = [
        ...breeds.map(breed => [breed, priorProfile(breed)]),
        ['Another Breed', priorProfile('Burguete horse')],
      ];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: replayed(name) })),
        { id: breeds.length, name: 'Another Breed', breedGeneticProfile: priorProfile('Burguete horse') },
      ];
      for (const changed of [breeds.length, 0]) {
        expect(await tx.$executeRawUnsafe(statements[0])).toBe(changed);
        const written = inOrder(await tx.$queryRaw`SELECT * FROM "breeds"`);
        expect(written).toEqual(wanted);
        for (const [id, breed] of breeds.entries()) {
          expect([breed, written[id].breedGeneticProfile]).toEqual([
            breed,
            expect.objectContaining(
              Object.fromEntries(
                Object.entries(approved[breed]).map(([section, entries]) => [
                  section,
                  expect.objectContaining(entries),
                ]),
              ),
            ),
          ]);
        }
      }
    });
  }, 60000);

  it('leaves rows without a profile untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (1, 'Boulonnais', NULL), (2, 'Boulonnais', 'null'::jsonb), (3, 'Boulonnais', '[]'::jsonb), (4, 'Boulonnais', '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });
});
