/**
 * American Paint Horse colors against the real database (Equoria-r7v45): the database row equals the seed, and the
 * data-only migration 20261222850000_american_paint_horse_colors turns the prior row (the old allowed pairs, weights,
 * bay-black mean and shade families) into that seed without touching other rows or other profile keys.
 * Real database (equoria_test or its private lane), real SQL, no mocks.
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
const breedName = 'American Paint Horse';
const migrationPath = join(
  here,
  '../../../../packages/database/prisma/migrations/20261222850000_american_paint_horse_colors/migration.sql',
);
// Before the migration exists, SELECT 1 keeps the RED run an assertion failure rather than a file-load error. The file wraps
// itself in BEGIN/COMMIT; the test already runs inside a transaction, and a prepared statement takes one command.
const statements = existsSync(migrationPath)
  ? readFileSync(migrationPath, 'utf8')
      .replace(/^(BEGIN|COMMIT);$/gm, '')
      .split(/;$/m)
      .filter(statement => statement.includes('UPDATE "breeds"'))
  : ['SELECT 1'];
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'American Paint Horse.txt'), 'utf8'),
  'American Paint Horse.txt',
);

// What the migration writes, as it was before it (old contract).
const oldAllowedAlleles = {
  Z_Silver: ['n/n'],
  W_DominantWhite: ['w/w', 'W4/w', 'W10/w', 'W20/w', 'W20/W20'],
  SW_SplashWhite: ['n/n', 'SW1/n', 'SW1/SW1', 'SW2/n', 'SW2/SW2'],
};
const oldAlleleWeights = {
  E_Extension: { 'e/e': 0.45, 'E/e': 0.4, 'E/E': 0.15 },
  A_Agouti: { 'a/a': 0.45, 'A/a': 0.28, 'A/A': 0.128, 'A/At': 0.064, 'At/At': 0.008, 'At/a': 0.07 },
  Z_Silver: { 'n/n': 1 },
  W_DominantWhite: { 'w/w': 0.988, 'W4/w': 0.004, 'W10/w': 0.004, 'W20/w': 0.004 },
  SB1_Sabino1: { 'n/n': 0.65, 'SB1/n': 0.35 },
  SW_SplashWhite: { 'n/n': 0.85, 'SW1/n': 0.1, 'SW2/n': 0.05 },
};
const silverShadeFamilies = [
  'Silver Bay',
  'Silver Black',
  'Silver Buckskin',
  'Silver Seal',
  'Silver Smoky Black',
  'Silver Grulla',
  'Silver Amber Champagne',
  'Silver Classic Champagne',
  'Silver Sable Champagne',
  'Silver Amber Cream Champagne',
  'Silver Classic Cream Champagne',
  'Silver Sable Cream Champagne',
  'Silver Ivory Champagne',
];
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  Object.assign(previous.allowedAlleles, JSON.parse(JSON.stringify(oldAllowedAlleles)));
  Object.assign(previous.alleleWeights, JSON.parse(JSON.stringify(oldAlleleWeights)));
  previous.appearanceTendencyMeans.bayBlackDistribution = { value: 549, status: 'derived' };
  for (const family of silverShadeFamilies) {
    delete previous.shadeBias[family];
  }
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
// Equoria-2zivy (owner rulings Q-DESK-810 and 2026-12-22, every shade; they authorise changing this test). Old contract: the
// words this migration wrote for the colors below are today's seed. New contract: migration 20261223180000 renames them
// later, so this one still writes the older words recorded here.
// Equoria-izb82 and Equoria-tm7x6 (owner rulings Q-DESK-1040 C and Q-DESK-1041 A; they authorise changing this test). Old
// contract: the Sabino 1 and white weights this migration wrote are today's seed. New contract: migration 20261223211000
// changes both later, so this one still writes the older weights recorded here.
const replayed = {
  ...profile,
  shadeBias: {
    ...profile.shadeBias,
    'Silver Seal': { light: 0.333, 'brushed bronze': 0.333, burnished: 0.333 },
    'Silver Smoky Black': { steel: 0.5, 'rich black': 0.5 },
    'Silver Amber Champagne': { light: 0.333, medium: 0.333, deep: 0.333 },
    'Silver Classic Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
    'Silver Sable Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
    'Silver Amber Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
    'Silver Classic Cream Champagne': { light: 0.333, silver: 0.333, charcoal: 0.333 },
    'Silver Sable Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
    'Silver Ivory Champagne': { ice: 0.5, peachy: 0.5 },
  },
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.395, 'A/a': 0.308, 'A/A': 0.1408, 'A/At': 0.0704, 'At/At': 0.0088, 'At/a': 0.077 },
    W_DominantWhite: { 'w/w': 0.987, 'W10/w': 0.004, 'W22/w': 0.005, 'W20/w': 0.004 },
    SB1_Sabino1: { 'n/n': 0.7, 'SB1/n': 0.3 },
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
    // this migration ends at today's seed. New contract: a later one sells two copies, so these are the values of its own time.
    SW_SplashWhite: { 'n/n': 0.835, 'SW1/n': 0.1, 'SW2/n': 0.05, 'SW3/n': 0.005, 'SW5/n': 0.005, 'SW6/n': 0.005 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 548, status: 'derived' },
  },
};

describe('American Paint Horse colors in the real database (Equoria-r7v45)', () => {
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
    expect(statements).toHaveLength(1);
  });

  it('the database row is exactly the seed profile and default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.defaultTrait).toBe('Western Pleasure');
  });

  it('stores the approved weights, with W4 gone and the new genes at 0.005', () => {
    const { alleleWeights, allowedAlleles, appearanceTendencyMeans } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.5, 'E/e': 0.364, 'E/E': 0.136 });
    expect(alleleWeights.A_Agouti).toEqual({
      'a/a': 0.395,
      'A/a': 0.3049,
      'A/A': 0.1394,
      'A/At': 0.0704,
      'At/At': 0.0088,
      'At/a': 0.077,
      'A+/A': 0.0014,
      'A+/a': 0.0031,
    });
    expect(alleleWeights.Z_Silver).toEqual({ 'n/n': 0.995, 'Z/n': 0.005 });
    // Old contract: w/w 0.987 and W20/w 0.004; Sabino 1 0.7 and 0.3 (Q-DESK-1041 A, Q-DESK-1040 C).
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: one copy
    // only in a new horse. New contract: some carriers have two; no more horses carry it.
    expect(alleleWeights.W_DominantWhite).toEqual({
      'w/w': 0.941,
      'W10/w': 0.004,
      'W22/w': 0.005,
      'W20/w': 0.049,
      'W20/W20': 0.001,
    });
    expect(alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.995, 'SB1/n': 0.005 });
    expect(alleleWeights.SW_SplashWhite).toEqual({
      'n/n': 0.835,
      'SW1/n': 0.0974,
      'SW2/n': 0.05,
      'SW3/n': 0.005,
      'SW5/n': 0.005,
      'SW6/n': 0.005,
      'SW1/SW1': 0.0026,
    });
    // Not part of this correction.
    expect(alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.62, 'TO/to': 0.32, 'TO/TO': 0.06 });
    expect(alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.8, 'O/n': 0.2 });
    expect(allowedAlleles.W_DominantWhite).not.toContain('W4/w');
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 545, status: 'derived' });
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        for (const statement of statements) {
          await tx.$executeRawUnsafe(statement);
        }
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: replayed },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb)`;
      for (const statement of statements) {
        expect(await tx.$executeRawUnsafe(statement)).toBe(0);
      }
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
