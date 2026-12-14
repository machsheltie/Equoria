/**
 * Paso Fino has no true dun (Equoria-lzmqh, owner ruling Q-DESK-756 C, 2026-12-14).
 *
 * Old contract (Equoria-hnino): D_Dun allowed D/nd1 (weight 0.04), so about 3.6 in 100 starting horses rolled Bay Dun,
 * Red Dun or Grulla; nd1/nd1 0.1, nd1/nd2 0.15, nd2/nd2 0.71.
 * New ruling: Bay Dun, Red Dun and Grulla leave the starting mix. The D allele is gone from the allowed list and the
 * weights; the three non-dun genotypes keep their proportions (0.1 : 0.15 : 0.71 stated in four places, 1 in all).
 * Existing horses keep their coats (the migration touches only the breeds row).
 * Real DB (equoria_test or its private lane) and the real generator, no mocks.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Paso Fino';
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
    '20261217630000_paso_fino_remove_duns',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Paso Fino.txt'), 'utf8'),
  'Paso Fino.txt',
);

// The row as it stood before this bead.
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.D_Dun = ['D/nd1', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2'];
  previous.alleleWeights.D_Dun = { 'D/nd1': 0.04, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.71 };
  return previous;
};

const dunNames = /dun|grulla|grullo/i;

describe('Paso Fino has no true dun (Equoria-lzmqh)', () => {
  let row;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({ where: { name: breedName }, select: { breedGeneticProfile: true } });
    if (!row) {
      throw new Error(`Breed "${breedName}" is missing from the database.`);
    }
  }, 60000);

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('the seed lists no D allele and gives no weight to one', () => {
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(Object.keys(profile.alleleWeights.D_Dun)).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    const total = Object.values(profile.alleleWeights.D_Dun).reduce((sum, value) => sum + value, 0);
    expect(total).toBeCloseTo(1, 12);
    // Equoria-egmvc: the leftover dun shade tables are gone too (the color audit flags a dun shade with no D allele).
    for (const shade of ['Grulla', 'Red Dun', 'Bay Dun']) {
      expect(profile.shadeBias[shade]).toBeUndefined();
    }
  });

  it('the database row is the seed', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(Object.keys(row.breedGeneticProfile.shadeBias).filter(name => dunNames.test(name))).toEqual([]);
  });

  it('no founder rolls D/nd1 and none is named a dun, Grulla or Red Dun', () => {
    const rng = seededRng(20261218);
    let dunLocus = 0;
    let dunNamed = 0;
    for (let i = 0; i < 40000; i++) {
      const genotype = generateGenotype(profile, rng);
      if (genotype.D_Dun.includes('D')) {
        dunLocus++;
      }
      if (dunNames.test(calculateBreedPhenotype(genotype, profile, rng).colorName)) {
        dunNamed++;
      }
    }
    expect(dunLocus).toBe(0);
    expect(dunNamed).toBe(0);
  });

  it('replays the migration twice on the old row, reaches the seed and leaves other rows alone', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, ${JSON.stringify(priorProfile())}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(migrationSql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name: breedName, breedGeneticProfile: profile },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { allowedAlleles: null, alleleWeights: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.D_Dun).toEqual(profile.alleleWeights.D_Dun);
      expect(result.breedGeneticProfile.allowedAlleles.D_Dun).toEqual(profile.allowedAlleles.D_Dun);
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
