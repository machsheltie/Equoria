/**
 * Sarcidano horse Agouti correction against the real database (Equoria-lpctq): the database row equals
 * the seed, and the data-only migration turns the prior row (a/a 0.35 and its old Agouti weights; Extension untouched)
 * into that seed without touching other rows. Real
 * equoria_test, real SQL and services, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Sarcidano horse';
const migrationPath = join(
  here,
  '..',
  '..',
  '..',
  '..',
  'packages',
  'database',
  'prisma',
  'migrations',
  '20261221470000_sarcidano_horse_colors',
  'migration.sql',
);
// The file wraps itself in BEGIN/COMMIT; the test already runs inside a transaction and a prepared statement takes one command.
const migrationSql = existsSync(migrationPath)
  ? readFileSync(migrationPath, 'utf8')
      .replace(/^BEGIN;$/m, '')
      .replace(/^COMMIT;$/m, '')
  : 'SELECT 1;';
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Sarcidano horse.txt'), 'utf8'),
  'Sarcidano horse.txt',
);
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.A_Agouti = {
    'a/a': 0.35,
    'A/a': 0.36,
    'A/A': 0.128,
    'A/At': 0.064,
    'At/At': 0.008,
    'At/a': 0.09,
  };
  previous.appearanceTendencyMeans.bayBlackDistribution = { value: 545, status: 'derived' };
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: {
      'a/a': 0.461111,
      'A/a': 0.298462,
      'A/A': 0.10612,
      'A/At': 0.05306,
      'At/At': 0.006632,
      'At/a': 0.074615,
    },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 550, status: 'derived' },
  },
};

describe('Sarcidano horse in the real database (Equoria-lpctq)', () => {
  let row;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: breedName },
      select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error(`Breed "${breedName}" is missing from the database.`);
    }
    await invalidateCachePattern('breeds:*');
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('the committed migration is present', () => {
    expect(migrationSql).not.toBe('SELECT 1;');
  });

  it('the database row is exactly the seed profile and default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.defaultTrait).toBe('Gymkhana');
  });

  it('stores the one-step Black-up, Bay-down weights and leaves Extension, Cream, Grey and Roan alone', () => {
    const { alleleWeights } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.55, 'E/e': 0.35, 'E/E': 0.1 });
    expect(alleleWeights.A_Agouti).toEqual({
      'a/a': 0.461111,
      'A/a': 0.295462,
      'A/A': 0.10502,
      'A/At': 0.05306,
      'At/At': 0.006632,
      'At/a': 0.074615,
      'A+/A': 0.0011,
      'A+/a': 0.003,
    });
    expect(row.breedGeneticProfile.appearanceTendencyMeans.bayBlackDistribution).toEqual({
      value: 548,
      status: 'derived',
    });
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.85, 'G/g': 0.15 });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: replayed },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { alleleWeights: null }],
  ])('leaves a profile untouched when alleleWeights is %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile).toEqual({
        booleanModifiersPrevalence: profile.booleanModifiersPrevalence,
        ...optional,
      });
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
    });
  });

  it('is in the public breed list with no private odds exposed', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(Object.keys(listed).sort()).toEqual(['description', 'id', 'name']);
  });
});
