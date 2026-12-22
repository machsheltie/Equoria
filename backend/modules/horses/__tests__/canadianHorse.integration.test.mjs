/** Canadian horse profile parity and the Black founder step migration (Equoria-jpvze). */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const file = new URL('../../../data/breeds/Canadian horse.txt', import.meta.url);
const { name, profile, defaultTrait } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Canadian horse.txt');
const migration = new URL(
  '../../../../packages/database/prisma/migrations/20261217420000_canadian_horse_black_founder_step/migration.sql',
  import.meta.url,
);

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.5991, 'A/a': 0.2138, 'A/A': 0.0855, 'A/At': 0.0428, 'At/At': 0.0053, 'At/a': 0.0535 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 553, status: 'derived' },
  },
};

describe('Canadian horse founder colors, Black step (Equoria-jpvze)', () => {
  it('loads the seed profile from the database', async () => {
    expect(name).toBe('Canadian horse');
    const row = await prisma.breed.findUniqueOrThrow({ where: { name: 'Canadian horse' } });
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('replays the correction twice on the pre-correction profile and leaves other rows alone', async () => {
    // Old contract: Black 44, Bay family 36, Chestnut 20 percent of draws. The SQL runs against a
    // temporary table, so the lane seeding that follows the migrations cannot hide an incomplete migration.
    const previous = JSON.parse(JSON.stringify(profile));
    previous.alleleWeights.E_Extension = { 'e/e': 0.2, 'E/e': 0.42, 'E/E': 0.38 };
    previous.alleleWeights.A_Agouti = {
      'a/a': 0.55,
      'A/a': 0.24,
      'A/A': 0.096,
      'A/At': 0.048,
      'At/At': 0.006,
      'At/a': 0.06,
    };
    previous.appearanceTendencyMeans.bayBlackDistribution = { value: 550, status: 'derived' };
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
