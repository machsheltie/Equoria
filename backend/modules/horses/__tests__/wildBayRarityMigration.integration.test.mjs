/**
 * Wild Bay in Morgans and American Saddlebreds against the real database (Equoria-jjeol, owner ruling Q-DESK-1098 B,
 * 2026-12-24: their starting horses become as rare in Wild Bay as other breeds).
 *
 * The two rows equal their seed files, and the data-only migration 20261224140000_wild_bay_saddlebred_morgan turns the
 * two prior rows into those seeds, twice over, without touching any other row or key. The old values below were read
 * from the seed files before this change and are typed here, never derived from today's seed.
 * Real database (equoria_test or a private lane), real SQL, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261224140000_wild_bay_saddlebred_morgan/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^(BEGIN|COMMIT);$/gm, '')
  .split(/;$/m)
  .filter(statement => /UPDATE "breeds"|SELECT 1/.test(statement));

// Old contract, only the keys this change replaces: what each row held before the migration.
const old = {
  Morgan: {
    alleleWeights: {
      A_Agouti: {
        'a/a': 0.2794,
        'A/a': 0.391,
        'A/A': 0.1364,
        'A/At': 0.0582,
        'At/At': 0.0057,
        'At/a': 0.083,
        'A+/A+': 0.002,
        'A+/A': 0.012,
        'A+/a': 0.0323,
      },
    },
    shadeBias: {
      Bay: { light: 0.1, standard: 0.2501, dark: 0.2, blood: 0.2, copper: 0.1, honey: 0.1, wild: 0.0499 },
    },
    appearanceTendencyMeans: { bayBlackDistribution: { value: 516, status: 'derived' } },
  },
  'American Saddlebred': {
    alleleWeights: {
      A_Agouti: {
        'a/a': 0.2556,
        'A/a': 0.3529,
        'A/A': 0.2098,
        'A/At': 0.0343,
        'At/At': 0.0095,
        'At/a': 0.0916,
        'A+/A+': 0.002,
        'A+/A': 0.012,
        'A+/a': 0.0323,
      },
    },
    shadeBias: {
      Bay: {
        light: 0.1584,
        standard: 0.1584,
        dark: 0.1584,
        blood: 0.1584,
        copper: 0.1584,
        wild: 0.0496,
        honey: 0.1584,
      },
    },
    appearanceTendencyMeans: { bayBlackDistribution: { value: 512, status: 'derived' } },
  },
};

// New contract, typed: the values the ruling approves.
const approved = {
  Morgan: {
    alleleWeights: {
      A_Agouti: {
        'a/a': 0.293,
        'A/a': 0.4059,
        'A/A': 0.14157,
        'A/At': 0.061,
        'At/At': 0.006,
        'At/a': 0.087,
        'A+/A': 0.00143,
        'A+/a': 0.0041,
      },
    },
    shadeBias: { Bay: { light: 0.1, standard: 0.3, dark: 0.2, blood: 0.2, copper: 0.1, honey: 0.1 } },
    appearanceTendencyMeans: { bayBlackDistribution: { value: 537, status: 'derived' } },
  },
  'American Saddlebred': {
    alleleWeights: {
      A_Agouti: {
        'a/a': 0.268,
        'A/a': 0.3663,
        'A/A': 0.2178,
        'A/At': 0.036,
        'At/At': 0.01,
        'At/a': 0.096,
        'A+/A': 0.0022,
        'A+/a': 0.0037,
      },
    },
    shadeBias: { Bay: { light: 0.167, standard: 0.167, dark: 0.167, blood: 0.167, copper: 0.167, honey: 0.167 } },
    appearanceTendencyMeans: { bayBlackDistribution: { value: 530, status: 'derived' } },
  },
};

const breeds = Object.keys(old);
const seeds = Object.fromEntries(breeds.map(breed => [breed, readBreed(breed)]));

const copyOf = value => JSON.parse(JSON.stringify(value));

function priorProfile(breed) {
  const previous = copyOf(seeds[breed].profile);
  for (const [section, values] of Object.entries(old[breed])) {
    Object.assign(previous[section], copyOf(values));
  }
  return previous;
}

const inOrder = rows => [...rows].sort((a, b) => a.id - b.id);

describe('Wild Bay rarity in Morgans and American Saddlebreds, in the real database', () => {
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

  it('has one committed statement, and no line of it names the horses table', () => {
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('UPDATE "breeds"');
    expect(sql).not.toContain('"horses"');
  });

  it.each(breeds)('%s: the database row is the seed file, with the approved values', breed => {
    const row = rows.find(({ name }) => name === breed);
    expect(row).toBeDefined();
    expect(row.breedGeneticProfile).toEqual(seeds[breed].profile);
    expect(row.defaultTrait).toBe(seeds[breed].defaultTrait);
    for (const [section, values] of Object.entries(approved[breed])) {
      for (const [key, value] of Object.entries(values)) {
        expect([section, key, row.breedGeneticProfile[section][key]]).toEqual([section, key, value]);
      }
    }
  });

  it('turns the two old rows into the seeds, changes nothing on a second run, and leaves other rows and horses alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int PRIMARY KEY, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`CREATE TEMP TABLE "horses" ("id" int PRIMARY KEY, "breedId" int, "colorGenotype" jsonb, "phenotype" jsonb) ON COMMIT DROP`;
      const horse = {
        id: 1,
        breedId: 0,
        colorGenotype: { E_Extension: 'E/e', A_Agouti: 'A+/A+' },
        phenotype: { colorName: 'Wild Bay', shade: 'standard' },
      };
      await tx.$executeRaw`INSERT INTO "horses" VALUES
        (${horse.id}, ${horse.breedId}, ${JSON.stringify(horse.colorGenotype)}::jsonb, ${JSON.stringify(horse.phenotype)}::jsonb)`;
      const stored = [...breeds.map(breed => [breed, priorProfile(breed)]), ['Another Morgan', priorProfile('Morgan')]];
      for (const [id, [name, profile]] of stored.entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(profile)}::jsonb)`;
      }
      const wanted = [
        ...breeds.map((name, id) => ({ id, name, breedGeneticProfile: seeds[name].profile })),
        { id: breeds.length, name: 'Another Morgan', breedGeneticProfile: priorProfile('Morgan') },
      ];
      for (const changed of [breeds.length, 0]) {
        expect(await tx.$executeRawUnsafe(statements[0])).toBe(changed);
        expect(inOrder(await tx.$queryRaw`SELECT * FROM "breeds"`)).toEqual(wanted);
        expect(await tx.$queryRaw`SELECT * FROM "horses"`).toEqual([horse]);
      }
    });
  }, 60000);

  it('leaves rows without a full profile untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("id" int, "name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (1, 'Morgan', NULL), (2, 'Morgan', 'null'::jsonb), (3, 'Morgan', '[]'::jsonb), (4, 'Morgan', '"legacy"'::jsonb),
        (5, 'Morgan', '{"alleleWeights": {}, "shadeBias": {}}'::jsonb),
        (6, 'American Saddlebred', '{"alleleWeights": {}, "appearanceTendencyMeans": {}}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
