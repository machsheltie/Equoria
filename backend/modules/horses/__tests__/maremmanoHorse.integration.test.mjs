/**
 * Maremmano against the real database (Equoria-gychy, Q-DESK-760 and Q-DESK-761 B): one breed data set. The
 * database row is the seed file; migration 20261217650000 turns the prior row into the seed, run twice.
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
const breedName = 'Maremmano';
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
    '20261217650000_maremmano_pure_breed_colors',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Maremmano.txt'), 'utf8'),
  'Maremmano.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.G_Gray = ['g/g', 'G/g'];
  previous.allowedAlleles.Rn_Roan = ['rn/rn', 'Rn/rn'];
  previous.alleleWeights.G_Gray = { 'g/g': 0.97, 'G/g': 0.03 };
  previous.alleleWeights.Rn_Roan = { 'rn/rn': 0.96, 'Rn/rn': 0.04 };
  previous.shadeBias['Red Roan'] = { rose: 0.25, cherry: 0.15, rust: 0.1, pinkish: 0.2, amber: 0.2, wine: 0.1 };
  previous.shadeBias['Blue Roan'] = { steel: 0.4, 'cool grey': 0.4, charcoal: 0.2 };
  previous.markingBias.face = { none: 0.4, star: 0.24, strip: 0.16, blaze: 0.1, snip: 0.1 };
  previous.markingBias.legSpecificProbabilities = { coronet: 0.3, pastern: 0.28, sock: 0.24, stocking: 0.18 };
  return previous;
};

describe('Maremmano in the real database (Equoria-gychy)', () => {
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
    expect(row.defaultTrait).toBe('Cutting');
  });

  it('stores the pure-breed colors: no Grey, no Roan, rarer blaze and stocking, the rest untouched', () => {
    const { allowedAlleles, alleleWeights, appearanceTendencyMeans, markingBias, shadeBias } = row.breedGeneticProfile;
    expect(allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(shadeBias['Red Roan']).toBeUndefined();
    expect(shadeBias['Blue Roan']).toBeUndefined();
    expect(markingBias.face.blaze).toBe(0.07);
    expect(markingBias.face.none).toBe(0.43);
    expect(markingBias.legSpecificProbabilities.stocking).toBe(0.13);
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.44, 'E/E': 0.28 });
    expect(alleleWeights.A_Agouti['a/a']).toBe(0.35);
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 546, status: 'derived' });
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
    ['null', { alleleWeights: null, appearanceTendencyMeans: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.G_Gray).toEqual(profile.alleleWeights.G_Gray);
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
