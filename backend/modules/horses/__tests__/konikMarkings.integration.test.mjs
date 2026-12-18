/**
 * Konik white markings, one small step lower (Equoria-hvo8m, Q-DESK-783 A). Real database (equoria_test or its private lane),
 * real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.78, star 0.14, strip 0.04, blaze 0, snip 0.04; legsGeneralProbability 0.08;
 * leg type weights coronet 0.45, pastern 0.30, sock 0.15, stocking 0.10; maxLegsMarked 2. PZHK studbook: no ordinary leg white,
 * only a very small head mark in mares.
 * New ruling (Q-DESK-783 A): face none 0.83, star 0.09 (one 5-point move); leg type mix coronet 0.50, sock 0.10 (one 5-point move);
 * per-leg chance 0.08, cap and every other key unchanged. No sex rule (Q-DESK-853 is open).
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
const breedName = 'Konik';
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
    '20261222040000_konik_markings_correction',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Konik.txt'), 'utf8'),
  'Konik.txt',
);

const oldMarkingBias = {
  face: { none: 0.78, star: 0.14, strip: 0.04, blaze: 0, snip: 0.04 },
  legsGeneralProbability: 0.08,
  legSpecificProbabilities: { coronet: 0.45, pastern: 0.3, sock: 0.15, stocking: 0.1 },
  maxLegsMarked: 2,
};
const newMarkingBias = {
  face: { none: 0.83, star: 0.09, strip: 0.04, blaze: 0, snip: 0.04 },
  legsGeneralProbability: 0.08,
  legSpecificProbabilities: { coronet: 0.5, pastern: 0.3, sock: 0.1, stocking: 0.1 },
  maxLegsMarked: 2,
};

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Konik white markings step (Equoria-hvo8m)', () => {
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

  it('the seed and the database row carry the stepped markings', () => {
    for (const markingBias of [profile.markingBias, row.breedGeneticProfile.markingBias]) {
      for (const [key, p] of Object.entries(newMarkingBias.face)) {
        expect(markingBias.face[key]).toBeCloseTo(p, 10);
      }
      expect(markingBias.legsGeneralProbability).toBe(0.08);
      for (const [key, p] of Object.entries(newMarkingBias.legSpecificProbabilities)) {
        expect(markingBias.legSpecificProbabilities[key]).toBeCloseTo(p, 10);
      }
      expect(markingBias.maxLegsMarked).toBe(2);
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('is one small step: no weight moves more than 5 points and the weights still sum to 1', () => {
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(profile.markingBias.face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    for (const key of Object.keys(oldMarkingBias.legSpecificProbabilities)) {
      expect(
        Math.abs(profile.markingBias.legSpecificProbabilities[key] - oldMarkingBias.legSpecificProbabilities[key]),
      ).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    expect(Object.values(profile.markingBias.face).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 10);
    expect(Object.values(profile.markingBias.legSpecificProbabilities).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 10);
    expect(oldMarkingBias.face.star - profile.markingBias.face.star).toBeCloseTo(0.05, 10);
    expect(profile.markingBias.face.none - oldMarkingBias.face.none).toBeCloseTo(0.05, 10);
    // Leg white moves by the type mix only: the per-leg chance, strip, blaze and snip are untouched.
    expect(profile.markingBias.legsGeneralProbability).toBe(oldMarkingBias.legsGeneralProbability);
    expect(
      profile.markingBias.legSpecificProbabilities.coronet - oldMarkingBias.legSpecificProbabilities.coronet,
    ).toBeCloseTo(0.05, 10);
    expect(
      oldMarkingBias.legSpecificProbabilities.sock - profile.markingBias.legSpecificProbabilities.sock,
    ).toBeCloseTo(0.05, 10);
    for (const key of ['strip', 'blaze', 'snip']) {
      expect(profile.markingBias.face[key]).toBe(oldMarkingBias.face[key]);
    }
    expect(profile.markingBias.maxLegsMarked).toBe(2);
  });

  it('the real generator draws the stepped face and leg shares from the seed profile', () => {
    const rolls = 200000;
    const faceRng = seededRng(7831);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newMarkingBias.face)) {
      if (p === 0) {
        expect(faceCounts[key]).toBe(0);
        continue;
      }
      const tolerance = 4 * Math.sqrt((p * (1 - p)) / rolls);
      expect(Math.abs(faceCounts[key] / rolls - p)).toBeLessThan(tolerance);
    }

    const legRng = seededRng(78310);
    const legRolls = 100000;
    let marked = 0;
    const typeCounts = { coronet: 0, pastern: 0, sock: 0, stocking: 0 };
    for (let i = 0; i < legRolls; i++) {
      const legs = generateLegMarkings(profile.markingBias, legRng);
      for (const leg of Object.values(legs)) {
        if (leg !== 'none') {
          marked++;
          typeCounts[leg]++;
        }
      }
    }
    // Each of 4 legs marks at 0.08 (unchanged); the cap of 2 binds only on rare 3+ draws, so the per-leg share sits just under 0.08.
    const perLeg = marked / (legRolls * 4);
    expect(perLeg).toBeGreaterThan(0.075);
    expect(perLeg).toBeLessThan(0.083);
    // The leg white that changed is the type mix: the old seed gave coronet 0.45 and sock 0.15, outside these 4-sd bands.
    for (const [key, p] of Object.entries(newMarkingBias.legSpecificProbabilities)) {
      const tolerance = 4 * Math.sqrt((p * (1 - p)) / marked);
      expect(Math.abs(typeCounts[key] / marked - p)).toBeLessThan(tolerance);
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
    ['null', { markingBias: null }],
  ])('keeps unrelated profile data when markingBias is %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      // The migration sets only the two keys it owns (face and the leg type mix), so a row with no markingBias gains just those.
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
