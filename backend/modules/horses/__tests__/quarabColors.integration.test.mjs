/**
 * Quarab colors against the real database (Equoria-zztft, Q-DESK-946 C): the database row equals the seed, and the data-only
 * migration 20261221860000_quarab_colors_correction, followed by 20261222740000_quarter_horse_and_quarab_colors (Equoria-0r2eu:
 * Silver, W10, W22, SW2, SW3 and SW6 in, W4 out), turns the prior row (the old allowed pairs, weights and shade families) into
 * that seed without touching other rows or other profile keys.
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
const followUpPath = join(
  here,
  '../../../../packages/database/prisma/migrations/20261222740000_quarter_horse_and_quarab_colors/migration.sql',
);
const followUp = existsSync(followUpPath)
  ? readFileSync(followUpPath, 'utf8')
      .replace(/^(BEGIN|COMMIT);$/gm, '')
      .split(/;$/m)
      .filter(statement => statement.includes('UPDATE "breeds"'))
  : [];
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
  ...silverShadeFamilies,
];
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles = JSON.parse(JSON.stringify(oldAllowedAlleles));
  previous.alleleWeights = JSON.parse(JSON.stringify(oldAlleleWeights));
  previous.disallowedCombinations = JSON.parse(JSON.stringify(oldDisallowedCombinations));
  previous.shadeBias = { ...replayedShades };
  for (const family of addedShadeFamilies) {
    delete previous.shadeBias[family];
  }
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const lightStandardDark = { light: 0.3, standard: 0.4, dark: 0.3 };
const replayedShades = {
  ...Object.fromEntries(
    [
      'Bay',
      'Bay Dun',
      'Cremello',
      'Perlino',
      'Gold Champagne',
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
      'Silver Bay',
      'Silver Black',
      'Silver Buckskin',
      'Silver Grulla',
    ].map(family => [family, lightStandardDark]),
  ),
  Chestnut: { light: 0.3, medium: 0.4, dark: 0.3 },
  'Seal Brown': {
    standard: 0.143,
    dark: 0.143,
    light: 0.143,
    sealskin: 0.143,
    black: 0.143,
    mahogany: 0.143,
    chocolate: 0.143,
  },
  Black: { standard: 0.5, faded: 0.5 },
  Palomino: { pale: 0.3, golden: 0.4, copper: 0.3 },
  Buckskin: { cream: 0.3, golden: 0.4, burnished: 0.3 },
  Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
  'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
  'Red Roan': { light: 0.45, standard: 0.35, dark: 0.2 },
  'Blue Roan': { light: 0.4, standard: 0.4, dark: 0.2 },
  'Smoky Black': { standard: 1 },
  'Smoky Cream': { standard: 0.5, dark: 0.5 },
  'Amber Champagne': { light: 0.3, standard: 0.7 },
  'Silver Seal': { light: 0.333, 'brushed bronze': 0.333, burnished: 0.333 },
  'Silver Smoky Black': { steel: 0.5, 'rich black': 0.5 },
  'Silver Amber Champagne': { light: 0.333, medium: 0.333, deep: 0.333 },
  'Silver Classic Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
  'Silver Sable Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
  'Silver Amber Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
  'Silver Classic Cream Champagne': { light: 0.333, silver: 0.333, charcoal: 0.333 },
  'Silver Sable Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
  'Silver Ivory Champagne': { ice: 0.5, peachy: 0.5 },
  'Dominant White': { white: 1 },
};
// Equoria-nmnbp (owner rulings Q-DESK-1207 B and Q-DESK-946 C; they authorise changing this test). Old contract: these
// migrations leave today's brindle gene. New contract: a later migration lets the breed carry it, so these leave it absent.
// Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
// these migrations end at today's Cream, W20, splash and Pearl weights. New contract: a later one sells two copies, so these
// are the values of their own time.
const replayed = {
  ...profile,
  allowedAlleles: {
    ...profile.allowedAlleles,
    A_Agouti: ['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a'],
    BR1_Brindle1: ['n/n'],
  },
  shadeBias: replayedShades,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.25, 'A/a': 0.36, 'A/A': 0.192, 'A/At': 0.096, 'At/At': 0.012, 'At/a': 0.09 },
    BR1_Brindle1: { 'n/n': 1 },
    Cr_Cream: { 'n/n': 0.89, 'n/Cr': 0.11, 'Cr/Cr': 0 },
    W_DominantWhite: { 'w/w': 0.98, 'W3/w': 0.005, 'W10/w': 0.005, 'W22/w': 0.005, 'W20/w': 0.005, 'W20/W20': 0 },
    SW_SplashWhite: {
      'n/n': 0.98,
      'SW1/n': 0.005,
      'SW2/n': 0.005,
      'SW3/n': 0.005,
      'SW6/n': 0.005,
      'SW1/SW1': 0,
    },
    Prl_Pearl: { 'n/n': 0.995, 'n/prl': 0.005, 'prl/prl': 0, 'cr/prl': 0 },
  },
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

  it('the committed migrations are present', () => {
    expect(migrationSql).not.toBe('SELECT 1;');
    expect(followUp).toHaveLength(2);
  });

  it('the database row is exactly the seed profile and default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.defaultTrait).toBe('Reining');
  });

  it('stores the new genes at 0.005, two copies included, and leaves markings, modifiers and ratings alone', () => {
    const { alleleWeights, allowedAlleles, disallowedCombinations, markingBias } = row.breedGeneticProfile;
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: one
    // copy only in a new horse. New contract: some carriers have two; no more horses carry the gene.
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.89, 'n/Cr': 0.1068, 'Cr/Cr': 0.0032 });
    expect(alleleWeights.Prl_Pearl).toEqual({ 'n/n': 0.995, 'n/prl': 0.004, 'prl/prl': 0.001, 'cr/prl': 0 });
    expect(alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.995, 'Ch/n': 0.005, 'Ch/Ch': 0 });
    expect(alleleWeights.W_DominantWhite).toEqual({
      'w/w': 0.98,
      'W3/w': 0.005,
      'W10/w': 0.005,
      'W22/w': 0.005,
      'W20/w': 0.004,
      'W20/W20': 0.001,
    });
    expect(alleleWeights.Z_Silver).toEqual({ 'n/n': 0.995, 'Z/n': 0.005 });
    expect(alleleWeights.SW_SplashWhite).toEqual({
      'n/n': 0.98,
      'SW1/n': 0.004,
      'SW2/n': 0.005,
      'SW3/n': 0.005,
      'SW6/n': 0.005,
      'SW1/SW1': 0.001,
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

  it('replays the migration twice on the old contract, reaches the values of its own time and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        for (const statement of followUp) {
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
      for (const statement of [migrationSql, ...followUp]) {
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
