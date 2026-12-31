/**
 * Mezen horse white markings against the real database (Equoria-i7d8g, Q-DESK-783 A): one breed data set. The database row is
 * the seed file; migration 20261222060000 turns the prior row into the seed, run twice. Real DB (equoria_test or its private
 * lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.55, star 0.20, strip 0.12, blaze 0.05, snip 0.08; legsGeneralProbability 0.25,
 * leg type weights coronet 0.40, pastern 0.30, sock 0.18, stocking 0.12, maxLegsMarked 4.
 * New ruling (breeders avoid large white face markings and allow forehead stars): strip 0.07 with none 0.60; star, blaze and
 * snip kept. Leg white and every coat weight do not change (the sources say nothing about leg white).
 *
 * Measured marking coverage (real generator, fixed arbitrary seed; each check is at least 4.2 sampling deviations of its own
 * share): face 400,000 rolls, every face value.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateFaceMarking } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Mezen horse';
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
    '20261222060000_mezen_horse_markings_correction',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Mezen horse.txt'), 'utf8'),
  'Mezen horse.txt',
);

const oldMarkingBias = {
  face: { none: 0.55, star: 0.2, strip: 0.12, blaze: 0.05, snip: 0.08 },
  legsGeneralProbability: 0.25,
  legSpecificProbabilities: { coronet: 0.4, pastern: 0.3, sock: 0.18, stocking: 0.12 },
  maxLegsMarked: 4,
};
const newFace = { none: 0.6, star: 0.2, strip: 0.07, blaze: 0.05, snip: 0.08 };
const sigmas = 4.2;
const within = (share, p, count) => Math.abs(share - p) < sigmas * Math.sqrt((p * (1 - p)) / count);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Mezen horse white markings in the real database (Equoria-i7d8g)', () => {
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

  it('stores the stepped face; leg white, the four-leg cap and every coat weight stay', () => {
    const { alleleWeights, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 0.96, 'G/g': 0.04 });
    expect(alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.9792, 'Rn/rn': 0.0208 });
    expect(alleleWeights.D_Dun).toEqual({ 'D/nd2': 0.2021, 'nd2/nd2': 0.7979 });
    expect(alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.974, 'n/Cr': 0.025, 'Cr/Cr': 0.001 });
    expect(alleleWeights.E_Extension).toEqual({ 'e/e': 0.245, 'E/e': 0.42, 'E/E': 0.335 });
    expect(alleleWeights.A_Agouti['a/a']).toBe(0.476);
    expect(markingBias.face).toEqual(newFace);
    expect(markingBias.legsGeneralProbability).toBe(0.25);
    expect(markingBias.legSpecificProbabilities).toEqual(oldMarkingBias.legSpecificProbabilities);
    expect(markingBias.maxLegsMarked).toBe(4);
  });

  it('one 5-point step: only strip and none move, nothing reaches 0, and the face weights still sum to 1', () => {
    for (const key of ['star', 'blaze', 'snip']) {
      expect(profile.markingBias.face[key]).toBe(oldMarkingBias.face[key]);
    }
    expect(oldMarkingBias.face.strip - profile.markingBias.face.strip).toBeCloseTo(0.05, 10);
    expect(profile.markingBias.face.none - oldMarkingBias.face.none).toBeCloseTo(0.05, 10);
    expect(Math.min(...Object.values(profile.markingBias.face))).toBeGreaterThan(0);
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });

  it('the real generator draws the stepped face shares from the seed profile (every face value)', () => {
    const rolls = 400000;
    const faceRng = seededRng(51713);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newFace)) {
      expect([key, within(faceCounts[key] / rolls, p, rolls)]).toEqual([key, true]);
    }
    expect(within(faceCounts.strip / rolls, 0.12, rolls)).toBe(false);
    expect(within(faceCounts.none / rolls, 0.55, rolls)).toBe(false);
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
      expect(result.breedGeneticProfile.markingBias).toEqual({ face: profile.markingBias.face });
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
