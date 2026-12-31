/**
 * Trakehner Splash White 1 against the real database (Equoria-t2dff, Q-DESK-681 A): the database row equals the seed, and the
 * data-only migration 20261221440000 turns the prior row (SW_SplashWhite n/n only) into that seed without touching other rows.
 * Real database (equoria_test or its private lane), real SQL, no mocks.
 *
 * Owner rulings 2026-12-30 (chat-1230-no-foal-only-colors, Q-DESK-1286 and Q-DESK-1088 A; Equoria-dklvd.3; they authorize changing this test).
 * Old contract: this migration ends at the seed. New contract: a later migration sells two splash genes too, so this one ends at
 * the values of its own time (one copy 0.005, no SW1/SW1), typed here, and the row holds the new ones.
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
const breedName = 'Trakehner';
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
  '20261221540000_trakehner_colors',
  'migration.sql',
);
// Before the production migration exists, SELECT 1 keeps the RED run an assertion failure rather than a file-load error.
// The file wraps itself in BEGIN/COMMIT; the test already runs inside a transaction and a prepared statement takes one command.
const migrationSql = existsSync(migrationPath)
  ? readFileSync(migrationPath, 'utf8')
      .replace(/^BEGIN;$/m, '')
      .replace(/^COMMIT;$/m, '')
  : 'SELECT 1;';
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Trakehner.txt'), 'utf8'),
  'Trakehner.txt',
);
// The entries this migration ends at.
const profileOfItsTime = JSON.parse(JSON.stringify(profile));
profileOfItsTime.allowedAlleles.SW_SplashWhite = ['n/n', 'SW1/n'];
profileOfItsTime.alleleWeights.SW_SplashWhite = { 'n/n': 0.995, 'SW1/n': 0.005 };

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profileOfItsTime));
  previous.allowedAlleles.SW_SplashWhite = ['n/n'];
  previous.alleleWeights.SW_SplashWhite = { 'n/n': 1 };
  return previous;
};

describe('Trakehner Splash White 1 in the real database (Equoria-t2dff)', () => {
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

  it('stores Splash White 1 with one copy at 0.004 and two at 0.001, and leaves gray, E, A, cream, tobiano and white markings alone', () => {
    const { allowedAlleles, alleleWeights, markingBias } = row.breedGeneticProfile;
    expect(allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW1/n', 'SW1/SW1']);
    expect(alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.995, 'SW1/n': 0.004, 'SW1/SW1': 0.001 });
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(alleleWeights.Z_Silver).toEqual({ 'n/n': 1 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.9, 'G/g': 0.1 });
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.45, 'E/E': 0.27 });
    expect(markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(markingBias.legsGeneralProbability).toBe(0.35);
    expect(row.breedGeneticProfile.booleanModifiersPrevalence.flaxen).toBe(0.06);
  });

  it('replays the migration twice on the old contract, reaches the values of its time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profileOfItsTime },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['alleleWeights missing', {}],
    ['alleleWeights null', { alleleWeights: null }],
    ['allowedAlleles missing', { alleleWeights: { SW_SplashWhite: {} }, markingBias: {} }],
  ])('leaves a profile untouched when %s', async (_, optional) => {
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
// Named for one wide run, never to land (Equoria-dklvd.3).
