/**
 * Yushu Horse Tobiano removal against the real database (Equoria-0l4mw, Q-DESK-684): the database row
 * equals the seed, and the data-only migration turns the prior row (TO_Tobiano to/to 0.96, TO/to 0.04, both listed) into that
 * seed without touching other rows or any other key. Real equoria_test, real SQL and services, no mocks.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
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
const breedName = 'Yushu Horse';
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
  '20261222440000_yushu_no_tobiano',
  'migration.sql',
);
// Before the production migration exists, SELECT 1 keeps the RED run an assertion failure rather than a file-load error.
const migrationSql = existsSync(migrationPath) ? readFileSync(migrationPath, 'utf8') : 'SELECT 1;';
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Yushu Horse.txt'), 'utf8'),
  'Yushu Horse.txt',
);
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.TO_Tobiano = ['to/to', 'TO/to'];
  previous.alleleWeights.TO_Tobiano = { 'to/to': 0.96, 'TO/to': 0.04 };
  return previous;
};

describe('Yushu Horse in the real database (Equoria-0l4mw)', () => {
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

  it('stores no Tobiano gene (to/to only, weight 1) and the ruled Cream, Dun, Grey and every other pattern locus', () => {
    const { allowedAlleles, alleleWeights } = row.breedGeneticProfile;
    expect(allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
    expect(allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.96, 'n/Cr': 0.039, 'Cr/Cr': 0.001 });
    expect(allowedAlleles.D_Dun).toEqual(['D/nd2', 'nd2/nd2']);
    expect(alleleWeights.D_Dun).toEqual({ 'D/nd2': 0.0641, 'nd2/nd2': 0.9359 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.8125, 'G/g': 0.1775, 'G/G': 0.01 });
    for (const locus of [
      'O_FrameOvero',
      'SB1_Sabino1',
      'SW_SplashWhite',
      'Rn_Roan',
      'Ch_Champagne',
      'W_DominantWhite',
    ]) {
      expect([locus, Object.values(alleleWeights[locus])]).toEqual([locus, [1]]);
    }
  });

  it('only ever updates the breeds table: no horse row, and so no existing horse genome, is rewritten', () => {
    const statements = migrationSql
      .split('\n')
      .filter(line => !line.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map(statement => statement.trim())
      .filter(Boolean);
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatch(/^UPDATE "breeds"\s/);
    expect(statements[0]).not.toMatch(/"horses"|INSERT|DELETE/i);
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
