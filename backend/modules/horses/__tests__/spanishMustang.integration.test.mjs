/**
 * Spanish Mustang visible-Tobiano removal against the real database (Equoria-z1ys9, Q-DESK-680 A, Q-DESK-682 B): the database row
 * equals the seed, and the data-only migration turns the prior row (TO_Tobiano to/to 0.96, TO/to 0.04, both listed) into that
 * seed without touching other rows or any other key. Real equoria_test, real SQL and services, no mocks.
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
const breedName = 'Spanish Mustang';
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
  '20261222190000_spanish_mustang_no_visible_tobiano',
  'migration.sql',
);
// Before the production migration exists, SELECT 1 keeps the RED run an assertion failure rather than a file-load error.
const migrationSql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Spanish Mustang.txt'), 'utf8'),
  'Spanish Mustang.txt',
);
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.TO_Tobiano = ['to/to', 'TO/to'];
  previous.alleleWeights.TO_Tobiano = { 'to/to': 0.96, 'TO/to': 0.04 };
  return previous;
};

describe('Spanish Mustang in the real database (Equoria-z1ys9)', () => {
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
  });

  it('stores no Tobiano gene (to/to only, weight 1) and leaves the other pinto loci, Cream, Dun, Roan and Grey alone', () => {
    const { allowedAlleles, alleleWeights } = row.breedGeneticProfile;
    expect(allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
    expect(alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.95, 'O/n': 0.05 });
    expect(alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.92, 'SB1/n': 0.08 });
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: a
    // new horse has at most one leopard copy and one splash gene. New contract: it can have two of each, taken from the share of one copy.
    expect(alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.98, 'SW1/n': 0.019, 'SW1/SW1': 0.001 });
    expect(alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.98, 'LP/lp': 0.019, 'LP/LP': 0.001 });
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.89, 'n/Cr': 0.09, 'Cr/Cr': 0.02 });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.88, 'Rn/rn': 0.12 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.9, 'G/g': 0.1 });
    // Equoria-kd8vf (owner ruling Q-DESK-969 A; it authorizes this change). Old contract: no Champagne. New contract: a new
    // horse can have one copy or two, together at the ruled share.
    expect(allowedAlleles.Ch_Champagne).toEqual(['n/n', 'Ch/n', 'Ch/Ch']);
    expect(alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.995, 'Ch/n': 0.004, 'Ch/Ch': 0.001 });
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
  ])('preserves unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
      expect(result.breedGeneticProfile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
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
