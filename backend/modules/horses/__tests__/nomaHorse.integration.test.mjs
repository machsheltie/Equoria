/**
 * Noma horse profile parity and correction of existing breed rows (Equoria-kea7f, corrected by Equoria-nixgi, five-point
 * cap, then the exact Seal Brown split of Q-DESK-672 in 20261217460000).
 */
import { describe, it, expect, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const file = new URL('../../../data/breeds/Noma horse.txt', import.meta.url);
const { name, profile, defaultTrait } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Noma horse.txt');
const migrationsDir = '../../../../packages/database/prisma/migrations/';
const quotedCountsSql = readFileSync(
  new URL(`${migrationsDir}20261216150000_noma_horse_founder_colors/migration.sql`, import.meta.url),
  'utf8',
);
const firstRedoSql = readFileSync(
  new URL(`${migrationsDir}20261217340000_noma_horse_five_point_step/migration.sql`, import.meta.url),
  'utf8',
);
const sql = readFileSync(
  new URL(`${migrationsDir}20261217450000_noma_horse_five_point_cap/migration.sql`, import.meta.url),
  'utf8',
);
const splitSql = readFileSync(
  new URL(`${migrationsDir}20261217460000_noma_horse_seal_brown_split/migration.sql`, import.meta.url),
  'utf8',
);

afterAll(async () => {
  await prisma.$disconnect();
});

// Replays the actual SQL against a temporary table so an incomplete migration cannot be hidden by the seed
// (lane seeding runs after migrations). Runs every migration twice, in order, and checks the row equals the seed.
const replayTwice = (previous, ...migrations) =>
  prisma.$transaction(async tx => {
    await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
    await tx.$executeRaw`INSERT INTO "breeds" VALUES
      (${name}, ${JSON.stringify(previous)}::jsonb), ('otherBreed', '{}'::jsonb)`;
    for (let pass = 0; pass < 2; pass++) {
      for (const migrationSql of migrations) {
        await tx.$executeRawUnsafe(migrationSql);
      }
      const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
      expect(rows).toEqual([
        { name, breedGeneticProfile: replayed },
        { name: 'otherBreed', breedGeneticProfile: {} },
      ]);
    }
  });

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: these migrations leave today's
// breed file. New contract: a later migration added wild bay, so they leave the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.268, 'A/a': 0.3536, 'A/A': 0.1856, 'A/At': 0.0928, 'At/At': 0.0116, 'At/a': 0.0884 },
  },
};

describe('Noma horse founder profile (Equoria-kea7f, Equoria-nixgi)', () => {
  it('loads the stepped seed from the database', async () => {
    const row = await prisma.breed.findUniqueOrThrow({ where: { name } });
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.breedGeneticProfile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.895, 'G/g': 0.095, 'G/G': 0.01 });
  });

  it('replays the step twice on the Equoria-kea7f settings and leaves unrelated rows alone', async () => {
    const previous = JSON.parse(JSON.stringify(profile));
    previous.alleleWeights.E_Extension = { 'e/e': 0.42, 'E/e': 0.45, 'E/E': 0.13 };
    previous.alleleWeights.A_Agouti = {
      'a/a': 0.5,
      'A/a': 0.37,
      'A/A': 0.026,
      'A/At': 0.012,
      'At/At': 0.002,
      'At/a': 0.09,
    };
    previous.alleleWeights.G_Gray = { 'g/g': 0.63, 'G/g': 0.32, 'G/G': 0.05 };
    await replayTwice(previous, sql, splitSql);
  });

  it('replays the correction twice on the first-redo settings (Bay moved 10 points) and reaches the seed', async () => {
    const previous = JSON.parse(JSON.stringify(profile));
    previous.alleleWeights.E_Extension = { 'e/e': 0.27, 'E/e': 0.42, 'E/E': 0.31 };
    previous.alleleWeights.A_Agouti = {
      'a/a': 0.29,
      'A/a': 0.34,
      'A/A': 0.18,
      'A/At': 0.09,
      'At/At': 0.012,
      'At/a': 0.088,
    };
    previous.alleleWeights.G_Gray = { 'g/g': 0.87, 'G/g': 0.12, 'G/G': 0.01 };
    await replayTwice(previous, sql, splitSql);
  });

  it('replays all three corrections in order on the pre-audit settings and reaches the seed', async () => {
    const previous = JSON.parse(JSON.stringify(profile));
    previous.allowedAlleles.G_Gray = ['g/g', 'G/g'];
    previous.alleleWeights.E_Extension = { 'e/e': 0.2, 'E/e': 0.42, 'E/E': 0.38 };
    previous.alleleWeights.A_Agouti = {
      'a/a': 0.25,
      'A/a': 0.36,
      'A/A': 0.192,
      'A/At': 0.096,
      'At/At': 0.012,
      'At/a': 0.09,
    };
    previous.alleleWeights.G_Gray = { 'g/g': 0.92, 'G/g': 0.08 };
    await replayTwice(previous, quotedCountsSql, firstRedoSql, sql, splitSql);
  });

  it.each([
    ['missing', {}],
    ['null', { allowedAlleles: null, alleleWeights: null }],
  ])('keeps unrelated profile data when the allele keys are %s', async (_, optional) => {
    const previous = { markingBias: profile.markingBias, ...optional };
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${name}, ${JSON.stringify(previous)}::jsonb)`;
      await tx.$executeRawUnsafe(sql);
      await tx.$executeRawUnsafe(splitSql);
      const [row] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(row.breedGeneticProfile).toEqual({
        markingBias: profile.markingBias,
        allowedAlleles: { G_Gray: profile.allowedAlleles.G_Gray },
        alleleWeights: {
          E_Extension: profile.alleleWeights.E_Extension,
          A_Agouti: replayed.alleleWeights.A_Agouti,
          G_Gray: profile.alleleWeights.G_Gray,
        },
      });
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, NULL), (${name}, 'null'::jsonb), (${name}, '[]'::jsonb), (${name}, '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(sql)).toBe(0);
      expect(await tx.$executeRawUnsafe(splitSql)).toBe(0);
    });
  });
});
