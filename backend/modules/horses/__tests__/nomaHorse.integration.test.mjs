/** Noma horse profile parity and correction of existing breed rows (Equoria-kea7f). */
import { describe, it, expect, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const file = new URL('../../../data/breeds/Noma horse.txt', import.meta.url);
const { name, profile, defaultTrait } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Noma horse.txt');
const migration = new URL(
  '../../../../packages/database/prisma/migrations/20261216150000_noma_horse_founder_colors/migration.sql',
  import.meta.url,
);
const sql = readFileSync(migration, 'utf8');

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Noma horse founder profile (Equoria-kea7f)', () => {
  it('loads the corrected seed from the database', async () => {
    const row = await prisma.breed.findUniqueOrThrow({ where: { name } });
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
    expect(row.breedGeneticProfile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.63, 'G/g': 0.32, 'G/G': 0.05 });
  });

  it('replays the correction twice on the pre-audit settings and leaves unrelated rows alone', async () => {
    // Lane seeding runs after migrations. Replay the actual SQL against a temporary table so an
    // incomplete migration cannot be hidden by the seed.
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

  it.each([
    ['missing', {}],
    ['null', { allowedAlleles: null, alleleWeights: null }],
  ])('keeps unrelated profile data when the allele keys are %s', async (_, optional) => {
    const previous = { markingBias: profile.markingBias, ...optional };
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${name}, ${JSON.stringify(previous)}::jsonb)`;
      await tx.$executeRawUnsafe(sql);
      const [row] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(row.breedGeneticProfile).toEqual({
        markingBias: profile.markingBias,
        allowedAlleles: { G_Gray: profile.allowedAlleles.G_Gray },
        alleleWeights: {
          E_Extension: profile.alleleWeights.E_Extension,
          A_Agouti: profile.alleleWeights.A_Agouti,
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
    });
  });
});
