/**
 * Wild Bay in Adaev starting horses against the real database (Equoria-g3xl4, owner ruling Q-DESK-1133 A, 2026-12-24:
 * as rare as in other breeds).
 *
 * The row equals its seed file, and the data-only migration 20261224160000_wild_bay_adaev turns the prior row into that
 * seed, twice over, without touching any other row or key. The old values below were read from the seed file before this
 * change and are typed here, never derived from today's seed.
 * Real database (equoria_test or a private lane), real SQL, no mocks.
 */
import { describe, it, expect, afterAll } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { readBreed } from './coatStreamSuite.mjs';

const migrationPath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/database/prisma/migrations/20261224160000_wild_bay_adaev/migration.sql',
);
// Without the migration, SELECT 1 keeps the run an assertion failure rather than a file-load error. The file wraps itself
// in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const statements = sql
  .replace(/^(BEGIN|COMMIT);$/gm, '')
  .split(/;$/m)
  .filter(statement => /UPDATE "breeds"|SELECT 1/.test(statement));

// Old contract, only the keys this change replaces: what the row held before the migration.
const old = {
  alleleWeights: {
    A_Agouti: {
      'a/a': 0.2385,
      'A/a': 0.3433,
      'A/A': 0.1831,
      'A/At': 0.0916,
      'At/At': 0.0114,
      'At/a': 0.0858,
      'A+/A+': 0.002,
      'A+/A': 0.012,
      'A+/a': 0.0323,
    },
  },
  shadeBias: {
    Bay: { light: 0.143, standard: 0.143, dark: 0.143, honey: 0.143, copper: 0.143, blood: 0.143, wild: 0.143 },
  },
  appearanceTendencyMeans: { bayBlackDistribution: { value: 522, status: 'derived' } },
};

// New contract, typed: the values the ruling approves.
const approved = {
  alleleWeights: {
    A_Agouti: {
      'a/a': 0.25,
      'A/a': 0.3564,
      'A/A': 0.19008,
      'A/At': 0.096,
      'At/At': 0.012,
      'At/a': 0.09,
      'A+/A': 0.00192,
      'A+/a': 0.0036,
    },
  },
  shadeBias: { Bay: { light: 0.167, standard: 0.167, dark: 0.167, honey: 0.167, copper: 0.167, blood: 0.167 } },
  appearanceTendencyMeans: { bayBlackDistribution: { value: 541, status: 'derived' } },
};

const seed = readBreed('Adaev');
const copyOf = value => JSON.parse(JSON.stringify(value));

function priorProfile() {
  const previous = copyOf(seed.profile);
  for (const [section, values] of Object.entries(old)) {
    Object.assign(previous[section], copyOf(values));
  }
  return previous;
}

const inOrder = rows => [...rows].sort((a, b) => a.id - b.id);

describe('Wild Bay rarity in Adaevs, in the real database', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('has one committed statement, and no line of it names the horses table', () => {
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain('UPDATE "breeds"');
    expect(sql).not.toContain('"horses"');
  });

  it('the database row is the seed file, with the approved values', async () => {
    const row = await prisma.breed.findFirst({
      where: { name: 'Adaev' },
      select: { defaultTrait: true, breedGeneticProfile: true },
    });
    expect(row).not.toBeNull();
    expect(row.breedGeneticProfile).toEqual(seed.profile);
    expect(row.defaultTrait).toBe(seed.defaultTrait);
    for (const [section, values] of Object.entries(approved)) {
      for (const [key, value] of Object.entries(values)) {
        expect([section, key, row.breedGeneticProfile[section][key]]).toEqual([section, key, value]);
      }
    }
  });

  it('turns the old row into the seed, changes nothing on a second run, and leaves other rows and horses alone', async () => {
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
      for (const [id, name] of ['Adaev', 'Another Adaev', 'Abyssinian'].entries()) {
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${id}, ${name}, ${JSON.stringify(priorProfile())}::jsonb)`;
      }
      const wanted = [
        { id: 0, name: 'Adaev', breedGeneticProfile: seed.profile },
        { id: 1, name: 'Another Adaev', breedGeneticProfile: priorProfile() },
        { id: 2, name: 'Abyssinian', breedGeneticProfile: priorProfile() },
      ];
      for (const changed of [1, 0]) {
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
        (1, 'Adaev', NULL), (2, 'Adaev', 'null'::jsonb), (3, 'Adaev', '[]'::jsonb), (4, 'Adaev', '"legacy"'::jsonb),
        (5, 'Adaev', '{"alleleWeights": {}, "shadeBias": {}}'::jsonb),
        (6, 'Adaev', '{"alleleWeights": {}, "appearanceTendencyMeans": {}}'::jsonb),
        (7, 'Adaev', '{"shadeBias": {}, "appearanceTendencyMeans": {}}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(statements[0])).toBe(0);
    });
  });
});
