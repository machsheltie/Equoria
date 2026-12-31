/**
 * Dosanko colors and white markings against the real database (Equoria-xk48m): the database row equals the seed, and the
 * data-only migration 20261221350000 turns the prior row (Rn/rn 0.22; Cream n/n only; Grey g/g only; face none 0.55, star
 * 0.20; legsGeneralProbability 0.25) into that seed without touching other rows. Real database (equoria_test or its private
 * lane), real SQL and services, no mocks.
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
const breedName = 'Dosanko';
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
  '20261221350000_dosanko_colors_markings',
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
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Dosanko.txt'), 'utf8'),
  'Dosanko.txt',
);
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.Cr_Cream = ['n/n'];
  previous.allowedAlleles.G_Gray = ['g/g'];
  previous.alleleWeights.Cr_Cream = { 'n/n': 1 };
  previous.alleleWeights.G_Gray = { 'g/g': 1 };
  previous.alleleWeights.Rn_Roan = { 'rn/rn': 0.78, 'Rn/rn': 0.22 };
  previous.markingBias.face = { none: 0.55, star: 0.2, strip: 0.12, blaze: 0.05, snip: 0.08 };
  previous.markingBias.legsGeneralProbability = 0.25;
  return previous;
};

// What this older migration leaves: the seed, with Cream as it writes it. Two Creams came later (Equoria-dklvd.1).
const profileAfterMigration = () => ({
  ...profile,
  allowedAlleles: { ...profile.allowedAlleles, Cr_Cream: ['n/n', 'n/Cr'] },
  alleleWeights: { ...profile.alleleWeights, Cr_Cream: { 'n/n': 0.95, 'n/Cr': 0.05 } },
});

describe('Dosanko in the real database (Equoria-xk48m)', () => {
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

  it('stores the one-step Roan, Cream, Grey and white-marking weights and leaves the E and A loci alone', () => {
    const { allowedAlleles, alleleWeights, markingBias } = row.breedGeneticProfile;
    expect(allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.73, 'Rn/rn': 0.27 });
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.95, 'n/Cr': 0.049, 'Cr/Cr': 0.001 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.995, 'G/g': 0.005 });
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.3205, 'E/e': 0.45, 'E/E': 0.2295 });
    expect(markingBias.face).toEqual({ none: 0.6, star: 0.15, strip: 0.12, blaze: 0.05, snip: 0.08 });
    expect(markingBias.legsGeneralProbability).toBe(0.2);
    expect(markingBias.legSpecificProbabilities).toEqual({ coronet: 0.4, pastern: 0.3, sock: 0.18, stocking: 0.12 });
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
    ['allowedAlleles missing', { alleleWeights: { Rn_Roan: {} }, markingBias: {} }],
    ['markingBias missing', { alleleWeights: { Rn_Roan: {} }, allowedAlleles: {} }],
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
