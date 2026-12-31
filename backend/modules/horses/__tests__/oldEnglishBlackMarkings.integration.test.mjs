/**
 * Old English Black white markings, one small step higher (Equoria-9yhal, Dot color audit 2026-12-12, Q-DESK-947 A). Real database
 * (equoria_test or its private lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.55, star 0.20, strip 0.12, blaze 0.05, snip 0.08; legsGeneralProbability 0.25;
 * leg type weights coronet 0.40, pastern 0.30, sock 0.18, stocking 0.12; maxLegsMarked 4.
 * New ruling (Q-DESK-947 A: the period sources name a blaze and variable leg white as the old horse's marks, so raise
 * one small step now, again later only on more research): blaze 0.05 -> 0.10 taken from none 0.55 -> 0.50, star,
 * strip and snip unchanged; legs: per-leg chance 0.25 -> 0.30 only, the type mix, the cap and every other key unchanged.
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
const breedName = 'Old English Black';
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
    '20261221840000_old_english_black_markings_correction',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Old English Black.txt'), 'utf8'),
  'Old English Black.txt',
);

const oldMarkingBias = {
  face: { none: 0.55, star: 0.2, strip: 0.12, blaze: 0.05, snip: 0.08 },
  legsGeneralProbability: 0.25,
  legSpecificProbabilities: { coronet: 0.4, pastern: 0.3, sock: 0.18, stocking: 0.12 },
  maxLegsMarked: 4,
};
const newMarkingBias = {
  face: { none: 0.5, star: 0.2, strip: 0.12, blaze: 0.1, snip: 0.08 },
  legsGeneralProbability: 0.3,
  legSpecificProbabilities: { coronet: 0.4, pastern: 0.3, sock: 0.18, stocking: 0.12 },
  maxLegsMarked: 4,
};

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Old English Black white markings step up (Equoria-9yhal)', () => {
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

  it('the seed and the database row carry the raised blaze and leg chance, star, strip, snip and type mix kept', () => {
    for (const markingBias of [profile.markingBias, row.breedGeneticProfile.markingBias]) {
      expect(markingBias.face.none).toBeCloseTo(0.5, 10);
      expect(markingBias.face.star).toBe(0.2);
      expect(markingBias.face.strip).toBe(0.12);
      expect(markingBias.face.blaze).toBeCloseTo(0.1, 10);
      expect(markingBias.face.snip).toBe(0.08);
      expect(markingBias.legsGeneralProbability).toBe(0.3);
      expect(markingBias.legSpecificProbabilities).toEqual(oldMarkingBias.legSpecificProbabilities);
      expect(markingBias.maxLegsMarked).toBe(4);
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('exactly one 5-point move for face white and one for leg white, face weights still sum to 1', () => {
    expect(profile.markingBias.face.blaze - oldMarkingBias.face.blaze).toBeCloseTo(0.05, 10);
    expect(oldMarkingBias.face.none - profile.markingBias.face.none).toBeCloseTo(0.05, 10);
    for (const key of ['star', 'strip', 'snip']) {
      expect(profile.markingBias.face[key]).toBe(oldMarkingBias.face[key]);
    }
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    // Leg white moves the per-leg chance only, never the type mix too.
    expect(profile.markingBias.legsGeneralProbability - oldMarkingBias.legsGeneralProbability).toBeCloseTo(0.05, 10);
    expect(profile.markingBias.legSpecificProbabilities).toEqual(oldMarkingBias.legSpecificProbabilities);
  });

  it('the real generator draws the stepped face and leg shares from the seed profile', () => {
    const rolls = 200000;
    const faceRng = seededRng(1221);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newMarkingBias.face)) {
      const tolerance = 4 * Math.sqrt((p * (1 - p)) / rolls);
      expect(Math.abs(faceCounts[key] / rolls - p)).toBeLessThan(tolerance);
    }

    const legRng = seededRng(12210);
    const legRolls = 100000;
    let marked = 0;
    for (let i = 0; i < legRolls; i++) {
      const legs = generateLegMarkings(profile.markingBias, legRng);
      marked += Object.values(legs).filter(leg => leg !== 'none').length;
    }
    // Each of 4 legs marks at 0.30 (the cap of 4 never binds); the old seed gave 0.25.
    const perLeg = marked / (legRolls * 4);
    const tolerance = 4 * Math.sqrt((0.3 * 0.7) / (legRolls * 4));
    expect(Math.abs(perLeg - 0.3)).toBeLessThan(tolerance);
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
