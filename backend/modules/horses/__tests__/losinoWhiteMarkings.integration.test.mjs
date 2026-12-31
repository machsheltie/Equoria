/**
 * Losino horse white markings against the real database (Equoria-hkyfk, Q-DESK-783 A): one breed data set. The database
 * row is the seed file; migration 20261221260000 turns the prior row into the seed, run twice. Real DB (equoria_test or
 * its private lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.70, star 0.22, strip 0.04, blaze 0.00, snip 0.04; legsGeneralProbability
 * 0.08, maxLegsMarked 2; leg type weights coronet 0.45, pastern 0.30, sock 0.15, stocking 0.10.
 * New ruling (Spanish breeding programme: males a star only, females small narrow marks, no white above half the cannon):
 * one 5-point step, as the Fell pony and Gidran beads did. Face: 5 points to none (none 0.75, strip 0.015, snip 0.015;
 * star and blaze kept). Legs: 5 points of the type mix move from sock and stocking to coronet and pastern (coronet 0.48,
 * pastern 0.32, sock 0.12, stocking 0.08). The per-leg chance 0.08 and the two-leg cap are kept. Coat colors do not change.
 *
 * Measured marking coverage (real generator, seeds fixed before any run; each check is 4.2 sampling deviations of its own
 * share): face 400,000 rolls, every face value; and over 600,000 horses the share of each leg type among marked legs and
 * the mean marked legs per horse.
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
const breedName = 'Losino horse';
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
    '20261221260000_losino_markings',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Losino horse.txt'), 'utf8'),
  'Losino horse.txt',
);

const oldMarkingBias = {
  face: { none: 0.7, star: 0.22, strip: 0.04, blaze: 0, snip: 0.04 },
  legsGeneralProbability: 0.08,
  legSpecificProbabilities: { coronet: 0.45, pastern: 0.3, sock: 0.15, stocking: 0.1 },
  maxLegsMarked: 2,
};
const newFace = { none: 0.75, star: 0.22, strip: 0.015, blaze: 0, snip: 0.015 };
const newLegTypes = { coronet: 0.48, pastern: 0.32, sock: 0.12, stocking: 0.08 };
const sigmas = 4.2;
// A zero weight must never be drawn (no sampling spread to allow); every other share gets 4.2 deviations.
const within = (share, p, count) =>
  p === 0 ? share === 0 : Math.abs(share - p) < sigmas * Math.sqrt((p * (1 - p)) / count);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Losino horse white markings in the real database (Equoria-hkyfk)', () => {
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

  it('stores the stepped markings; every coat weight, the per-leg chance and the two-leg cap stay', () => {
    const { alleleWeights, appearanceTendencyMeans, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.03, 'E/e': 0.3, 'E/E': 0.67 });
    expect(alleleWeights.A_Agouti['a/a']).toBe(0.92);
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 557, status: 'derived' });
    expect(markingBias.face).toEqual(newFace);
    expect(markingBias.legsGeneralProbability).toBe(0.08);
    expect(markingBias.legSpecificProbabilities).toEqual(newLegTypes);
    expect(markingBias.maxLegsMarked).toBe(2);
  });

  it('no weight moves more than 5 points, the per-leg chance is untouched and the white moves the right way', () => {
    const { face, legsGeneralProbability, legSpecificProbabilities: legs } = profile.markingBias;
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    expect(Object.values(face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(face.star).toBe(oldMarkingBias.face.star);
    expect(face.blaze).toBe(oldMarkingBias.face.blaze);
    expect(face.none - oldMarkingBias.face.none).toBeCloseTo(0.05, 10);
    expect(legsGeneralProbability).toBe(oldMarkingBias.legsGeneralProbability);
    expect(Object.values(legs).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    // High white (sock + stocking) falls one 5-point step into the low marks (coronet + pastern).
    expect(legs.sock + legs.stocking).toBeCloseTo(0.2, 10);
    expect(legs.coronet + legs.pastern).toBeCloseTo(0.8, 10);
  });

  it('the real generator draws the stepped face shares from the seed profile (every face value)', () => {
    const rolls = 400000;
    const faceRng = seededRng(13071);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newFace)) {
      expect([key, within(faceCounts[key] / rolls, p, rolls)]).toEqual([key, true]);
    }
    // The old seed's face shares would be over these limits: none 0.70 and strip 0.04 are far outside 4.2 deviations.
    expect(within(faceCounts.none / rolls, 0.7, rolls)).toBe(false);
    expect(within(faceCounts.strip / rolls, 0.04, rolls)).toBe(false);
    // strip and snip are cut evenly (the old 0.04 each, now 0.015 each).
    expect(within(faceCounts.snip / rolls, 0.04, rolls)).toBe(false);
  });

  it('the real generator draws the stepped leg type mix and the unchanged marked-leg rate from the seed profile', () => {
    const horses = 600000;
    const legRng = seededRng(130710);
    const typeCounts = { coronet: 0, pastern: 0, sock: 0, stocking: 0 };
    let marks = 0;
    for (let i = 0; i < horses; i++) {
      for (const leg of Object.values(generateLegMarkings(profile.markingBias, legRng))) {
        if (leg !== 'none') {
          marks++;
          typeCounts[leg]++;
        }
      }
    }
    for (const [type, p] of Object.entries(newLegTypes)) {
      expect([type, within(typeCounts[type] / marks, p, marks)]).toEqual([type, true]);
    }
    // The old seed's high white (sock 0.15, stocking 0.10) is far outside the limits.
    expect(within(typeCounts.sock / marks, 0.15, marks)).toBe(false);
    expect(within(typeCounts.stocking / marks, 0.1, marks)).toBe(false);
    // Four legs at 0.08 (hard-coded), capped at two: mean 0.32 less 0.0019 (three legs) and 0.0001 (four) = 0.318 marks;
    // per-horse variance of the capped count about 0.2793.
    const meanVariance = 0.2793;
    expect(Math.abs(marks / horses - 0.318)).toBeLessThan(sigmas * Math.sqrt(meanVariance / horses));
    // A cut per-leg chance (the first draft's 0.03, mean 0.12) is far outside it.
    expect(Math.abs(marks / horses - 0.12)).toBeGreaterThan(sigmas * Math.sqrt(meanVariance / horses));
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
