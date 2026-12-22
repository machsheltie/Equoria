/**
 * Posavac Agouti correction against the real database (Equoria-899ag): the database row equals the seed, and the data-only
 * migration 20261222340000_posavac_black_step turns the prior row (a/a 0.1375, A/a 0.41, At/a 0.1025, mean 539) into that seed without touching
 * other rows or other profile keys. Second 5-point step Black -> Bay (Q-DESK-682): visible Black 11% -> 6%, Bay family 69% -> 74%.
 * Real database (equoria_test or its private lane), real SQL and services, no mocks.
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
const breedName = 'Posavac';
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
  '20261222340000_posavac_black_step',
  'migration.sql',
);
// Before the production migration exists, SELECT 1 keeps the RED run an assertion failure rather than a file-load error.
const migrationSql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Posavac.txt'), 'utf8'),
  'Posavac.txt',
);
// The old contract the migration starts from (the seed on master before this step).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.A_Agouti = {
    'a/a': 0.1375,
    'A/a': 0.41,
    'A/A': 0.224,
    'A/At': 0.112,
    'At/At': 0.014,
    'At/a': 0.1025,
  };
  previous.appearanceTendencyMeans.bayBlackDistribution = { value: 539, status: 'derived' };
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.075, 'A/a': 0.46, 'A/A': 0.224, 'A/At': 0.112, 'At/At': 0.014, 'At/a': 0.115 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 538, status: 'derived' },
  },
};

describe('Posavac in the real database (Equoria-899ag)', () => {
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
    expect(row.defaultTrait).toBe('Pleasure Driving');
  });

  it('stores the second-step Black to Bay Agouti weights and the derived mean, and leaves Grey, Roan and Chestnut alone', () => {
    const { alleleWeights, appearanceTendencyMeans } = row.breedGeneticProfile;
    expect(alleleWeights.A_Agouti).toEqual({
      'a/a': 0.075,
      'A/a': 0.4554,
      'A/A': 0.2218,
      'A/At': 0.112,
      'At/At': 0.014,
      'At/a': 0.115,
      'A+/A': 0.0022,
      'A+/a': 0.0046,
    });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.05 });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.96, 'Rn/rn': 0.04 });
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.2, 'E/e': 0.45, 'E/E': 0.35 });
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 535, status: 'derived' });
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
    ['null', { alleleWeights: null, appearanceTendencyMeans: null }],
  ])('preserves unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(replayed.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights?.A_Agouti).toEqual(replayed.alleleWeights.A_Agouti);
      // This step writes A_Agouti and the derived mean only: Grey (the earlier step) is not written here.
      expect(result.breedGeneticProfile.alleleWeights?.G_Gray).toBeUndefined();
      expect(result.breedGeneticProfile.appearanceTendencyMeans?.bayBlackDistribution).toEqual(
        replayed.appearanceTendencyMeans.bayBlackDistribution,
      );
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
