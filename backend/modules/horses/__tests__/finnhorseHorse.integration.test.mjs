/**
 * Finnhorse against the real database (Equoria-3x5ap, Dot's color audit; Q-DESK-681 A, 684, 760): one breed data set. The
 * database row is the seed file; migration 20261218010000 turns the prior row into the seed, run twice. Real DB
 * (equoria_test or its private lane), real genotype generator, no mocks.
 *
 * Old contract (seed on master): SB1_Sabino1 n/n 0.90, SB1/n 0.10, allowed n/n and SB1/n; W_DominantWhite w/w 1.0, allowed
 * w/w only.
 * New ruling: no Sabino 1 (59 selected high-white Finnhorses and 10 controls carried none; no stand-in gene); W20 a very
 * rare roll (W20/w 0.005, W20/W20 allowed at weight 0). Everything else in the profile stays.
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
const breedName = 'Finnhorse';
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
    '20261218010000_finnhorse_sabino_removed_w20_rare',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Finnhorse.txt'), 'utf8'),
  'Finnhorse.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.allowedAlleles.SB1_Sabino1 = ['n/n', 'SB1/n'];
  previous.alleleWeights.SB1_Sabino1 = { 'n/n': 0.9, 'SB1/n': 0.1 };
  previous.allowedAlleles.W_DominantWhite = ['w/w'];
  previous.alleleWeights.W_DominantWhite = { 'w/w': 1 };
  return previous;
};

// Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
// this migration ends at today's seed. New contract: a later one sells two copies, so these are the values of its own time.
const written = {
  ...profile,
  alleleWeights: { ...profile.alleleWeights, W_DominantWhite: { 'w/w': 0.995, 'W20/w': 0.005, 'W20/W20': 0 } },
};

describe('Finnhorse in the real database (Equoria-3x5ap)', () => {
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

  it('stores no Sabino 1 and a very rare W20; Splash White, Silver, Cream, Grey, Roan and markings stay', () => {
    const { allowedAlleles, alleleWeights, markingBias } = row.breedGeneticProfile;
    expect(allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: W20,
    // Splash White 1 and Cream in one copy only. New contract: some carriers have two; no more horses carry any of them.
    expect(alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.97, 'SW1/n': 0.029, 'SW1/SW1': 0.001 });
    expect(alleleWeights.Z_Silver).toEqual({ 'n/n': 0.94, 'Z/n': 0.06 });
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.97, 'n/Cr': 0.029, 'Cr/Cr': 0.001 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.97, 'G/g': 0.03 });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.97, 'Rn/rn': 0.03 });
    expect(markingBias.face).toEqual({ none: 0.3, star: 0.24, strip: 0.16, blaze: 0.16, snip: 0.14 });
    expect(markingBias.legsGeneralProbability).toBe(0.45);
  });

  it('the real generator rolls no Sabino 1 and W20 about 1 in 200 from the stored profile', () => {
    const rolls = 100000;
    const rng = seededRng(37501);
    let sabino = 0;
    let w20 = 0;
    let doubleW20 = 0;
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(row.breedGeneticProfile, rng);
      if (genotype.SB1_Sabino1 !== 'n/n') {
        sabino++;
      }
      if (genotype.W_DominantWhite === 'W20/w') {
        w20++;
      }
      if (genotype.W_DominantWhite === 'W20/W20') {
        doubleW20++;
      }
      expect(['w/w', 'W20/w', 'W20/W20']).toContain(genotype.W_DominantWhite);
    }
    expect(sabino).toBe(0);
    for (const [carriers, p] of [
      [w20, 0.004],
      [doubleW20, 0.001],
    ]) {
      expect(Math.abs(carriers / rolls - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / rolls));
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
          { name: breedName, breedGeneticProfile: written },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { alleleWeights: null, allowedAlleles: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ markingBias: profile.markingBias, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.markingBias).toEqual(profile.markingBias);
      expect(result.breedGeneticProfile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
      expect(result.breedGeneticProfile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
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
