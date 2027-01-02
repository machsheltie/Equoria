/**
 * Lipizzan rare-color correction against the real database (Equoria-l3r4r): the database row equals the seed, and the
 * data-only migration turns the prior no-rare-color row into that seed without changing existing horses. Real equoria_test,
 * real SQL and services, no mocks.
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
const breedName = 'Lipizzan';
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
  '20261221160000_lipizzan_colors',
  'migration.sql',
);
// Before the production migration exists, SELECT 1 keeps the RED run an assertion failure rather than a file-load error.
const migrationSql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Lipizzan.txt'), 'utf8'),
  'Lipizzan.txt',
);
// Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
// this migration ends at today's seed. New contract: a later one sells two copies, so these are the values of its own time.
const written = {
  ...profile,
  allowedAlleles: {
    ...profile.allowedAlleles,
    Cr_Cream: ['n/n', 'n/Cr'],
    W_DominantWhite: ['w/w', 'W20/w'],
    SW_SplashWhite: ['n/n', 'SW2/n'],
  },
  alleleWeights: {
    ...profile.alleleWeights,
    Cr_Cream: { 'n/n': 0.995, 'n/Cr': 0.005 },
    W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.005 },
    SW_SplashWhite: { 'n/n': 0.995, 'SW2/n': 0.005 },
  },
};
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  for (const [locus, pair] of [
    ['Cr_Cream', 'n/n'],
    ['W_DominantWhite', 'w/w'],
    ['SB1_Sabino1', 'n/n'],
    ['SW_SplashWhite', 'n/n'],
  ]) {
    previous.allowedAlleles[locus] = [pair];
    previous.alleleWeights[locus] = { [pair]: 1 };
  }
  return previous;
};

describe('Lipizzan in the real database (Equoria-l3r4r)', () => {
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
    expect(row.defaultTrait).toBe('Dressage');
  });

  it('stores the four rare founder genes, three of them in one copy or two, and leaves classic Roan absent', () => {
    const { allowedAlleles, alleleWeights } = row.breedGeneticProfile;
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: one copy
    // only in a new horse. New contract: some carriers have two; no more horses carry it.
    expect(allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    expect(allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    expect(allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.995, 'SB1/n': 0.005 });
    expect(allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW2/n', 'SW2/SW2']);
    expect(alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.995, 'SW2/n': 0.004, 'SW2/SW2': 0.001 });
    expect(allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
  });

  it('replays the migration twice on the old contract, reaches the values of its own time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: written },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { allowedAlleles: null, alleleWeights: null }],
  ])('preserves unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.allowedAlleles?.Cr_Cream).toEqual(written.allowedAlleles.Cr_Cream);
      expect(result.breedGeneticProfile.alleleWeights?.SW_SplashWhite).toEqual(written.alleleWeights.SW_SplashWhite);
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
