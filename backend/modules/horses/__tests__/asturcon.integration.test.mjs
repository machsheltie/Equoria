/**
 * Asturcón against the real database (Equoria-ogbfd, Q-DESK-682 B and Q-DESK-783 A): one breed data set. The database row is
 * the seed file; migration 20261218060000 turns the prior row into the seed, run twice. Real DB (equoria_test or its private
 * lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): E_Extension e/e 0.10, E/e 0.40, E/E 0.50; A_Agouti a/a 0.80, A/a 0.12, A/A 0.032, A/At 0.016,
 * At/At 0.002, At/a 0.03; bayBlackDistribution 557; face none 0.62, star 0.28, strip 0.05, blaze 0.02, snip 0.03;
 * legsGeneralProbability 0.20; leg types coronet 0.40, pastern 0.30, sock 0.18, stocking 0.12; maxLegsMarked 4.
 * New ruling: Chestnut 10 -> 5 points (e/e 0.05, E/e 0.45), Bay with Seal Brown 18 -> 22.8 (a/a 0.76, A copies keep the 80 / 20
 * split), derived mean 556; white one small step: strip 0.04, blaze 0.015, snip 0.025, none 0.64, star kept, per-leg 0.15.
 *
 * Measured marking coverage (real generator, seeds fixed before any run; each check is 4.2 sampling deviations of its own
 * share): face 400,000 rolls, every face value; marked legs per horse 100,000 horses of four legs (the cap of 4 never binds).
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
const breedName = 'Asturcón';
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
    '20261218060000_asturcon_chestnut_and_white_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Asturcón.txt'), 'utf8'),
  'Asturcón.txt',
);

const sigmas = 4.2;
const within = (share, p, count) => Math.abs(share - p) < sigmas * Math.sqrt((p * (1 - p)) / count);
const oldExtension = { 'e/e': 0.1, 'E/e': 0.4, 'E/E': 0.5 };
const oldAgouti = { 'a/a': 0.8, 'A/a': 0.12, 'A/A': 0.032, 'A/At': 0.016, 'At/At': 0.002, 'At/a': 0.03 };
const oldMarkingBias = {
  face: { none: 0.62, star: 0.28, strip: 0.05, blaze: 0.02, snip: 0.03 },
  legsGeneralProbability: 0.2,
  legSpecificProbabilities: { coronet: 0.4, pastern: 0.3, sock: 0.18, stocking: 0.12 },
  maxLegsMarked: 4,
};
const newExtension = { 'e/e': 0.05, 'E/e': 0.45, 'E/E': 0.5 };
const newAgouti = {
  'a/a': 0.76,
  'A/a': 0.1426,
  'A/A': 0.038,
  'A/At': 0.0192,
  'At/At': 0.0024,
  'At/a': 0.036,
  'A+/A': 0.0004,
  'A+/a': 0.0014,
};
const newFace = { none: 0.64, star: 0.28, strip: 0.04, blaze: 0.015, snip: 0.025 };

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.E_Extension = { ...oldExtension };
  previous.alleleWeights.A_Agouti = { ...oldAgouti };
  previous.appearanceTendencyMeans.bayBlackDistribution = { value: 557, status: 'derived' };
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.76, 'A/a': 0.144, 'A/A': 0.0384, 'A/At': 0.0192, 'At/At': 0.0024, 'At/a': 0.036 },
  },
  appearanceTendencyMeans: {
    ...profile.appearanceTendencyMeans,
    bayBlackDistribution: { value: 556, status: 'derived' },
  },
};

describe('Asturcón in the real database (Equoria-ogbfd)', () => {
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

  it('stores the Chestnut and Bay step and the stepped markings; rabicano, shades, the leg type mix and the cap stay', () => {
    const { alleleWeights, appearanceTendencyMeans, markingBias, booleanModifiersPrevalence, shadeBias } =
      row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual(newExtension);
    expect(alleleWeights.A_Agouti).toEqual(newAgouti);
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 554, status: 'derived' });
    expect(markingBias.face).toEqual(newFace);
    expect(markingBias.legsGeneralProbability).toBe(0.15);
    expect(markingBias.legSpecificProbabilities).toEqual(oldMarkingBias.legSpecificProbabilities);
    expect(markingBias.maxLegsMarked).toBe(4);
    expect(booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.05, pangare: 0.05, rabicano: 0.03 });
    // Every bay shade in every bay breed (owner rulings 2026-12-17 and 2026-12-22, Equoria-j6cg4).
    expect(shadeBias.Bay).toEqual({ standard: 0.49, light: 0.09, blood: 0.12, copper: 0.09, dark: 0.16, honey: 0.05 });
  });

  it('no weight moves more than 5 points, every weight set sums to 1, and the A copies keep the 80 / 20 split', () => {
    for (const [now, before] of [
      [profile.alleleWeights.E_Extension, oldExtension],
      [replayed.alleleWeights.A_Agouti, oldAgouti],
    ]) {
      for (const key of Object.keys(before)) {
        expect(Math.abs(now[key] - before[key])).toBeLessThanOrEqual(0.05 + 1e-9);
      }
      expect(Object.values(now).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    }
    expect(oldExtension['e/e'] - profile.alleleWeights.E_Extension['e/e']).toBeCloseTo(0.05, 10);
    // The step itself, before wild bay came out of plain bay.
    const a = replayed.alleleWeights.A_Agouti;
    const aCopies = 2 * a['A/A'] + a['A/At'] + a['A/a'];
    const atCopies = a['A/At'] + 2 * a['At/At'] + a['At/a'];
    expect(atCopies / (aCopies + atCopies)).toBeCloseTo(0.2, 10);
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(profile.markingBias.face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    const face = profile.markingBias.face;
    expect(Object.values(face).reduce((a2, b) => a2 + b, 0)).toBeCloseTo(1, 10);
    // Every white face weight went down, the star stayed, and the leg chance fell one 5-point step.
    for (const key of ['strip', 'blaze', 'snip']) {
      expect(face[key]).toBeLessThan(oldMarkingBias.face[key]);
      expect(face[key]).toBeGreaterThan(0);
    }
    expect(face.star).toBe(oldMarkingBias.face.star);
    expect(oldMarkingBias.legsGeneralProbability - profile.markingBias.legsGeneralProbability).toBeCloseTo(0.05, 10);
  });

  it('the real generator draws the stepped face and leg shares from the seed profile', () => {
    const rolls = 400000;
    const faceRng = seededRng(20261511);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newFace)) {
      expect([key, within(faceCounts[key] / rolls, p, rolls)]).toEqual([key, true]);
    }

    const legRng = seededRng(20261512);
    const legRolls = 100000;
    let marked = 0;
    for (let i = 0; i < legRolls; i++) {
      const legs = generateLegMarkings(profile.markingBias, legRng);
      marked += Object.values(legs).filter(leg => leg !== 'none').length;
    }
    // Each of 4 legs marks at 0.15 (the cap of 4 never binds); the old seed gave 0.20.
    expect(within(marked / (legRolls * 4), 0.15, legRolls * 4)).toBe(true);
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
          { name: breedName, breedGeneticProfile: replayed },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { markingBias: null, alleleWeights: null, appearanceTendencyMeans: null }],
  ])('keeps unrelated profile data when the optional keys are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(replayed.booleanModifiersPrevalence);
      // The migration sets only the keys it owns, so a row without them gains just those.
      expect(result.breedGeneticProfile.markingBias).toEqual({
        face: profile.markingBias.face,
        legsGeneralProbability: profile.markingBias.legsGeneralProbability,
      });
      expect(result.breedGeneticProfile.alleleWeights).toEqual({
        E_Extension: profile.alleleWeights.E_Extension,
        A_Agouti: replayed.alleleWeights.A_Agouti,
      });
      expect(result.breedGeneticProfile.appearanceTendencyMeans).toEqual({
        bayBlackDistribution: replayed.appearanceTendencyMeans.bayBlackDistribution,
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
