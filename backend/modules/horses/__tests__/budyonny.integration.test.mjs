/** Budyonny profile parity and the founder color migration (Equoria-juw85). */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const file = new URL('../../../data/breeds/Budyonny.txt', import.meta.url);
const { name, profile, defaultTrait } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Budyonny.txt');
const migration = new URL(
  '../../../../packages/database/prisma/migrations/20261217030000_budyonny_founder_colors/migration.sql',
  import.meta.url,
);

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
// Equoria-70csq (owner ruling Q-DESK-682 B; authorises changing this test). Old contract: this migration leaves today's
// Extension weights. New contract: batch 7a later moved them, so this one still writes the weights recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    E_Extension: { 'e/e': 0.55, 'E/e': 0.315, 'E/E': 0.135 },
    A_Agouti: { 'a/a': 0.2223, 'A/a': 0.3733, 'A/A': 0.1991, 'A/At': 0.0996, 'At/At': 0.0124, 'At/a': 0.0933 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 542, status: 'derived' },
  },
};

describe('Budyonny founder colors (Equoria-juw85)', () => {
  it('loads the seed profile from the database', async () => {
    expect(name).toBe('Budyonny');
    const row = await prisma.breed.findUniqueOrThrow({ where: { name: 'Budyonny' } });
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('replays the correction twice on the pre-correction profile and leaves other rows alone', async () => {
    // Old contract: Chestnut 50, Black 15, Grey 10.
    const previous = JSON.parse(JSON.stringify(profile));
    previous.alleleWeights.E_Extension = { 'e/e': 0.5, 'E/e': 0.35, 'E/E': 0.15 };
    previous.alleleWeights.A_Agouti = {
      'a/a': 0.3,
      'A/a': 0.336,
      'A/A': 0.1792,
      'A/At': 0.0896,
      'At/At': 0.0112,
      'At/a': 0.084,
    };
    previous.alleleWeights.G_Gray = { 'g/g': 0.9, 'G/g': 0.085, 'G/G': 0.015 };
    previous.appearanceTendencyMeans.bayBlackDistribution = { value: 544, status: 'derived' };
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
