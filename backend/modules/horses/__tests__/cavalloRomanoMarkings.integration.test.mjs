/**
 * Cavallo Romano della Maremma Laziale white markings, one small step lower (Equoria-94p7p, Dot color audit 2026-12-11, Q-DESK-783 A). Real database (equoria_test or its
 * private lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.60, star 0.17, strip 0.10, blaze 0.05, snip 0.08; legsGeneralProbability 0.20;
 * leg type weights coronet 0.45, pastern 0.30, sock 0.15, stocking 0.10; maxLegsMarked 2.
 * New ruling (Q-DESK-783 A on the AIA standard: narrow stripes, small stars, leg white to about mid-cannon): one small fixed step toward fewer
 * marks, no marking family over 5 points, small forehead star kept. Face: strip 0.10 -> 0.08, blaze 0.05 -> 0.04, snip
 * 0.08 -> 0.06 (together 5 points, cut in proportion), none 0.60 -> 0.65, star unchanged. Legs: per-leg chance 0.20 ->
 * 0.15; the type mix, the cap of 2 and every other key are unchanged.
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
const breedName = 'Cavallo Romano della Maremma Laziale';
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
    '20261217770000_cavallo_romano_maremma_laziale_markings_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Cavallo Romano della Maremma Laziale.txt'), 'utf8'),
  'Cavallo Romano della Maremma Laziale.txt',
);

const oldMarkingBias = {
  face: { none: 0.6, star: 0.17, strip: 0.1, blaze: 0.05, snip: 0.08 },
  legsGeneralProbability: 0.2,
  legSpecificProbabilities: { coronet: 0.45, pastern: 0.3, sock: 0.15, stocking: 0.1 },
  maxLegsMarked: 2,
};
const newMarkingBias = {
  face: { none: 0.65, star: 0.17, strip: 0.08, blaze: 0.04, snip: 0.06 },
  legsGeneralProbability: 0.15,
  legSpecificProbabilities: { coronet: 0.45, pastern: 0.3, sock: 0.15, stocking: 0.1 },
  maxLegsMarked: 2,
};

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Cavallo Romano della Maremma Laziale white markings step (Equoria-94p7p)', () => {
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

  it('the seed and the database row carry the stepped markings, star and type mix kept', () => {
    for (const markingBias of [profile.markingBias, row.breedGeneticProfile.markingBias]) {
      expect(markingBias.face.none).toBeCloseTo(0.65, 10);
      expect(markingBias.face.star).toBe(0.17);
      expect(markingBias.face.strip).toBeCloseTo(0.08, 10);
      expect(markingBias.face.blaze).toBeCloseTo(0.04, 10);
      expect(markingBias.face.snip).toBeCloseTo(0.06, 10);
      expect(markingBias.legsGeneralProbability).toBe(0.15);
      expect(markingBias.legSpecificProbabilities).toEqual(oldMarkingBias.legSpecificProbabilities);
      expect(markingBias.maxLegsMarked).toBe(2);
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('no marking family moves more than 5 points and the face weights still sum to 1', () => {
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(profile.markingBias.face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    const faceWhite = ['strip', 'blaze', 'snip'].reduce((sum, key) => sum + profile.markingBias.face[key], 0);
    const oldFaceWhite = ['strip', 'blaze', 'snip'].reduce((sum, key) => sum + oldMarkingBias.face[key], 0);
    expect(oldFaceWhite - faceWhite).toBeLessThanOrEqual(0.05 + 1e-9);
    expect(oldFaceWhite - faceWhite).toBeGreaterThan(0);
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(oldMarkingBias.legsGeneralProbability - profile.markingBias.legsGeneralProbability).toBeCloseTo(0.05, 10);
  });

  it('the real generator draws the stepped face and leg shares from the seed profile', () => {
    const rolls = 200000;
    const faceRng = seededRng(1218);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newMarkingBias.face)) {
      const tolerance = 4 * Math.sqrt((p * (1 - p)) / rolls);
      expect(Math.abs(faceCounts[key] / rolls - p)).toBeLessThan(tolerance);
    }

    const legRng = seededRng(12180);
    const legRolls = 100000;
    let marked = 0;
    for (let i = 0; i < legRolls; i++) {
      const legs = generateLegMarkings(profile.markingBias, legRng);
      marked += Object.values(legs).filter(leg => leg !== 'none').length;
    }
    // Hard-coded exact mean of min(Binomial(4, 0.15), 2) = 0.587513 marked legs per horse (cap of 2 binds); the old
    // seed (0.20) gives 0.7712. Standard deviation 0.6793, so 4 standard errors = 0.0086.
    const meanMarked = marked / legRolls;
    expect(Math.abs(meanMarked - 0.587513)).toBeLessThan(0.0086);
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
  ])('keeps unrelated profile data when markingBias is %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      // The migration sets only the two keys it owns, so a row with no markingBias gains just those.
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
