/**
 * Galiceno Cream and Roan against the real database (Equoria-9vlnn, Q-DESK-681 A): the database row equals the seed, and the
 * data-only migration 20261221790000_galiceno_colors_correction turns the prior row (Cr_Cream n/n only, Rn_Roan rn/rn only) into that seed without touching other rows.
 * Real database (equoria_test or its private lane), real SQL, no mocks.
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
const breedName = 'Galiceno';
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
  '20261221790000_galiceno_colors_correction',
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
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Galiceno.txt'), 'utf8'),
  'Galiceno.txt',
);
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.Cr_Cream = ['n/n'];
  previous.alleleWeights.Cr_Cream = { 'n/n': 1 };
  previous.allowedAlleles.Rn_Roan = ['rn/rn'];
  previous.alleleWeights.Rn_Roan = { 'rn/rn': 1 };
  return previous;
};

// What this older migration leaves: the seed, with Cream as it writes it. Two Creams came later (Equoria-dklvd.1).
const profileAfterMigration = () => ({
  ...profile,
  allowedAlleles: { ...profile.allowedAlleles, Cr_Cream: ['n/n', 'n/Cr'] },
  alleleWeights: { ...profile.alleleWeights, Cr_Cream: { 'n/n': 0.995, 'n/Cr': 0.005 } },
});

describe('Galiceno Cream and Roan in the real database (Equoria-9vlnn)', () => {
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
    expect(row.defaultTrait).toBe('Gaited');
  });

  it('stores Cream and Roan at 0.005 each, a fifth of the Cream with two copies, and leaves grey, E, dun, silver, tobiano and white markings alone', () => {
    const { allowedAlleles, alleleWeights, markingBias } = row.breedGeneticProfile;
    expect(allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    expect(allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.995, 'Rn/rn': 0.005 });
    expect(alleleWeights.D_Dun).toEqual({ 'D/nd1': 0.03, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.72 });
    expect(alleleWeights.Z_Silver).toEqual({ 'n/n': 1 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.92, 'G/g': 0.08 });
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.32, 'E/e': 0.42, 'E/E': 0.26 });
    expect(markingBias.face).toEqual({ none: 0.45, star: 0.24, strip: 0.14, blaze: 0.08, snip: 0.09 });
    expect(markingBias.legsGeneralProbability).toBe(0.3);
    expect(row.breedGeneticProfile.booleanModifiersPrevalence.flaxen).toBe(0.1);
  });

  it('replays the migration twice on the old contract, reaches the seed of its time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profileAfterMigration() },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['alleleWeights missing', {}],
    ['alleleWeights null', { alleleWeights: null }],
    ['allowedAlleles missing', { alleleWeights: { Cr_Cream: {}, Rn_Roan: {} }, markingBias: {} }],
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
