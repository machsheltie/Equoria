/** Borana profile parity and the Bay founder step migration (Equoria-jpaka). */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const file = new URL('../../../data/breeds/Borana.txt', import.meta.url);
const { name, profile, defaultTrait } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Borana.txt');
const migration = new URL(
  '../../../../packages/database/prisma/migrations/20261217890000_borana_bay_founder_step/migration.sql',
  import.meta.url,
);

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.0718, 'A/a': 0.3713, 'A/A': 0.297, 'A/At': 0.1485, 'At/At': 0.0186, 'At/a': 0.0928 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 534, status: 'derived' },
  },
};

describe('Borana founder colors, Bay step (Equoria-jpaka)', () => {
  it('loads the seed profile from the database', async () => {
    expect(name).toBe('Borana');
    const row = await prisma.breed.findUniqueOrThrow({ where: { name: 'Borana' } });
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('replays the correction twice on the pre-correction profile and leaves other rows alone', async () => {
    // Old contract: Bay family 85.5, Black 9.5, Chestnut 5 percent of draws. The SQL runs against a temporary
    // table, so the lane seeding that follows the migrations cannot hide an incomplete migration.
    const previous = JSON.parse(JSON.stringify(profile));
    previous.alleleWeights.E_Extension = { 'e/e': 0.05, 'E/e': 0.4, 'E/E': 0.55 };
    previous.alleleWeights.A_Agouti = {
      'a/a': 0.1,
      'A/a': 0.36,
      'A/A': 0.288,
      'A/At': 0.144,
      'At/At': 0.018,
      'At/a': 0.09,
    };
    previous.appearanceTendencyMeans.bayBlackDistribution = { value: 533, status: 'derived' };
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
