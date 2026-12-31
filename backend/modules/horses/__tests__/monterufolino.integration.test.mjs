/**
 * Monterufolino against the real database (Equoria-3ejh8, Q-DESK-783 A and Q-DESK-682 B): one breed data set. The database row is the
 * seed file; migration 20261217980000 turns the prior row into the seed, run twice. Real DB (equoria_test or its private
 * lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.50, star 0.22, strip 0.14, blaze 0.06, snip 0.08; legsGeneralProbability
 * 0.25, maxLegsMarked 4; leg type weights coronet 0.36, pastern 0.30, sock 0.20, stocking 0.14.
 * New ruling (Italian AIA technical norms: broad head white and medium or high stockings disfavored): broad and high white one 5-point
 * step lower. Face: strip 0.11, blaze 0.04, none 0.55 (star and snip kept). Legs: sock 0.17, stocking 0.12, coronet 0.38,
 * pastern 0.33; per-leg chance and the four-leg cap kept.
 * Chestnut step (Q-DESK-682 B, Black or dark Bay scope): E_Extension e/e 0.25 -> 0.20, E/E 0.30 -> 0.35, E/e kept 0.45.
 *
 * Measured marking coverage (real generator, seeds fixed before any run; each check is 4.2 sampling deviations of its own
 * share): face 400,000 rolls, every face value; leg types 600,000 horses (about 190,000 marks), every type's share of
 * marks; and the mean marked legs per horse (hard-coded 1.0 for 4 legs at 0.25, no cap bites).
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateFaceMarking, generateLegMarkings } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Monterufolino';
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
    '20261217980000_monterufolino_chestnut_and_white_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Monterufolino.txt'), 'utf8'),
  'Monterufolino.txt',
);

const oldExtension = { 'e/e': 0.25, 'E/e': 0.45, 'E/E': 0.3 };
const oldMarkingBias = {
  face: { none: 0.5, star: 0.22, strip: 0.14, blaze: 0.06, snip: 0.08 },
  legsGeneralProbability: 0.25,
  legSpecificProbabilities: { coronet: 0.36, pastern: 0.3, sock: 0.2, stocking: 0.14 },
  maxLegsMarked: 4,
};
const newFace = { none: 0.55, star: 0.22, strip: 0.11, blaze: 0.04, snip: 0.08 };
const newLegTypes = { coronet: 0.38, pastern: 0.33, sock: 0.17, stocking: 0.12 };
const sigmas = 4.2;
const within = (share, p, count) => Math.abs(share - p) < sigmas * Math.sqrt((p * (1 - p)) / count);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.E_Extension = { ...oldExtension };
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Monterufolino in the real database (Equoria-3ejh8)', () => {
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

  it('stores the Chestnut step and the stepped markings; every other coat weight, the leg cap and the derived mean stay', () => {
    const { alleleWeights, appearanceTendencyMeans, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.2, 'E/e': 0.45, 'E/E': 0.35 });
    expect(alleleWeights.A_Agouti['a/a']).toBe(0.4);
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 546, status: 'derived' });
    expect(markingBias.face).toEqual(newFace);
    expect(markingBias.legsGeneralProbability).toBe(0.25);
    expect(markingBias.legSpecificProbabilities).toEqual(newLegTypes);
    expect(markingBias.maxLegsMarked).toBe(4);
  });

  it('no weight moves more than 5 points and both weight sets still sum to 1', () => {
    const extension = profile.alleleWeights.E_Extension;
    for (const key of Object.keys(oldExtension)) {
      expect(Math.abs(extension[key] - oldExtension[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    expect(oldExtension['e/e'] - extension['e/e']).toBeCloseTo(0.05, 10);
    expect(extension['E/e']).toBeGreaterThanOrEqual(0.45);
    expect(Object.values(extension).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(profile.markingBias.face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    for (const key of Object.keys(oldMarkingBias.legSpecificProbabilities)) {
      expect(
        Math.abs(profile.markingBias.legSpecificProbabilities[key] - oldMarkingBias.legSpecificProbabilities[key]),
      ).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(Object.values(profile.markingBias.legSpecificProbabilities).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    const { face, legSpecificProbabilities: legs } = profile.markingBias;
    expect(oldMarkingBias.face.strip + oldMarkingBias.face.blaze - (face.strip + face.blaze)).toBeCloseTo(0.05, 10);
    expect(0.2 + 0.14 - (legs.sock + legs.stocking)).toBeCloseTo(0.05, 10);
  });

  it('the real generator draws the stepped face shares from the seed profile (every face value)', () => {
    const rolls = 400000;
    const faceRng = seededRng(32311);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries({ none: 0.55, star: 0.22, strip: 0.11, blaze: 0.04, snip: 0.08 })) {
      expect([key, within(faceCounts[key] / rolls, p, rolls)]).toEqual([key, true]);
    }
    // The old seed's broad marks would be over these limits: strip 0.14 and blaze 0.06 are far outside 4.2 deviations.
    expect(within(faceCounts.strip / rolls, 0.14, rolls)).toBe(false);
    expect(within(faceCounts.blaze / rolls, 0.06, rolls)).toBe(false);
  });

  it('the real generator draws the stepped leg type shares and the marked-leg rate from the seed profile', () => {
    const horses = 600000;
    const legRng = seededRng(323110);
    const typeCounts = { coronet: 0, pastern: 0, sock: 0, stocking: 0 };
    let marks = 0;
    for (let i = 0; i < horses; i++) {
      for (const leg of Object.values(generateLegMarkings(profile.markingBias, legRng))) {
        if (leg !== 'none') {
          typeCounts[leg]++;
          marks++;
        }
      }
    }
    // Four legs at 0.25, cap four never bites: mean marks per horse 1.0, variance 4 * 0.25 * 0.75 (hard-coded; rate unchanged).
    const meanVariance = 0.75;
    expect(Math.abs(marks / horses - 1)).toBeLessThan(sigmas * Math.sqrt(meanVariance / horses));
    for (const [key, p] of Object.entries(newLegTypes)) {
      expect([key, within(typeCounts[key] / marks, p, marks)]).toEqual([key, true]);
    }
    expect(within(typeCounts.sock / marks, 0.2, marks)).toBe(false);
    expect(within(typeCounts.stocking / marks, 0.14, marks)).toBe(false);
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
    ['null', { markingBias: null }],
  ])('keeps unrelated profile data when the key it sets is %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights).toEqual({ E_Extension: profile.alleleWeights.E_Extension });
      expect(result.breedGeneticProfile.markingBias).toEqual({
        face: profile.markingBias.face,
        legSpecificProbabilities: profile.markingBias.legSpecificProbabilities,
      });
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
// throwaway: run by name for Equoria-lvdh1
