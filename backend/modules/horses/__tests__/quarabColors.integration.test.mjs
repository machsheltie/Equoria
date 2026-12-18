/**
 * Quarab colors against the real database (Equoria-zztft, Q-DESK-946 C): the database row equals the seed, and the data-only
 * migration 20261221860000_quarab_colors_correction turns the prior row (the old allowed pairs, weights and shade families) into that
 * seed without touching other rows or other profile keys.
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
const breedName = 'Quarab';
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
  '20261221860000_quarab_colors_correction',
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
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Quarab.txt'), 'utf8'),
  'Quarab.txt',
);

// The four sections the migration writes, as they were before it (old contract).
const oldAllowedAlleles = {
  E_Extension: ['e/e', 'E/e', 'E/E'],
  A_Agouti: ['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a'],
  Cr_Cream: ['n/n', 'n/Cr'],
  D_Dun: ['D/nd1', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2'],
  Z_Silver: ['n/n'],
  Ch_Champagne: ['n/n'],
  G_Gray: ['g/g', 'G/g'],
  Rn_Roan: ['rn/rn', 'Rn/rn'],
  W_DominantWhite: ['w/w'],
  TO_Tobiano: ['to/to'],
  O_FrameOvero: ['n/n'],
  SB1_Sabino1: ['n/n'],
  SW_SplashWhite: ['n/n'],
  LP_LeopardComplex: ['lp/lp'],
  PATN1_Pattern1: ['patn1/patn1'],
  EDXW: ['n/n'],
  MFSD12_Mushroom: ['N/N'],
  Prl_Pearl: ['n/n'],
  BR1_Brindle1: ['n/n'],
};
const oldAlleleWeights = {
  E_Extension: { 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 },
  A_Agouti: { 'a/a': 0.25, 'A/a': 0.36, 'A/A': 0.192, 'A/At': 0.096, 'At/At': 0.012, 'At/a': 0.09 },
  Cr_Cream: { 'n/n': 0.89, 'n/Cr': 0.11 },
  D_Dun: { 'D/nd1': 0.02, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.73 },
  Z_Silver: { 'n/n': 1 },
  Ch_Champagne: { 'n/n': 1 },
  G_Gray: { 'g/g': 0.82, 'G/g': 0.18 },
  Rn_Roan: { 'rn/rn': 0.97, 'Rn/rn': 0.03 },
  W_DominantWhite: { 'w/w': 1 },
  TO_Tobiano: { 'to/to': 1 },
  O_FrameOvero: { 'n/n': 1 },
  SB1_Sabino1: { 'n/n': 1 },
  SW_SplashWhite: { 'n/n': 1 },
  LP_LeopardComplex: { 'lp/lp': 1 },
  PATN1_Pattern1: { 'patn1/patn1': 1 },
  EDXW: { 'n/n': 1 },
  MFSD12_Mushroom: { 'N/N': 1 },
  Prl_Pearl: { 'n/n': 1 },
  BR1_Brindle1: { 'n/n': 1 },
};
const oldDisallowedCombinations = {};
const addedShadeFamilies = [
  'Cremello',
  'Perlino',
  'Smoky Cream',
  'Gold Champagne',
  'Amber Champagne',
  'Classic Champagne',
  'Gold Cream Champagne',
  'Amber Cream Champagne',
  'Classic Cream Champagne',
  'Gold Champagne Dun',
  'Amber Champagne Dun',
  'Classic Champagne Dun',
  'Bay Pearl',
  'Chestnut Pearl',
  'Black Pearl',
  'Buckskin Pearl',
  'Palomino Pearl',
  'Smoky Black Pearl',
  'Dominant White',
];
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles = JSON.parse(JSON.stringify(oldAllowedAlleles));
  previous.alleleWeights = JSON.parse(JSON.stringify(oldAlleleWeights));
  previous.disallowedCombinations = JSON.parse(JSON.stringify(oldDisallowedCombinations));
  for (const family of addedShadeFamilies) {
    delete previous.shadeBias[family];
  }
  return previous;
};

describe('Quarab colors in the real database (Equoria-zztft)', () => {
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
    expect(row.defaultTrait).toBe('Reining');
  });

  it('stores the new genes at 0.005 and leaves markings, modifiers and ratings alone', () => {
    const { alleleWeights, allowedAlleles, disallowedCombinations, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.995, 'Ch/n': 0.005, 'Ch/Ch': 0 });
    expect(alleleWeights.W_DominantWhite).toEqual({
      'w/w': 0.985,
      'W3/w': 0.005,
      'W4/w': 0.005,
      'W20/w': 0.005,
      'W20/W20': 0,
    });
    expect(alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.995, 'O/n': 0.005 });
    expect(allowedAlleles.O_FrameOvero).toEqual(['n/n', 'O/n']);
    expect(allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(disallowedCombinations).toEqual({ W_DominantWhite: ['W4/W4'] });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.82, 'G/g': 0.18, 'G/G': 0 });
    expect(markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(markingBias.legsGeneralProbability).toBe(0.35);
    expect(row.breedGeneticProfile.booleanModifiersPrevalence.sooty).toBe(0.12);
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
