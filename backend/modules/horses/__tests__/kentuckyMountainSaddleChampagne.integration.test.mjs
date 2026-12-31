/**
 * Kentucky Mountain Saddle one-copy Champagne against the real database (Equoria-c18kq, Q-DESK-681 A): the database row equals the
 * seed, and the data-only migration 20261221920000 turns the prior row (Ch_Champagne n/n only, no Champagne shade sets) into that
 * seed without touching other rows or other keys. A later migration sells two Creams (Equoria-dklvd.1; owner ruling
 * 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract: the database holds at most
 * one Cream. New contract: two as well, from the share of one copy. The replay does not touch Cream. Real database (equoria_test or its private lane), real SQL, no mocks.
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
const breedName = 'Kentucky Mountain Saddle';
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
  '20261221920000_kentucky_mountain_saddle_champagne',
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
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Kentucky Mountain Saddle.txt'), 'utf8'),
  'Kentucky Mountain Saddle.txt',
);
// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). The sixteen sets this migration wrote, by name: a later
// migration added the dun, roan and wild ones, which the replay leaves alone.
const addedShades = [
  'Gold Champagne',
  'Amber Champagne',
  'Classic Champagne',
  'Gold Cream Champagne',
  'Amber Cream Champagne',
  'Classic Cream Champagne',
  'Sable Champagne',
  'Sable Cream Champagne',
  'Ivory Champagne',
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
  previous.allowedAlleles.Ch_Champagne = ['n/n'];
  previous.alleleWeights.Ch_Champagne = { 'n/n': 1 };
  for (const name of addedShades) {
    delete previous.shadeBias[name];
  }
  return previous;
};

// Equoria-2zivy (owner rulings Q-DESK-810 and 2026-12-22, every shade; they authorise changing this test). Old contract: the
// words this migration wrote for the colors below are today's seed. New contract: migration 20261223180000 renames them
// later, so this one still writes the older words recorded here.
const shadesWrittenByMigration = {
  'Sable Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
  'Sable Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
  'Ivory Champagne': { ice: 0.5, peachy: 0.5 },
  'Silver Amber Champagne': { light: 0.333, medium: 0.333, deep: 0.333 },
  'Silver Classic Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
  'Silver Sable Champagne': { faded: 0.333, standard: 0.333, rich: 0.333 },
  'Silver Amber Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
  'Silver Classic Cream Champagne': { light: 0.333, silver: 0.333, charcoal: 0.333 },
  'Silver Sable Cream Champagne': { light: 0.333, rich: 0.333, dark: 0.333 },
  'Silver Ivory Champagne': { ice: 0.5, peachy: 0.5 },
};
const profileAfterMigration = () => ({
  ...profile,
  shadeBias: { ...profile.shadeBias, ...shadesWrittenByMigration },
});

describe('Kentucky Mountain Saddle one-copy Champagne in the real database (Equoria-c18kq)', () => {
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

  it('stores one-copy Champagne at 0.005 with its 16 shade sets and leaves every other locus and marking alone', () => {
    const { allowedAlleles, alleleWeights, markingBias, shadeBias } = row.breedGeneticProfile;
    expect(allowedAlleles.Ch_Champagne).toEqual(['n/n', 'Ch/n']);
    expect(alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.995, 'Ch/n': 0.005 });
    const later = ['Classic Champagne Roan', 'Wild Amber Champagne', 'Wild Amber Cream Champagne'];
    expect(
      Object.keys(shadeBias)
        .filter(name => name.includes('Champagne'))
        .sort(),
    ).toEqual([...addedShades, ...later].sort());
    expect(allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.92, 'n/Cr': 0.0783, 'Cr/Cr': 0.0017 });
    expect(alleleWeights.Z_Silver).toEqual({ 'n/n': 0.85, 'Z/n': 0.15 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.9, 'G/g': 0.1 });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.93, 'Rn/rn': 0.07 });
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
    expect(allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(markingBias.face).toEqual({ none: 0.3, star: 0.24, strip: 0.16, blaze: 0.16, snip: 0.14 });
    expect(markingBias.legsGeneralProbability).toBe(0.4);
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
          { name: breedName, breedGeneticProfile: profileAfterMigration() },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['allowedAlleles missing', { alleleWeights: {}, shadeBias: {} }],
    ['alleleWeights null', { allowedAlleles: {}, alleleWeights: null, shadeBias: {} }],
    ['shadeBias missing', { allowedAlleles: {}, alleleWeights: {} }],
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
