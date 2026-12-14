/** Coldblood Trotter profile parity and the founder color migration (Equoria-4tzfe). */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const file = new URL('../../../data/breeds/Coldblood Trotter.txt', import.meta.url);
const { name, profile, defaultTrait } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Coldblood Trotter.txt');
const migration = new URL(
  '../../../../packages/database/prisma/migrations/20261216180000_coldblood_trotter_founder_colors/migration.sql',
  import.meta.url,
);

describe('Coldblood Trotter founder colors (Equoria-4tzfe)', () => {
  it('loads the seed profile from the database', async () => {
    expect(name).toBe('Coldblood Trotter');
    const row = await prisma.breed.findUniqueOrThrow({ where: { name: 'Coldblood Trotter' } });
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
  });

  it('replays the correction twice on the pre-correction profile and leaves other rows alone', async () => {
    // Old contract: Chestnut 35, Black 19.5. The SQL runs against a temporary table, so the
    // lane seeding that follows the migrations cannot hide an incomplete migration.
    const previous = JSON.parse(JSON.stringify(profile));
    previous.alleleWeights.E_Extension = { 'e/e': 0.35, 'E/e': 0.42, 'E/E': 0.23 };
    previous.alleleWeights.A_Agouti = {
      'a/a': 0.3,
      'A/a': 0.36,
      'A/A': 0.16,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.09,
    };
    previous.appearanceTendencyMeans.bayBlackDistribution = { value: 545, status: 'derived' };
    const sql = readFileSync(migration, 'utf8');
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, ${JSON.stringify(previous)}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(sql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name, breedGeneticProfile: profile },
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
