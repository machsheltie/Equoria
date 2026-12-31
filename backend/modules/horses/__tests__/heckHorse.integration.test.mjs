/**
 * Heck horse against the real database (Equoria-1k5hh, Q-DESK-682 B): one breed data set. The database row is the seed
 * file; migration 20261217900000 turns the prior row into the seed, run twice. Real DB (equoria_test or its private
 * lane), no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Heck horse';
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
    '20261217900000_heck_horse_grulla_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Heck horse.txt'), 'utf8'),
  'Heck horse.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.A_Agouti = {
    'a/a': 0.5,
    'A/a': 0.28,
    'A/A': 0.096,
    'A/At': 0.048,
    'At/At': 0.006,
    'At/a': 0.07,
  };
  previous.appearanceTendencyMeans.bayBlackDistribution = { value: 551, status: 'derived' };
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.5556, 'A/a': 0.2489, 'A/A': 0.0853, 'A/At': 0.0427, 'At/At': 0.0053, 'At/a': 0.0622 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 552, status: 'derived' },
  },
};

describe('Heck horse in the real database (Equoria-1k5hh)', () => {
  let row;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: breedName },
      select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error(`Breed "${breedName}" is missing from the database.`);
    }
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('stores the one-step Grulla Agouti mix and its derived mean, and leaves Extension and Dun alone', () => {
    const { alleleWeights, appearanceTendencyMeans } = row.breedGeneticProfile;
    expect(alleleWeights.A_Agouti).toEqual({
      'a/a': 0.5556,
      'A/a': 0.2464,
      'A/A': 0.0844,
      'A/At': 0.0427,
      'At/At': 0.0053,
      'At/a': 0.0622,
      'A+/A': 0.0009,
      'A+/a': 0.0025,
    });
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 550, status: 'derived' });
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.1, 'E/e': 0.4, 'E/E': 0.5 });
    expect(alleleWeights.D_Dun).toEqual({ 'D/D': 0.5, 'D/nd1': 0.25, 'D/nd2': 0.25 });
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
    ['alleleWeights missing', {}],
    ['alleleWeights null', { alleleWeights: null }],
    ['appearanceTendencyMeans null', { appearanceTendencyMeans: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(replayed.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.A_Agouti).toEqual(replayed.alleleWeights.A_Agouti);
      expect(result.breedGeneticProfile.appearanceTendencyMeans.bayBlackDistribution).toEqual(
        replayed.appearanceTendencyMeans.bayBlackDistribution,
      );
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
});
// Named for one wide run, never to land (Equoria-dklvd.2).
