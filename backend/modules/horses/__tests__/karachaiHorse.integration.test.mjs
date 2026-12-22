/**
 * Karachai horse colors and white markings against the real database (Equoria-ivd3x): the database row equals the seed, and
 * the data-only migration 20261221300000 turns the prior row (e/e 0.20, E/e 0.42, E/E 0.38; a/a 0.48 and its old Agouti
 * weights; G/g 0.06; face none 0.50, star 0.24; legsGeneralProbability 0.25) into that seed without touching other rows.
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
const breedName = 'Karachai horse';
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
  '20261221300000_karachai_colors_markings',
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
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Karachai horse.txt'), 'utf8'),
  'Karachai horse.txt',
);
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.E_Extension = { 'e/e': 0.2, 'E/e': 0.42, 'E/E': 0.38 };
  previous.alleleWeights.A_Agouti = {
    'a/a': 0.48,
    'A/a': 0.28,
    'A/A': 0.1088,
    'A/At': 0.0544,
    'At/At': 0.0068,
    'At/a': 0.07,
  };
  previous.alleleWeights.G_Gray = { 'g/g': 0.94, 'G/g': 0.06 };
  previous.markingBias.face = { none: 0.5, star: 0.24, strip: 0.12, blaze: 0.06, snip: 0.08 };
  previous.markingBias.legsGeneralProbability = 0.25;
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.45, 'A/a': 0.296, 'A/A': 0.1152, 'A/At': 0.0576, 'At/At': 0.0072, 'At/a': 0.074 },
  },
};

describe('Karachai horse in the real database (Equoria-ivd3x)', () => {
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

  it('stores the one-step Chestnut, Grey and white-marking weights and leaves Cream and Roan alone', () => {
    const { alleleWeights, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.15, 'E/e': 0.42, 'E/E': 0.43 });
    expect(alleleWeights.A_Agouti).toEqual({
      'a/a': 0.45,
      'A/a': 0.293,
      'A/A': 0.114,
      'A/At': 0.0576,
      'At/At': 0.0072,
      'At/a': 0.074,
      'A+/A': 0.0012,
      'A+/a': 0.003,
    });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.99, 'G/g': 0.01 });
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(markingBias.face).toEqual({ none: 0.55, star: 0.19, strip: 0.12, blaze: 0.06, snip: 0.08 });
    expect(markingBias.legsGeneralProbability).toBe(0.2);
    expect(markingBias.legSpecificProbabilities).toEqual({ coronet: 0.36, pastern: 0.3, sock: 0.2, stocking: 0.14 });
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
