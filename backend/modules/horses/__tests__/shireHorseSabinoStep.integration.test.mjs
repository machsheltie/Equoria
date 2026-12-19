/**
 * Shire horse Sabino 1, one small step lower (Equoria-sa91s, Q-DESK-682 B). Real database (private lane), real
 * generator, no mocks.
 *
 * Old contract (seed on master): Sabino 1 carriers 20% (n/n 0.80, SB1/n 0.20).
 * Evidence: Brooks and Bailey 2005, Reissmann et al. 2016 and Druml et al. 2018 found no molecular Sabino 1 in the
 * Shires they examined, despite sabino-like white (qualitative, no population rate).
 * New ruling (Q-DESK-682 B): move only in the direction the research shows, one 5-point step, never to a quoted
 * number: Sabino 1 carriers 20% -> 15% (n/n 0.85, SB1/n 0.15). Every other locus, the white markings, shade maps and
 * modifiers stay. Existing horses keep their coats.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Shire horse';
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
    '20261222170000_shire_horse_colors_correction',
    'migration.sql',
  ),
  'utf8',
);
const { name: parsedName, profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Shire horse.txt'), 'utf8'),
  'Shire horse.txt',
);

const oldSabino = { 'n/n': 0.8, 'SB1/n': 0.2 };
const newSabino = { 'n/n': 0.85, 'SB1/n': 0.15 };

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.SB1_Sabino1 = { ...oldSabino };
  return previous;
};

describe('Shire horse Sabino 1 step (Equoria-sa91s)', () => {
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

  it('reads its own seed file, and the seed and the database row both carry the stepped Sabino 1', () => {
    expect(parsedName).toBe(breedName);
    for (const source of [profile, row.breedGeneticProfile]) {
      for (const [key, weight] of Object.entries(newSabino)) {
        expect(source.alleleWeights.SB1_Sabino1[key]).toBeCloseTo(weight, 10);
      }
      expect(source.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('is one small step: Sabino 1 carriers fall exactly 5 points, and Grey, Roan, the base colors and the white markings do not move', () => {
    const carriers = weights => weights['SB1/n'];
    expect(carriers(oldSabino)).toBeCloseTo(0.2, 10);
    expect(carriers(profile.alleleWeights.SB1_Sabino1)).toBeCloseTo(0.15, 10);
    expect(Object.values(profile.alleleWeights.SB1_Sabino1).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 10);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.94, 'Rn/rn': 0.06 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.86, 'G/g': 0.14 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.35, 'E/E': 0.6 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.5);
  });

  it('the real generator rolls the stepped Sabino 1 genotypes from the seed profile', () => {
    const rolls = 200000;
    const rng = seededRng(7842);
    const counts = { 'n/n': 0, 'SB1/n': 0 };
    for (let i = 0; i < rolls; i++) {
      counts[generateGenotype(profile, rng).SB1_Sabino1]++;
    }
    for (const [key, p] of Object.entries(newSabino)) {
      expect([key, Math.abs(counts[key] / rolls - p) < 4 * Math.sqrt((p * (1 - p)) / rolls)]).toEqual([key, true]);
    }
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
          { name: breedName, breedGeneticProfile: profile },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it('keeps unrelated profile data when alleleWeights is missing', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights).toEqual({ SB1_Sabino1: newSabino });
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
