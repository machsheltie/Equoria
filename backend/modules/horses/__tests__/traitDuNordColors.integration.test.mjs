/**
 * Trait du Nord against the real database (Equoria-oc271; Q-DESK-682 B, Q-DESK-760): one breed data set. The database row is
 * the seed file; migration 20261222630000 turns the prior row into the seed, run twice. Real DB (equoria_test or its private
 * lane), no mocks.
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
const breedName = 'Trait du Nord';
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
    '20261222630000_trait_du_nord_colors',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Trait du Nord.txt'), 'utf8'),
  'Trait du Nord.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.E_Extension = { 'e/e': 0.25, 'E/e': 0.45, 'E/E': 0.3 };
  previous.alleleWeights.A_Agouti = {
    'a/a': 0.2,
    'A/a': 0.4,
    'A/A': 0.192,
    'A/At': 0.096,
    'At/At': 0.012,
    'At/a': 0.1,
  };
  previous.allowedAlleles.D_Dun = ['D/nd1', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2'];
  previous.alleleWeights.D_Dun = { 'D/nd1': 0.02, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.73 };
  previous.allowedAlleles.G_Gray = ['g/g', 'G/g'];
  previous.alleleWeights.G_Gray = { 'g/g': 0.97, 'G/g': 0.03 };
  previous.booleanModifiersPrevalence.rabicano = 0.06;
  Object.assign(previous.shadeBias, {
    Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
    'Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
    'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
  });
  previous.appearanceTendencyMeans.bayBlackDistribution = { value: 540, status: 'derived' };
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.25, 'A/a': 0.375, 'A/A': 0.18, 'A/At': 0.09, 'At/At': 0.01125, 'At/a': 0.09375 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 543, status: 'derived' },
  },
};

describe('Trait du Nord in the real database (Equoria-oc271)', () => {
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
  });

  it('replays the migration twice on the old contract, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C" DESC`;
        expect(rows).toEqual([
          { name: 'otherBreed', breedGeneticProfile: {} },
          { name: breedName, breedGeneticProfile: replayed },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { allowedAlleles: null, alleleWeights: null, booleanModifiersPrevalence: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ shadeBias: profile.shadeBias, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.shadeBias).toEqual(replayed.shadeBias);
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual({ rabicano: 0 });
      expect(result.breedGeneticProfile.appearanceTendencyMeans).toBeUndefined();
      for (const locus of ['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray']) {
        expect(result.breedGeneticProfile.alleleWeights[locus]).toEqual(replayed.alleleWeights[locus]);
      }
      for (const locus of ['D_Dun', 'G_Gray']) {
        expect(result.breedGeneticProfile.allowedAlleles[locus]).toEqual(replayed.allowedAlleles[locus]);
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

  it('is in the public breed list the player picks from, with no odds in the answer', async () => {
    const res = await request(app).get('/api/v1/breeds');
    expect(res.status).toBe(200);
    const listed = res.body.data.find(breed => breed.name === breedName);
    expect(listed).toBeDefined();
    expect(Object.keys(listed).sort()).toEqual(['description', 'id', 'name']);
  });
});
