/**
 * Alter Real against the real database (Equoria-tta91, Q-DESK-675): one breed data set. The database row is the seed
 * file; migration 20261217700000 turns the prior row into the seed, run twice. Real DB (equoria_test or its private
 * lane), no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Alter Real';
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
    '20261217700000_alter_real_bay_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Alter Real.txt'), 'utf8'),
  'Alter Real.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.G_Gray = { 'g/g': 0.88, 'G/g': 0.105, 'G/G': 0.015 };
  previous.alleleWeights.A_Agouti['a/a'] = 0.1;
  previous.alleleWeights.A_Agouti['A/A'] = 0.3072;
  previous.alleleWeights.A_Agouti['A/At'] = 0.1536;
  previous.alleleWeights.A_Agouti['At/At'] = 0.0192;
  previous.appearanceTendencyMeans.bayBlackDistribution = { value: 535, status: 'derived' };
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { ...profile.alleleWeights.A_Agouti, 'A/A': 0.31552 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 534, status: 'derived' },
  },
};

describe('Alter Real in the real database (Equoria-tta91)', () => {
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
    expect(row.defaultTrait).toBe('Dressage');
  });

  it('stores the one-step Bay mix: Grey 11%, Black 7.4%, Chestnut kept, the rest untouched', () => {
    const { alleleWeights, appearanceTendencyMeans } = row.breedGeneticProfile;
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.89, 'G/g': 0.097, 'G/G': 0.013 });
    expect(alleleWeights.A_Agouti['a/a']).toBe(0.087);
    expect(alleleWeights.A_Agouti['A/A']).toBe(0.31232); // 0.31552 before wild bay (Equoria-j6cg4)
    expect(alleleWeights.A_Agouti['A/At']).toBe(0.15776);
    expect(alleleWeights.A_Agouti['At/At']).toBe(0.01972);
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.04, 'E/e': 0.36, 'E/E': 0.6 });
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 532, status: 'derived' });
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
    ['missing', {}],
    ['null', { alleleWeights: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(replayed.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.G_Gray).toEqual(replayed.alleleWeights.G_Gray);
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
