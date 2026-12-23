/**
 * Breed color batch 7a against the real database (Equoria-r4itc Breton horse, Equoria-6rvlc Bosnian Mountain Horse,
 * Equoria-efu4n Boulonnais, Equoria-70csq Budyonny, Equoria-0x7zy Black Forest Horse).
 *
 * The five rows equal their seed files, and the data-only migration 20261223150000_breed_color_batch_7a turns the five
 * prior rows into those seeds, twice over, without touching another row or any horse. Both contracts are typed here,
 * never derived from today's seed.
 *
 * Rulings: Q-DESK-682 B (one small step, receiving colors included), Q-DESK-692 A (Bosnian Mountain Horse chestnut),
 * Q-DESK-760 (rabicano has no pure-breed evidence). Real database (equoria_test or a private lane), real SQL, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261223150000_breed_color_batch_7a/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^(BEGIN|COMMIT);$/gm, '')
  .split(/;$/m)
  .filter(statement => /UPDATE "breeds"|SELECT 1/.test(statement));

const extension = (ee, Ee, EE) => ({ 'e/e': ee, 'E/e': Ee, 'E/E': EE });
const agouti = weights =>
  Object.fromEntries(
    ['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A', 'A+/a'].map((pair, i) => [pair, weights[i]]),
  );
const values = (alleleWeights, rabicano, bayMean) => ({
  alleleWeights,
  booleanModifiersPrevalence: { rabicano },
  ...(bayMean ? { appearanceTendencyMeans: { bayBlackDistribution: { value: bayMean, status: 'derived' } } } : {}),
});

// Old contract, only the keys this batch changes: what each row held before the migration.
const old = {
  'Breton horse': values({ E_Extension: extension(0.55, 0.32, 0.13), Rn_Roan: { 'rn/rn': 0.7, 'Rn/rn': 0.3 } }, 0.1),
  'Bosnian Mountain Horse': values(
    {
      E_Extension: extension(0.15, 0.48, 0.37),
      A_Agouti: agouti([0.35, 0.3309, 0.1471, 0.0743, 0.0093, 0.0836, 0.0015, 0.0033]),
    },
    0.05,
    544,
  ),
  Boulonnais: values(
    {
      E_Extension: extension(0.3, 0.4, 0.3),
      A_Agouti: agouti([0.55, 0.2376, 0.095, 0.048, 0.006, 0.06, 0.001, 0.0024]),
    },
    0.05,
    550,
  ),
  Budyonny: values(
    {
      E_Extension: extension(0.55, 0.315, 0.135),
      A_Agouti: agouti([0.2223, 0.3696, 0.1971, 0.0996, 0.0124, 0.0933, 0.002, 0.0037]),
    },
    0.04,
    540,
  ),
  'Black Forest Horse': values({ E_Extension: extension(0.85, 0.12, 0.03) }, 0.03),
};

// New contract.
const approved = {
  'Breton horse': values(
    { E_Extension: extension(0.58, 0.2987, 0.1213), Rn_Roan: { 'rn/rn': 0.75, 'Rn/rn': 0.25 } },
    0,
  ),
  'Bosnian Mountain Horse': values(
    {
      E_Extension: extension(0.1, 0.5082, 0.3918),
      A_Agouti: agouti([0.386, 0.3125, 0.139, 0.0702, 0.0088, 0.0789, 0.0014, 0.0032]),
    },
    0,
    545,
  ),
  Boulonnais: values(
    {
      E_Extension: extension(0.35, 0.3714, 0.2786),
      A_Agouti: agouti([0.5153, 0.2559, 0.1024, 0.0517, 0.0065, 0.0646, 0.001, 0.0026]),
    },
    0,
    549,
  ),
  Budyonny: values(
    {
      E_Extension: extension(0.6, 0.28, 0.12),
      A_Agouti: agouti([0.125, 0.4158, 0.2218, 0.112, 0.014, 0.105, 0.0022, 0.0042]),
    },
    0,
    537,
  ),
  'Black Forest Horse': values({ E_Extension: extension(0.9, 0.08, 0.02) }, 0),
};

const breeds = Object.keys(old);
const seeds = Object.fromEntries(breeds.map(breed => [breed, readBreed(breed)]));
const copyOf = value => JSON.parse(JSON.stringify(value));

// Equoria-2b6fq (owner rulings Q-DESK-682 B, 692 A and 760; they authorise changing this test). Old contract: this migration
// leaves today's seed file. New contract: batch 9 moved the keys below again, so this one still ends at the values recorded
// here, and breedColorBatch9.integration.test.mjs takes them on to the seed.
const { alleleWeights: bretonThen } = approved['Breton horse'];
const { alleleWeights: bosnianThen, appearanceTendencyMeans: bosnianMean } = approved['Bosnian Mountain Horse'];
const { alleleWeights: boulonnaisThen, appearanceTendencyMeans: boulonnaisMean } = approved.Boulonnais;
const movedAgain = {
  'Breton horse': { alleleWeights: bretonThen },
  'Bosnian Mountain Horse': { alleleWeights: bosnianThen, appearanceTendencyMeans: bosnianMean },
  Boulonnais: { alleleWeights: boulonnaisThen, appearanceTendencyMeans: boulonnaisMean },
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

describe('breed color batch 7a in the real database', () => {
  const tag = randomBytes(4).toString('hex');
  const horseIds = [];
  const userIds = [];
  const cleanup = createCleanupTracker();
  let rows;

  beforeAll(async () => {
    rows = await prisma.breed.findMany({
      where: { name: { in: breeds } },
      select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
    });
  }, 60000);

  afterAll(async () => {
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
    await cleanup.run();
    await prisma.$disconnect();
  }, 60000);

  it('has one committed statement, and it names no horses row', () => {
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('UPDATE "breeds"');
    expect(statements[0]).not.toContain('"horses"');
  });

  it.each(breeds)('%s: the database row is the seed file, and the migration ended at the approved values', breed => {
    const row = rows.find(({ name }) => name === breed);
    expect(row).toBeDefined();
    expect(row.breedGeneticProfile).toEqual(seeds[breed].profile);
    expect(row.defaultTrait).toBe(seeds[breed].defaultTrait);
    for (const [section, entries] of Object.entries(approved[breed])) {
      for (const [key, value] of Object.entries(entries)) {
        expect([section, key, replayed(breed)[section][key]]).toEqual([section, key, value]);
      }
    }
  });

  it('turns the five old rows into what it wrote, changes nothing on a second run, and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      const stored = [
        ...breeds.map(breed => [breed, priorProfile(breed)]),
        ['Another Breed', priorProfile('Boulonnais')],
      ];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: replayed(name) })),
        { id: breeds.length, name: 'Another Breed', breedGeneticProfile: priorProfile('Boulonnais') },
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
        (1, 'Budyonny', NULL), (2, 'Budyonny', 'null'::jsonb), (3, 'Budyonny', '[]'::jsonb), (4, 'Budyonny', '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });

  it('leaves a living roan Breton alone when the migration changes its breed', async () => {
    const breton = rows.find(({ name }) => name === 'Breton horse');
    const owner = await prisma.user.create({
      data: {
        email: `batch7a-${tag}@test.invalid`,
        username: `batch7a${tag}`,
        password: 'irrelevant-hash',
        firstName: 'Batch',
        lastName: 'Seven',
        emailVerified: true,
      },
    });
    userIds.push(owner.id);
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        name: `Batch7a Roan ${tag}`,
        sex: 'Mare',
        age: 6,
        breedId: breton.id,
        userId: owner.id,
        colorGenotype: { ...generateGenotype(seeds['Breton horse'].profile), Rn_Roan: 'Rn/rn' },
      }),
    });
    horseIds.push(horse.id);
    await prisma.$transaction(async tx => {
      // The row goes back to its old value and the migration runs. It also takes back the Bosnian and Boulonnais rows, which
      // batch 9 moved again (Equoria-2b6fq), so three rows change. Every row is then set to its seed, as it began.
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = ${JSON.stringify(priorProfile('Breton horse'))}::jsonb WHERE "id" = ${breton.id}`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(3);
      expect(await tx.horse.findUnique({ where: { id: horse.id } })).toEqual(horse);
      const breed = await tx.breed.findUnique({ where: { id: breton.id } });
      expect(breed.breedGeneticProfile).toEqual(replayed('Breton horse'));
      for (const breedName of breeds) {
        await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = ${JSON.stringify(seeds[breedName].profile)}::jsonb WHERE "name" = ${breedName}`;
      }
    });
  }, 60000);
});
