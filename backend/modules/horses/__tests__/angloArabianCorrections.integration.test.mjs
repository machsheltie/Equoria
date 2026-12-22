/**
 * Anglo-Arabian corrections against the real database (Equoria-bjt1q): one breed data set. The database row is the
 * seed file; migration 20261217790000 turns the prior row into the seed, run twice. Real DB (equoria_test or its
 * private lane), no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Anglo-Arabian';
const migrationSql = readFileSync(
  join(
    here,
    '..',
    '..',
    '..',
    '..',
    'packages',
    'database',
    'prisma',
    'migrations',
    '20261217790000_anglo_arabian_rare_tobiano_cream_grey_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Anglo-Arabian.txt'), 'utf8'),
  'Anglo-Arabian.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.Cr_Cream = ['n/n'];
  previous.allowedAlleles.TO_Tobiano = ['to/to'];
  previous.alleleWeights.Cr_Cream = { 'n/n': 1 };
  previous.alleleWeights.TO_Tobiano = { 'to/to': 1 };
  previous.alleleWeights.G_Gray = { 'g/g': 0.62, 'G/g': 0.3, 'G/G': 0.08 };
  return previous;
};

describe('Anglo-Arabian in the real database (Equoria-bjt1q)', () => {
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

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.defaultTrait).toBe('Eventing');
  });

  it('stores rare Tobiano and single Cream and the Grey step; agouti and derived mean untouched', () => {
    const { allowedAlleles, alleleWeights, appearanceTendencyMeans } = row.breedGeneticProfile;
    expect(allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.005 });
    expect(alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.995, 'TO/to': 0.005 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.67, 'G/g': 0.26, 'G/G': 0.07 });
    expect(alleleWeights.A_Agouti['a/a']).toBe(0.28);
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 542, status: 'derived' });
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
          { name: breedName, breedGeneticProfile: profile },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { allowedAlleles: null, alleleWeights: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.Cr_Cream).toEqual(profile.alleleWeights.Cr_Cream);
      expect(result.breedGeneticProfile.alleleWeights.TO_Tobiano).toEqual(profile.alleleWeights.TO_Tobiano);
      expect(result.breedGeneticProfile.alleleWeights.G_Gray).toEqual(profile.alleleWeights.G_Gray);
      expect(result.breedGeneticProfile.allowedAlleles.Cr_Cream).toEqual(profile.allowedAlleles.Cr_Cream);
      expect(result.breedGeneticProfile.allowedAlleles.TO_Tobiano).toEqual(profile.allowedAlleles.TO_Tobiano);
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

  it('is in the public breed list the player picks from, with no odds in the answer', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(Object.keys(listed).sort()).toEqual(['description', 'id', 'name']);
  });
});
