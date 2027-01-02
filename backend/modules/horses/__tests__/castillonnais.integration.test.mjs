/** Castillonnais profile parity and correction of existing breed rows (Equoria-al5q2). */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';

const file = new URL('../../../data/breeds/Castillonnais.txt', import.meta.url);
const { name, profile, defaultTrait } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Castillonnais.txt');
const migration = new URL(
  '../../../../packages/database/prisma/migrations/20261216120000_castillonnais_founder_colors/migration.sql',
  import.meta.url,
);

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
// Equoria-dklvd.2 (owner ruling Q-DESK-1327, which authorises changing this test). A later migration sells rare chestnut and black, so the
// Extension weights this one leaves are recorded here too.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    E_Extension: { 'E/e': 0.3814, 'E/E': 0.6186 },
    A_Agouti: { 'A/a': 0.4, 'A/A': 0.32, 'A/At': 0.16, 'At/At': 0.02, 'At/a': 0.1 },
  },
};

describe('Castillonnais founder profile (Equoria-al5q2)', () => {
  it('loads the corrected seed from the database, including on a zero roll', async () => {
    const row = await prisma.breed.findUniqueOrThrow({ where: { name: 'Castillonnais' } });
    expect(row.breedGeneticProfile).toEqual(profile);
    expect(row.defaultTrait).toBe(defaultTrait);
    const lowest = generateGenotype(row.breedGeneticProfile, () => 0);
    expect(lowest.E_Extension).not.toBe('e/e');
    expect(lowest.A_Agouti).not.toBe('a/a');
    expect(row.breedGeneticProfile.markingBias.maxLegsMarked).toBe(1);
  });

  it('replays the correction twice on the pre-audit settings and leaves unrelated rows alone', async () => {
    // Lane seeding runs after migrations. Replay the actual SQL against a temporary table
    // so an incomplete migration cannot be hidden by the subsequent seed.
    const previous = { ...profile, alleleWeights: { ...profile.alleleWeights } };
    previous.alleleWeights.E_Extension = { 'e/e': 0.03, 'E/e': 0.37, 'E/E': 0.6 };
    previous.alleleWeights.A_Agouti = {
      'a/a': 0.1,
      'A/a': 0.36,
      'A/A': 0.288,
      'A/At': 0.144,
      'At/At': 0.018,
      'At/a': 0.09,
    };
    previous.markingBias = {
      face: { none: 0.55, star: 0.22, strip: 0.12, blaze: 0.05, snip: 0.06 },
      legsGeneralProbability: 0.25,
      legSpecificProbabilities: { coronet: 0.38, pastern: 0.3, sock: 0.2, stocking: 0.12 },
      maxLegsMarked: 4,
    };
    const sql = readFileSync(migration, 'utf8');
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, ${JSON.stringify(previous)}::jsonb), ('otherBreed', '{}'::jsonb)`;
      for (let pass = 0; pass < 2; pass++) {
        await tx.$executeRawUnsafe(sql);
        const rows = await tx.$queryRaw`SELECT * FROM "breeds" ORDER BY "name" COLLATE "C"`;
        expect(rows).toEqual([
          { name, breedGeneticProfile: replayed },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { alleleWeights: null }],
  ])('preserves unrelated profile data when alleleWeights is %s', async (_, optionalWeights) => {
    const previous = { allowedAlleles: profile.allowedAlleles, ...optionalWeights };
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${name}, ${JSON.stringify(previous)}::jsonb)`;
      await tx.$executeRawUnsafe(readFileSync(migration, 'utf8'));
      const [row] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(row.breedGeneticProfile).toEqual({
        allowedAlleles: profile.allowedAlleles,
        alleleWeights: {
          E_Extension: replayed.alleleWeights.E_Extension,
          A_Agouti: replayed.alleleWeights.A_Agouti,
        },
        markingBias: profile.markingBias,
      });
    });
  });

  it('leaves non-object profiles untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${name}, NULL), (${name}, 'null'::jsonb), (${name}, '[]'::jsonb), (${name}, '"legacy"'::jsonb)`;
      expect(await tx.$executeRawUnsafe(readFileSync(migration, 'utf8'))).toBe(0);
    });
  });
});
