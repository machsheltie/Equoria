/**
 * Breed color batch 7b against the real database (Equoria-o6ofc Burguete horse, Equoria-dt6j5 Burmese Horse,
 * Equoria-0pjm9 Bhutia Horse).
 *
 * The three rows equal their seed files, and the data-only migration 20261223160000_breed_color_batch_7b turns the
 * three prior rows into those seeds, twice over, without touching another row or any horse. Both contracts are typed
 * here, never derived from today's seed.
 *
 * Rulings: Q-DESK-682 B (one small step, receiving colors included), Q-DESK-760 (no pure-breed evidence for rabicano,
 * nor for cream or roan in the Burmese Horse). Real database (equoria_test or a private lane), real SQL, no mocks.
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
  '../../../../packages/database/prisma/migrations/20261223160000_breed_color_batch_7b/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^(BEGIN|COMMIT);$/gm, '')
  .split(/;$/m)
  .filter(statement => /UPDATE "breeds"|SELECT 1/.test(statement));

const agouti = weights =>
  Object.fromEntries(
    ['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A', 'A+/a'].map((pair, i) => [pair, weights[i]]),
  );
const bayMean = value => ({ bayBlackDistribution: { value, status: 'derived' } });
const triple = (light, standard, dark) => ({ light, standard, dark });
const plainTriple = () => triple(0.3, 0.4, 0.3);

// The 17 cream and roan shade tables the Burmese Horse held before this batch.
const burmeseCreamAndRoanShades = {
  Palomino: { standard: 0.35, golden: 0.25, light: 0.15, dark: 0.12, chocolate: 0.08, isabella: 0.05 },
  Buckskin: { standard: 0.45, golden: 0.28, cream: 0.17, copper: 0.1 },
  'Red Roan': { light: 0.45, standard: 0.35, dark: 0.2 },
  'Blue Roan': { light: 0.4, standard: 0.4, dark: 0.2 },
  'Smoky Black': { standard: 1 },
  'Seal Buckskin': triple(0.333, 0.333, 0.333),
  'Palomino Roan': plainTriple(),
  Cremello: plainTriple(),
  'Smoky Cream': { standard: 0.5, dark: 0.5 },
  'Bay Roan': plainTriple(),
  'Buckskin Roan': plainTriple(),
  Perlino: plainTriple(),
  'Perlino Roan': plainTriple(),
  'Seal Brown Roan': plainTriple(),
  'Seal Perlino': plainTriple(),
  'Wild Buckskin': plainTriple(),
  'Wild Perlino': plainTriple(),
};

// Old contract, only the keys this batch changes: what each row held before the migration.
const old = {
  'Burguete horse': {
    alleleWeights: { A_Agouti: agouti([0.2, 0.3564, 0.2218, 0.112, 0.014, 0.09, 0.0022, 0.0036]) },
    appearanceTendencyMeans: bayMean(539),
    booleanModifiersPrevalence: { rabicano: 0.05 },
  },
  'Burmese Horse': {
    allowedAlleles: { Cr_Cream: ['n/n', 'n/Cr'], Rn_Roan: ['rn/rn', 'Rn/rn'] },
    alleleWeights: { Cr_Cream: { 'n/n': 0.94, 'n/Cr': 0.06 }, Rn_Roan: { 'rn/rn': 0.94, 'Rn/rn': 0.06 } },
    shadeBias: burmeseCreamAndRoanShades,
    booleanModifiersPrevalence: { rabicano: 0.05 },
  },
  'Bhutia Horse': {
    alleleWeights: { A_Agouti: agouti([0.25, 0.3564, 0.1901, 0.096, 0.012, 0.09, 0.0019, 0.0036]) },
    appearanceTendencyMeans: bayMean(541),
    booleanModifiersPrevalence: { rabicano: 0.04 },
  },
};

// New contract.
const approved = {
  'Burguete horse': {
    alleleWeights: { A_Agouti: agouti([0.1, 0.4009, 0.2495, 0.126, 0.0157, 0.1013, 0.0025, 0.0041]) },
    appearanceTendencyMeans: bayMean(535),
    booleanModifiersPrevalence: { rabicano: 0 },
  },
  'Burmese Horse': {
    allowedAlleles: { Cr_Cream: ['n/n'], Rn_Roan: ['rn/rn'] },
    alleleWeights: { Cr_Cream: { 'n/n': 1 }, Rn_Roan: { 'rn/rn': 1 } },
    booleanModifiersPrevalence: { rabicano: 0 },
  },
  'Bhutia Horse': {
    alleleWeights: { A_Agouti: agouti([0.2, 0.3802, 0.2028, 0.1024, 0.0128, 0.096, 0.002, 0.0038]) },
    appearanceTendencyMeans: bayMean(539),
    booleanModifiersPrevalence: { rabicano: 0 },
  },
};
const burmeseShadeTables = ['Bay', 'Black', 'Chestnut', 'Seal Brown'];

const breeds = Object.keys(old);
const seeds = Object.fromEntries(breeds.map(breed => [breed, readBreed(breed)]));
const copyOf = value => JSON.parse(JSON.stringify(value));

// Equoria-2b6fq (owner rulings Q-DESK-682 B, 692 A and 760; they authorise changing this test). Old contract: this migration
// leaves today's seed file. New contract: batch 9 moved the keys below again, so this one still ends at the values recorded
// here, and breedColorBatch9.integration.test.mjs takes them on to the seed.
const movedAgain = {
  'Burguete horse': {
    allowedAlleles: {
      A_Agouti: ['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/a', 'A+/A', 'A+/At'],
    },
    alleleWeights: approved['Burguete horse'].alleleWeights,
    appearanceTendencyMeans: approved['Burguete horse'].appearanceTendencyMeans,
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

describe('breed color batch 7b in the real database', () => {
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

  it('Burmese Horse: the row keeps the four plain shade tables and no cream or roan table', () => {
    const row = rows.find(({ name }) => name === 'Burmese Horse');
    expect(Object.keys(row.breedGeneticProfile.shadeBias).sort()).toEqual(burmeseShadeTables);
  });

  it('turns the three old rows into what it wrote, changes nothing on a second run, and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      const stored = [
        ...breeds.map(breed => [breed, priorProfile(breed)]),
        ['Another Breed', priorProfile('Burmese Horse')],
      ];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: replayed(name) })),
        { id: breeds.length, name: 'Another Breed', breedGeneticProfile: priorProfile('Burmese Horse') },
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
        (1, 'Burmese Horse', NULL), (2, 'Burmese Horse', 'null'::jsonb), (3, 'Burmese Horse', '[]'::jsonb), (4, 'Burmese Horse', '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });

  it('leaves a living cream and roan Burmese Horse alone when the migration changes its breed', async () => {
    const burmese = rows.find(({ name }) => name === 'Burmese Horse');
    const owner = await prisma.user.create({
      data: {
        email: `batch7b-${tag}@test.invalid`,
        username: `batch7b${tag}`,
        password: 'irrelevant-hash',
        firstName: 'Batch',
        lastName: 'Seven',
        emailVerified: true,
      },
    });
    userIds.push(owner.id);
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        name: `Batch7b Roan ${tag}`,
        sex: 'Mare',
        age: 6,
        breedId: burmese.id,
        userId: owner.id,
        colorGenotype: { ...generateGenotype(seeds['Burmese Horse'].profile), Cr_Cream: 'n/Cr', Rn_Roan: 'Rn/rn' },
      }),
    });
    horseIds.push(horse.id);
    await prisma.$transaction(async tx => {
      // The row goes back to its old value and the migration returns it to the seed. It also takes back the Burguete row,
      // which batch 9 moved again (Equoria-2b6fq), so two rows change. Every row is then set to its seed, as it began.
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = ${JSON.stringify(priorProfile('Burmese Horse'))}::jsonb WHERE "id" = ${burmese.id}`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(2);
      expect(await tx.horse.findUnique({ where: { id: horse.id } })).toEqual(horse);
      const breed = await tx.breed.findUnique({ where: { id: burmese.id } });
      expect(breed.breedGeneticProfile).toEqual(seeds['Burmese Horse'].profile);
      for (const breedName of breeds) {
        await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = ${JSON.stringify(seeds[breedName].profile)}::jsonb WHERE "name" = ${breedName}`;
      }
    });
  }, 60000);
});
