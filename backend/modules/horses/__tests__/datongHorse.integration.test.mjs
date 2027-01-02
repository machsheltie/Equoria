/**
 * Datong horse against the real database (Equoria-3qddn, Q-DESK-682 B): one breed data set. The database row is the seed
 * file; migration 20261218000000 turns the prior row into the seed, run twice. Real DB (equoria_test or its private
 * lane), real genotype generator, no mocks.
 *
 * Old contract (seed on master): Grey allowed only g/g and G/g; G_Gray weights g/g 0.90, G/g 0.10.
 * New ruling: Dot's audit (Gao et al. 2015, Table 1: 8 one-copy and 1 two-copy Grey in 28 Datong horses) puts Grey above
 * 10 percent and shows two-copy Grey in the breed. One 5-point step, never to the sampled 9 of 28: g/g 0.85, G/g 0.13,
 * G/G 0.02 (carriers 15 percent), and G/G is listed as allowed. Leopard Complex and Pattern-1 (3 percent each) have no
 * provenance and stay, recorded as unverified.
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
const breedName = 'Datong horse';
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
    '20261218000000_datong_horse_grey_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Datong horse.txt'), 'utf8'),
  'Datong horse.txt',
);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.G_Gray = { 'g/g': 0.9, 'G/g': 0.1 };
  previous.allowedAlleles.G_Gray = ['g/g', 'G/g'];
  return previous;
};

describe('Datong horse in the real database (Equoria-3qddn)', () => {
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

  it('stores the Grey step with two-copy Grey allowed; Leopard Complex, Pattern-1 and Extension stay', () => {
    const { alleleWeights, allowedAlleles } = row.breedGeneticProfile;
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.85, 'G/g': 0.13, 'G/G': 0.02 });
    expect(allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    // Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes this change). Old contract: a
    // new horse has at most one leopard copy. New contract: it can have two, taken from the share of one copy.
    expect(alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.97, 'LP/lp': 0.029, 'LP/LP': 0.001 });
    expect(alleleWeights.PATN1_Pattern1).toEqual({ 'patn1/patn1': 0.97, 'PATN1/patn1': 0.03 });
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
  });

  it('Grey carriers rise one 5-point step (10 to 15 percent) and the Grey weights sum to 1', () => {
    const weights = profile.alleleWeights.G_Gray;
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(1 - weights['g/g'] - 0.1).toBeCloseTo(0.05, 10);
  });

  it('the real generator draws Grey genotypes from the seed profile, two-copy Grey included', () => {
    const rolls = 200000;
    const rng = seededRng(3011);
    const counts = { 'g/g': 0, 'G/g': 0, 'G/G': 0 };
    for (let i = 0; i < rolls; i++) {
      counts[generateGenotype(profile, rng).G_Gray]++;
    }
    for (const [pair, p] of Object.entries({ 'g/g': 0.85, 'G/g': 0.13, 'G/G': 0.02 })) {
      const tolerance = 4 * Math.sqrt((p * (1 - p)) / rolls);
      expect([pair, Math.abs(counts[pair] / rolls - p) < tolerance]).toEqual([pair, true]);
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

  it.each([
    ['missing', {}],
    ['null', { alleleWeights: null, allowedAlleles: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.G_Gray).toEqual(profile.alleleWeights.G_Gray);
      expect(result.breedGeneticProfile.allowedAlleles.G_Gray).toEqual(profile.allowedAlleles.G_Gray);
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
