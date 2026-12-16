/**
 * Andalusian against the real database (Equoria-bdfp3, Q-DESK-682 B and Q-DESK-681 A): one breed data set. The
 * database row is the seed file; migration 20261217480000 turns the prior row into the seed, run twice.
 * Real DB (equoria_test or its private lane), no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Andalusian';
const migrationSql = readFileSync(
  join(
    here,
    '..',
    '..',
    '..',
    '..',
    'packages',
    'database',
    'prisma',
    'migrations',
    '20261217480000_andalusian_five_point_color_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Andalusian.txt'), 'utf8'),
  'Andalusian.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.Cr_Cream = ['n/n', 'n/Cr'];
  previous.allowedAlleles.D_Dun = ['nd1/nd1', 'nd1/nd2', 'nd2/nd2'];
  previous.alleleWeights.Cr_Cream = { 'n/n': 0.985, 'n/Cr': 0.015 };
  previous.alleleWeights.D_Dun = { 'nd1/nd1': 0.05, 'nd1/nd2': 0.1, 'nd2/nd2': 0.85 };
  previous.alleleWeights.G_Gray = { 'g/g': 0.3, 'G/g': 0.45, 'G/G': 0.25 };
  previous.markingBias.face = { none: 0.45, star: 0.25, strip: 0.13, blaze: 0.07, snip: 0.1 };
  for (const name of ['Cremello', 'Perlino', 'Smoky Cream']) {
    delete previous.shadeBias[name];
  }
  return previous;
};

// This breed migration predates the shade names of Equoria-rm07z: it writes the earlier labels below (for the colors its
// SQL names), and migration 20261219120000 renames them to the seed's. The seed is the end state, so the row right after
// this migration is the seed with those earlier labels.
const earlierShadeLabels = {
  'Smoky Black': { faded: 0.5, 'rich chocolate': 0.5 },
  Cremello: { ice: 0.5, peachy: 0.5 },
  Perlino: { cream: 0.5, peachy: 0.5 },
  'Smoky Cream': { 'light cream': 0.5, 'dark cream': 0.5 },
  'Bay Pearl': { apricot: 0.4, 'dark brown points': 0.6 },
  'Chestnut Pearl': { 'light pink-apricot': 1 },
  'Black Pearl': { 'light tan': 0.4, 'dark points': 0.6 },
  'Palomino Pearl': { 'pale apricot': 0.5, 'pale mane': 0.5 },
  'Buckskin Pearl': { 'light apricot': 0.4, 'reddish-brown points': 0.6 },
  'Smoky Black Pearl': { 'pale tan': 0.4, 'dark points': 0.6 },
};
const profileAfterMigration = () => ({
  ...profile,
  shadeBias: {
    ...profile.shadeBias,
    ...Object.fromEntries(Object.entries(earlierShadeLabels).filter(([color]) => migrationSql.includes(`"${color}"`))),
  },
});

describe('Andalusian in the real database (Equoria-bdfp3)', () => {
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

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.defaultTrait).toBe('Dressage');
  });

  it('stores the stepped colors: gray 65, face white 50, rare double cream and true dun', () => {
    const { alleleWeights, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.35, 'G/g': 0.42, 'G/G': 0.23 });
    expect(alleleWeights.Cr_Cream['Cr/Cr']).toBe(0.005);
    expect(alleleWeights.D_Dun['D/nd2']).toBe(0.005);
    expect(markingBias.face.none).toBe(0.5);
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
    ['missing', {}],
    ['null', { allowedAlleles: null, alleleWeights: null, markingBias: null, shadeBias: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.G_Gray).toEqual(profile.alleleWeights.G_Gray);
      expect(result.breedGeneticProfile.markingBias.face).toEqual(profile.markingBias.face);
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

  it('is in the public breed list the player picks from, with no odds in the answer', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(Object.keys(listed).sort()).toEqual(['description', 'id', 'name']);
  });
});
