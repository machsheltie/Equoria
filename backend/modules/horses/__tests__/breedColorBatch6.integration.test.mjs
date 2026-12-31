/**
 * Breed color batch 6 against the real database (Equoria-ncpkv Spanish Trotter and Ukrainian Riding, Equoria-m2q36
 * Senner and Spanish Jennet, Equoria-983tc Selale, Equoria-h3vpf Konik and Fjord horse).
 *
 * The seven rows equal their seed files, and the data-only migration 20261223140000_breed_color_batch_6 turns the seven
 * prior rows into what it wrote, twice over, without touching another row or any horse. Both contracts are typed here,
 * never derived from today's seed.
 *
 * Rulings: Q-DESK-681 A, Q-DESK-682 B, Q-DESK-684, Q-DESK-760. Q-DESK-1091 A keeps a white pattern a society allows, so
 * the Spanish Jennet's frame stays; neither the Konik nor the Fjord society allows rabicano.
 * Real database (equoria_test or a private lane), real SQL, no mocks.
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
import { everyAllowedGenotype, foalPairs, readBreed, rollMarkings } from './coatStreamSuite.mjs';

const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261223140000_breed_color_batch_6/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^(BEGIN|COMMIT);$/gm, '')
  .split(/;$/m)
  .filter(statement => /UPDATE "breeds"|SELECT 1/.test(statement));

const gray = (gg, Gg) => ({ G_Gray: { 'g/g': gg, 'G/g': Gg } });
const sabino = (nn, carrier) => ({ 'n/n': nn, ...(carrier ? { 'SB1/n': carrier } : {}) });

// Old contract, only the keys this batch changes: what each row held before the migration.
const old = {
  'Spanish Trotter': { alleleWeights: { ...gray(0.96, 0.04), Rn_Roan: { 'rn/rn': 0.9, 'Rn/rn': 0.1 } } },
  'Ukrainian Riding': { alleleWeights: gray(0.93, 0.07) },
  Senner: { alleleWeights: gray(0.65, 0.35) },
  'Spanish Jennet': { alleleWeights: { SB1_Sabino1: sabino(0.9, 0.1) } },
  Selale: {
    allowedAlleles: { SB1_Sabino1: ['n/n', 'SB1/n'] },
    alleleWeights: { SB1_Sabino1: sabino(0.97, 0.03) },
  },
  Konik: { booleanModifiersPrevalence: { rabicano: 0.03 } },
  'Fjord horse': { booleanModifiersPrevalence: { rabicano: 0.03 } },
};

// New contract.
const approved = {
  'Spanish Trotter': { alleleWeights: { ...gray(0.995, 0.005), Rn_Roan: { 'rn/rn': 0.95, 'Rn/rn': 0.05 } } },
  'Ukrainian Riding': { alleleWeights: gray(0.95, 0.05) },
  Senner: { alleleWeights: gray(0.7, 0.3) },
  'Spanish Jennet': {
    // Frame stays (Q-DESK-1091 A).
    alleleWeights: { SB1_Sabino1: sabino(0.95, 0.05), O_FrameOvero: { 'n/n': 0.93, 'O/n': 0.07 } },
  },
  Selale: { allowedAlleles: { SB1_Sabino1: ['n/n'] }, alleleWeights: { SB1_Sabino1: sabino(1) } },
  Konik: { booleanModifiersPrevalence: { rabicano: 0 } },
  'Fjord horse': { booleanModifiersPrevalence: { rabicano: 0 } },
};

const breeds = Object.keys(old);
const seeds = Object.fromEntries(breeds.map(breed => [breed, readBreed(breed)]));
const copyOf = value => JSON.parse(JSON.stringify(value));

// Equoria-wk6vq (owner rulings Q-DESK-681 A and 682 B, which authorise changing this test). Old contract:
// this migration leaves today's seed files. New contract: batch 11 moved the two loci below again, so this migration still
// writes the weights recorded here, and breedColorWk6vq.integration.test.mjs takes them on to the seed.
const movedAgain = { 'Spanish Trotter': ['Rn_Roan'], Senner: ['G_Gray'] };
const replayed = breed => {
  const profile = copyOf(seeds[breed].profile);
  for (const locus of movedAgain[breed] ?? []) {
    profile.alleleWeights[locus] = copyOf(approved[breed].alleleWeights[locus]);
  }
  return profile;
};

function priorProfile(breed) {
  const previous = replayed(breed);
  for (const [section, values] of Object.entries(old[breed])) {
    Object.assign(previous[section], copyOf(values));
  }
  return previous;
}

const inOrder = rows => [...rows].sort((a, b) => a.id - b.id);

describe('breed color batch 6 in the real database', () => {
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

  it.each(breeds)('%s: the database row is the seed file, with the approved values no later batch moved', breed => {
    const row = rows.find(({ name }) => name === breed);
    expect(row).toBeDefined();
    expect(row.breedGeneticProfile).toEqual(seeds[breed].profile);
    expect(row.defaultTrait).toBe(seeds[breed].defaultTrait);
    for (const [section, values] of Object.entries(approved[breed])) {
      for (const [key, value] of Object.entries(values)) {
        if (!(section === 'alleleWeights' && movedAgain[breed]?.includes(key))) {
          expect([section, key, row.breedGeneticProfile[section][key]]).toEqual([section, key, value]);
        }
      }
    }
  });

  it('turns the seven old rows into what it wrote, changes nothing on a second run, and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      const stored = [...breeds.map(breed => [breed, priorProfile(breed)]), ['Another Breed', priorProfile('Senner')]];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: replayed(name) })),
        { id: breeds.length, name: 'Another Breed', breedGeneticProfile: priorProfile('Senner') },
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
        (1, 'Selale', NULL), (2, 'Selale', 'null'::jsonb), (3, 'Selale', '[]'::jsonb), (4, 'Selale', '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });

  it('leaves a living sabino Selale alone when the migration changes its breed', async () => {
    const selale = rows.find(({ name }) => name === 'Selale');
    const owner = await prisma.user.create({
      data: {
        email: `batch6-${tag}@test.invalid`,
        username: `batch6${tag}`,
        password: 'irrelevant-hash',
        firstName: 'Batch',
        lastName: 'Six',
        emailVerified: true,
      },
    });
    userIds.push(owner.id);
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        name: `Batch6 Sabino ${tag}`,
        sex: 'Mare',
        age: 6,
        breedId: selale.id,
        userId: owner.id,
        colorGenotype: { ...generateGenotype(seeds.Selale.profile), SB1_Sabino1: 'SB1/n' },
      }),
    });
    horseIds.push(horse.id);
    await prisma.$transaction(async tx => {
      // Selale goes back to its old value and the migration returns it to the seed. The two breeds batch 11 moved again hold
      // this migration's own values meanwhile, so it changes Selale alone. Every breed ends as it began.
      const store = (name, profile) =>
        tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = ${JSON.stringify(profile)}::jsonb WHERE "name" = ${name}`;
      for (const name of Object.keys(movedAgain)) {
        expect(await store(name, replayed(name))).toBe(1);
      }
      await tx.$executeRaw`UPDATE "breeds" SET "breedGeneticProfile" = ${JSON.stringify(priorProfile('Selale'))}::jsonb WHERE "id" = ${selale.id}`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(1);
      expect(await tx.horse.findUnique({ where: { id: horse.id } })).toEqual(horse);
      const breed = await tx.breed.findUnique({ where: { id: selale.id } });
      expect(breed.breedGeneticProfile).toEqual(seeds.Selale.profile);
      for (const name of Object.keys(movedAgain)) {
        expect(await store(name, seeds[name].profile)).toBe(1);
      }
    });
  }, 60000);
});

describe('breed color batch 6: new horses and foals', () => {
  const foals = (breed, locus, pair) => foalPairs(readBreed(breed).profile, locus, pair, 20263601);

  it('no Selale founder can be sabino', () => {
    const pairs = everyAllowedGenotype(seeds.Selale.profile).map(genotype => genotype.SB1_Sabino1);
    expect([...new Set(pairs)]).toEqual(['n/n']);
  });

  it('two sabino Selales have no sabino foal', () => {
    expect(foals('Selale', 'SB1_Sabino1', 'SB1/n')).toEqual(['n/n']);
  });

  it('two sabino Spanish Jennets can still have a sabino foal', () => {
    expect(foals('Spanish Jennet', 'SB1_Sabino1', 'SB1/n')).toEqual(['SB1/SB1', 'SB1/n', 'n/n']);
  });

  it('two roan Spanish Trotters can still have a roan foal', () => {
    expect(foals('Spanish Trotter', 'Rn_Roan', 'Rn/rn')).toContain('Rn/rn');
  });

  it.each(['Konik', 'Fjord horse'])('%s: no new horse shows rabicano', breed => {
    const counts = rollMarkings(seeds[breed].profile, 20263602);
    expect(counts.get('isRabicano') ?? 0).toBe(0);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
