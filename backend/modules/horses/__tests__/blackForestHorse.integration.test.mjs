/**
 * Black Forest Horse against the real database (Equoria-gfn41, Q-DESK-682 B): one breed data set. The database row is the
 * seed file; migration 20261217880000 turns the prior row into the values it wrote, run twice. Real DB (equoria_test or
 * its private lane), no mocks.
 *
 * Equoria-0x7zy (owner ruling Q-DESK-682 B, which authorises changing this test). Old contract: this migration ends at
 * today's seed, e/e 0.85. New contract: batch 7a later took a second step to e/e 0.9, so the row holds 0.9 and this
 * migration still writes the weights recorded in `replayed`.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Black Forest Horse';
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
    '20261217880000_black_forest_chestnut_silver_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Black Forest Horse.txt'), 'utf8'),
  'Black Forest Horse.txt',
);

// What this migration writes: today's seed with the Extension weights of its own time.
const replayed = {
  ...profile,
  alleleWeights: { ...profile.alleleWeights, E_Extension: { 'e/e': 0.85, 'E/e': 0.12, 'E/E': 0.03 } },
};

// The row as it stood before that bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.E_Extension = { 'e/e': 0.8, 'E/e': 0.16, 'E/E': 0.04 };
  previous.alleleWeights.Z_Silver = { 'n/n': 0.92, 'Z/n': 0.08 };
  return previous;
};

describe('Black Forest Horse in the real database (Equoria-gfn41)', () => {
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

  it('stores the second-step Chestnut mix and the lower Silver carriage, and leaves Agouti and the derived mean alone', () => {
    const { alleleWeights, appearanceTendencyMeans } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.9, 'E/e': 0.08, 'E/E': 0.02 });
    expect(alleleWeights.Z_Silver).toEqual({ 'n/n': 0.97, 'Z/n': 0.03 });
    expect(alleleWeights.A_Agouti['a/a']).toBe(0.3);
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 542, status: 'derived' });
  });

  it('replays the migration twice on the old contract, reaches what it wrote and leaves other rows alone', async () => {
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
      expect(result.breedGeneticProfile.alleleWeights.E_Extension).toEqual(replayed.alleleWeights.E_Extension);
      expect(result.breedGeneticProfile.alleleWeights.Z_Silver).toEqual(profile.alleleWeights.Z_Silver);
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
