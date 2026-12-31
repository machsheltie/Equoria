/**
 * Poitevin against the real database (Equoria-3756d, Q-DESK-682 B and Q-DESK-783 A): one breed data set. The database row
 * is the seed file; migration 20261217940000 turns the prior row into the seed, run twice. Real DB (equoria_test or its
 * private lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): E_Extension e/e 0.30, E/e 0.42, E/E 0.28; face none 0.55, star 0.22, strip 0.12, blaze
 * 0.04, snip 0.07; legsGeneralProbability 0.20; leg type weights coronet 0.4, pastern 0.3, sock 0.18, stocking 0.12.
 * New ruling: one 5-point step off Chestnut (e/e 0.25, E/e 0.45, E/E 0.30) and the Q-DESK-783 A white step (strip 0.10,
 * blaze 0.03, snip 0.05, none 0.60, star kept; per-leg 0.15). No sex or height rule (the marking roll has none).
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
const breedName = 'Poitevin';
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
    '20261217940000_poitevin_chestnut_and_white_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Poitevin.txt'), 'utf8'),
  'Poitevin.txt',
);

const oldMarkingBias = {
  face: { none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 },
  legsGeneralProbability: 0.2,
  legSpecificProbabilities: { coronet: 0.4, pastern: 0.3, sock: 0.18, stocking: 0.12 },
  maxLegsMarked: 4,
};
const newFace = { none: 0.6, star: 0.22, strip: 0.1, blaze: 0.03, snip: 0.05 };

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.E_Extension = { 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 };
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Poitevin in the real database (Equoria-3756d)', () => {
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

  it('stores the stepped colors and markings; Agouti, Dun, Roan, Grey and the derived mean stay', () => {
    const { alleleWeights, appearanceTendencyMeans, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.25, 'E/e': 0.45, 'E/E': 0.3 });
    expect(alleleWeights.A_Agouti['a/a']).toBe(0.3);
    expect(alleleWeights.D_Dun['nd2/nd2']).toBe(0.6);
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.9, 'G/g': 0.1 });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.95, 'Rn/rn': 0.05 });
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 543, status: 'derived' });
    expect(markingBias.face).toEqual(newFace);
    expect(markingBias.legsGeneralProbability).toBe(0.15);
    expect(markingBias.legSpecificProbabilities).toEqual(oldMarkingBias.legSpecificProbabilities);
    expect(markingBias.maxLegsMarked).toBe(4);
  });

  it('no weight moves more than 5 points and the face weights still sum to 1', () => {
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(profile.markingBias.face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    const oldWhite = ['strip', 'blaze', 'snip'].reduce((sum, key) => sum + oldMarkingBias.face[key], 0);
    const newWhite = ['strip', 'blaze', 'snip'].reduce((sum, key) => sum + profile.markingBias.face[key], 0);
    expect(oldWhite - newWhite).toBeCloseTo(0.05, 10);
    expect(oldMarkingBias.legsGeneralProbability - profile.markingBias.legsGeneralProbability).toBeCloseTo(0.05, 10);
  });

  it('the real generator draws the stepped face and leg shares from the seed profile', () => {
    const rolls = 200000;
    const faceRng = seededRng(36561);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newFace)) {
      const tolerance = 4 * Math.sqrt((p * (1 - p)) / rolls);
      expect([key, Math.abs(faceCounts[key] / rolls - p) < tolerance]).toEqual([key, true]);
    }
    const legRng = seededRng(365610);
    const legRolls = 100000;
    let marked = 0;
    for (let i = 0; i < legRolls; i++) {
      marked += Object.values(generateLegMarkings(profile.markingBias, legRng)).filter(leg => leg !== 'none').length;
    }
    // Each of 4 legs marks at 0.15 (the cap of 4 never binds); the old seed gave 0.20.
    const perLeg = marked / (legRolls * 4);
    expect(Math.abs(perLeg - 0.15)).toBeLessThan(4 * Math.sqrt((0.15 * 0.85) / (legRolls * 4)));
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
    ['null', { alleleWeights: null, markingBias: null }],
  ])('keeps unrelated profile data when the keys it sets are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights.E_Extension).toEqual(profile.alleleWeights.E_Extension);
      expect(result.breedGeneticProfile.markingBias).toEqual({
        face: profile.markingBias.face,
        legsGeneralProbability: profile.markingBias.legsGeneralProbability,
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
