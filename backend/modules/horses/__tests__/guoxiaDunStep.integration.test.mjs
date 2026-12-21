/**
 * Guoxia true Dun, lowered to 1 in 200 (Equoria-imhdj, Q-DESK-681/682 B). Real database (private lane), real generator,
 * no mocks.
 *
 * Old contract (seed on master): D_Dun D/nd1 0.0205, D/nd2 0.0205, nd1/nd1 0.10, nd1/nd2 0.15, nd2/nd2 0.709 (true Dun
 * carriers 4.1%).
 * Evidence: a whole-genome screen of 52 Chinese ponies, 27 of them Debao, found no Dun allele (Current Biology 2022, TBX3
 * body-size study, PMC8796118, Data S2L); the Debao survey's 3.27% "dun" category (n=856) is phenotype only.
 * New ruling (Q-DESK-681, Q-DESK-682 B): lower, not remove: D/nd1 0.0025, D/nd2 0.0025 (true Dun carriers 0.5%), the
 * freed 3.6 points go to nd2/nd2 0.745. nd1/nd1 0.10 and nd1/nd2 0.15 stay, so the horses with primitive marks and no
 * dilution stay 25%. Roan, tobiano, markings and shade maps stay. Existing horses keep their coats.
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
const breedName = 'Guoxia';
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
    '20261222370000_guoxia_dun_step',
    'migration.sql',
  ),
  'utf8',
);
const { name: parsedName, profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Guoxia.txt'), 'utf8'),
  'Guoxia.txt',
);

const oldDun = { 'D/nd1': 0.0205, 'D/nd2': 0.0205, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.709 };
const newDun = { 'D/nd1': 0.0025, 'D/nd2': 0.0025, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.745 };

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.D_Dun = { ...oldDun };
  return previous;
};

describe('Guoxia Dun step (Equoria-imhdj)', () => {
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

  it('reads its own seed file, and the seed and the database row both carry the lowered Dun', () => {
    expect(parsedName).toBe(breedName);
    for (const source of [profile, row.breedGeneticProfile]) {
      for (const [key, weight] of Object.entries(newDun)) {
        expect(source.alleleWeights.D_Dun[key]).toBeCloseTo(weight, 10);
      }
      expect(source.allowedAlleles.D_Dun).toEqual(['D/nd1', 'D/nd2', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('lowers true Dun 4.1% -> 0.5%, gives the 3.6 points to nd2/nd2, and leaves nd1, Roan, Tobiano and Grey alone', () => {
    const carriers = weights => weights['D/nd1'] + weights['D/nd2'];
    expect(carriers(oldDun)).toBeCloseTo(0.041, 10);
    expect(carriers(profile.alleleWeights.D_Dun)).toBeCloseTo(0.005, 10);
    expect(Object.values(profile.alleleWeights.D_Dun).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 10);
    expect(profile.alleleWeights.D_Dun['nd2/nd2'] - oldDun['nd2/nd2']).toBeCloseTo(0.036, 10);
    expect(profile.alleleWeights.D_Dun['nd1/nd1'] + profile.alleleWeights.D_Dun['nd1/nd2']).toBeCloseTo(0.25, 10);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.9702, 'Rn/rn': 0.0298 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.9813, 'TO/to': 0.0187 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.8393, 'G/g': 0.1557, 'G/G': 0.005 });
  });

  it('the real generator rolls the lowered Dun genotypes from the database profile', () => {
    const rolls = 600000;
    const rng = seededRng(7843);
    const counts = Object.fromEntries(Object.keys(newDun).map(key => [key, 0]));
    for (let i = 0; i < rolls; i++) {
      counts[generateGenotype(row.breedGeneticProfile, rng).D_Dun]++;
    }
    for (const [key, p] of Object.entries(newDun)) {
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
      expect(result.breedGeneticProfile.alleleWeights).toEqual({ D_Dun: newDun });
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
