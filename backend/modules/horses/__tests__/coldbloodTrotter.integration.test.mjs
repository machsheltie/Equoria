/**
 * Coldblood Trotter profile parity and the founder color migrations (Equoria-4tzfe, Equoria-wumgt).
 * 4tzfe swapped Black and Chestnut; wumgt (Q-DESK-682 B) redid the change as one 5-point step from
 * the original contract. The 4tzfe migration stays applied and unedited; the wumgt migration sets
 * the current profile, so the replay below starts from the profile 4tzfe left behind.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const file = new URL('../../../data/breeds/Coldblood Trotter.txt', import.meta.url);
const { name, profile, defaultTrait } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Coldblood Trotter.txt');
const migration = new URL(
  '../../../../packages/database/prisma/migrations/20261217260000_coldblood_trotter_one_step_founder_colors/migration.sql',
  import.meta.url,
);

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.35, 'A/a': 0.3342, 'A/A': 0.1486, 'A/At': 0.0743, 'At/At': 0.0093, 'At/a': 0.0836 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 546, status: 'derived' },
  },
};

describe('Coldblood Trotter founder colors (Equoria-4tzfe, Equoria-wumgt)', () => {
  it('loads the seed profile from the database', async () => {
    expect(name).toBe('Coldblood Trotter');
    const row = await prisma.breed.findUniqueOrThrow({ where: { name: 'Coldblood Trotter' } });
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('replays the correction twice on the pre-correction profile and leaves other rows alone', async () => {
    // Old contract (profile left by 4tzfe): Black 35, Chestnut 19.5. New contract: Black 24.5, Chestnut 30. The SQL runs against a temporary table, so the
    // lane seeding that follows the migrations cannot hide an incomplete migration.
    const previous = JSON.parse(JSON.stringify(profile));
    previous.alleleWeights.E_Extension = { 'e/e': 0.195, 'E/e': 0.5202, 'E/E': 0.2848 };
    previous.alleleWeights.A_Agouti = {
      'a/a': 0.4348,
      'A/a': 0.2907,
      'A/A': 0.1292,
      'A/At': 0.0646,
      'At/At': 0.0081,
      'At/a': 0.0726,
    };
    previous.appearanceTendencyMeans.bayBlackDistribution = { value: 549, status: 'derived' };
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
