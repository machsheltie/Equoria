/**
 * Dutch Draft progressive Grey, one small step lower (Equoria-7bryy, Q-DESK-682 B). Real database (private lane),
 * real generator, no mocks.
 *
 * Old contract (seed on master): Grey carriers 20% (g/g 0.80, G/g 0.17, G/G 0.03).
 * Evidence: the KVTH draft-horse breed standard lists solid Bay, Black and Chestnut, three stable roans and a RARE
 * Dapple Grey that progresses to white (qualitative, no numbers).
 * New ruling (Q-DESK-682 B): move only in the direction the research shows, one 5-point step, never to a quoted
 * number: Grey carriers 20% -> 15% (g/g 0.85, G/g 0.13, G/G 0.02). Roan, the base colors, markings and shade maps
 * stay. Existing horses keep their coats.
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
const breedName = 'Dutch Draft';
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
    '20261221770000_dutch_draft_colors_correction',
    'migration.sql',
  ),
  'utf8',
);
const { name: parsedName, profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Dutch Draft.txt'), 'utf8'),
  'Dutch Draft.txt',
);

const oldGrey = { 'g/g': 0.8, 'G/g': 0.17, 'G/G': 0.03 };
const newGrey = { 'g/g': 0.85, 'G/g': 0.13, 'G/G': 0.02 };

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.G_Gray = { ...oldGrey };
  return previous;
};

describe('Dutch Draft Grey step (Equoria-7bryy)', () => {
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

  it('reads its own seed file, and the seed and the database row both carry the stepped Grey', () => {
    expect(parsedName).toBe(breedName);
    for (const source of [profile, row.breedGeneticProfile]) {
      for (const [key, weight] of Object.entries(newGrey)) {
        expect(source.alleleWeights.G_Gray[key]).toBeCloseTo(weight, 10);
      }
      expect(source.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('is one small step: Grey carriers fall exactly 5 points, and Roan and the base colors do not move', () => {
    const carriers = weights => weights['G/g'] + weights['G/G'];
    expect(carriers(oldGrey)).toBeCloseTo(0.2, 10);
    expect(carriers(profile.alleleWeights.G_Gray)).toBeCloseTo(0.15, 10);
    expect(Object.values(profile.alleleWeights.G_Gray).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 10);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.85, 'Rn/rn': 0.15 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.5);
  });

  it('the real generator rolls the stepped Grey genotypes from the seed profile', () => {
    const rolls = 200000;
    const rng = seededRng(7842);
    const counts = { 'g/g': 0, 'G/g': 0, 'G/G': 0 };
    for (let i = 0; i < rolls; i++) {
      counts[generateGenotype(profile, rng).G_Gray]++;
    }
    for (const [key, p] of Object.entries(newGrey)) {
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
      expect(result.breedGeneticProfile.alleleWeights).toEqual({ G_Gray: newGrey });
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
