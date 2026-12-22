/**
 * Auxois against the real database (Equoria-z57yy, Q-DESK-682 B): one breed data set. The database row is the
 * seed file; migration 20261217820000 turns the prior row into the seed, run twice. Real DB (equoria_test or its
 * private lane), no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Auxois';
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
    '20261217820000_auxois_coat_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Auxois.txt'), 'utf8'),
  'Auxois.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.E_Extension = { 'e/e': 0.3, 'E/e': 0.45, 'E/E': 0.25 };
  previous.alleleWeights.A_Agouti = {
    'a/a': 0.2,
    'A/a': 0.36,
    'A/A': 0.224,
    'A/At': 0.112,
    'At/At': 0.014,
    'At/a': 0.09,
  };
  previous.alleleWeights.G_Gray = { 'g/g': 0.9, 'G/g': 0.09, 'G/G': 0.01 };
  previous.alleleWeights.Rn_Roan = { 'rn/rn': 0.78, 'Rn/rn': 0.22 };
  previous.appearanceTendencyMeans.bayBlackDistribution = { value: 539, status: 'derived' };
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.15, 'A/a': 0.384, 'A/A': 0.2368, 'A/At': 0.1184, 'At/At': 0.0148, 'At/a': 0.096 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 539, status: 'derived' },
  },
};

describe('Auxois in the real database (Equoria-z57yy)', () => {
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

  it('stores the one-step Grey, Roan, Chestnut and Black mix and the derived mean that goes with it', () => {
    const { alleleWeights, appearanceTendencyMeans } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.25, 'E/e': 0.48, 'E/E': 0.27 });
    expect(alleleWeights.A_Agouti).toEqual({
      'a/a': 0.15,
      'A/a': 0.3802,
      'A/A': 0.2344,
      'A/At': 0.1184,
      'At/At': 0.0148,
      'At/a': 0.096,
      'A+/A': 0.0024,
      'A+/a': 0.0038,
    });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.045, 'G/G': 0.005 });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.73, 'Rn/rn': 0.27 });
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 537, status: 'derived' });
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
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.E_Extension).toEqual(profile.alleleWeights.E_Extension);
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
