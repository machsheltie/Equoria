/** Comtois horse profile parity and the founder color migration (Equoria-fx4xa). */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const file = new URL('../../../data/breeds/Comtois horse.txt', import.meta.url);
const { name, profile, defaultTrait } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Comtois horse.txt');
const migration = new URL(
  '../../../../packages/database/prisma/migrations/20261217010000_comtois_founder_colors_silver_dose/migration.sql',
  import.meta.url,
);

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.2667, 'A/a': 0.352, 'A/A': 0.1877, 'A/At': 0.0939, 'At/At': 0.0117, 'At/a': 0.088 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 543, status: 'derived' },
  },
};

describe('Comtois horse founder colors (Equoria-fx4xa)', () => {
  it('loads the seed profile from the database', async () => {
    expect(name).toBe('Comtois horse');
    const row = await prisma.breed.findUniqueOrThrow({ where: { name: 'Comtois horse' } });
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('replays the correction twice on the pre-correction profile and leaves other rows alone', async () => {
    // Old contract: Chestnut 60, Bay family 28, Silver on 10 percent. The SQL runs against a
    // temporary table, so the lane seeding that follows the migrations cannot hide an incomplete migration.
    const previous = JSON.parse(JSON.stringify(profile));
    previous.alleleWeights.E_Extension = { 'e/e': 0.6, 'E/e': 0.3, 'E/E': 0.1 };
    previous.alleleWeights.A_Agouti = {
      'a/a': 0.3,
      'A/a': 0.336,
      'A/A': 0.1792,
      'A/At': 0.0896,
      'At/At': 0.0112,
      'At/a': 0.084,
    };
    previous.alleleWeights.Z_Silver = { 'n/n': 0.9, 'Z/n': 0.1 };
    previous.appearanceTendencyMeans.bayBlackDistribution = { value: 542, status: 'derived' };
    const sql = readFileSync(migration, 'utf8');
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, ${JSON.stringify(previous)}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(sql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name, breedGeneticProfile: replayed },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, NULL), (${name}, 'null'::jsonb), (${name}, '[]'::jsonb), (${name}, '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(readFileSync(migration, 'utf8'))).toBe(0);
    });
  });
});
