/**
 * Comtois horse white markings, one small step lower (Equoria-s2j6x, Q-DESK-783 A). Real database (equoria_test or its
 * private lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.35, star 0.24, strip 0.16, blaze 0.13, snip 0.12; legsGeneralProbability 0.40;
 * leg type weights coronet 0.30, pastern 0.28, sock 0.24, stocking 0.18; maxLegsMarked 4. Evidence: 2026 IFCE standard, white above
 * mid-cannon or on the forelegs and a stripe wider than half the nasal bridge are defects (no counts).
 * New ruling (Q-DESK-783 A): blaze 0.13 -> 0.08 with none 0.35 -> 0.40 (star, strip, snip unchanged); per-leg chance 0.40 -> 0.35;
 * leg mix one step shorter (coronet 0.35, stocking 0.13); cap and every other key unchanged. No sex or class rule (Q-DESK-853).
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
const breedName = 'Comtois horse';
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
    '20261221680000_comtois_horse_white_markings_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Comtois horse.txt'), 'utf8'),
  'Comtois horse.txt',
);

const oldMarkingBias = {
  face: { none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 },
  legsGeneralProbability: 0.4,
  legSpecificProbabilities: { coronet: 0.3, pastern: 0.28, sock: 0.24, stocking: 0.18 },
  maxLegsMarked: 4,
};
const newMarkingBias = {
  face: { none: 0.4, star: 0.24, strip: 0.16, blaze: 0.08, snip: 0.12 },
  legsGeneralProbability: 0.35,
  legSpecificProbabilities: { coronet: 0.35, pastern: 0.28, sock: 0.24, stocking: 0.13 },
  maxLegsMarked: 4,
};

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Comtois horse white markings step (Equoria-s2j6x)', () => {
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
      expect(markingBias.legsGeneralProbability).toBe(0.35);
      for (const [key, p] of Object.entries(newMarkingBias.legSpecificProbabilities)) {
        expect(markingBias.legSpecificProbabilities[key]).toBeCloseTo(p, 10);
      }
      expect(markingBias.maxLegsMarked).toBe(4);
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
    expect(oldMarkingBias.legsGeneralProbability - profile.markingBias.legsGeneralProbability).toBeCloseTo(0.05, 10);
    expect(profile.markingBias.face.star).toBe(oldMarkingBias.face.star);
    expect(profile.markingBias.face.strip).toBe(oldMarkingBias.face.strip);
    expect(profile.markingBias.face.snip).toBe(oldMarkingBias.face.snip);
  });

  it('the real generator draws the stepped face and leg shares from the seed profile', () => {
    const rolls = 200000;
    const faceRng = seededRng(783);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newMarkingBias.face)) {
      const tolerance = 4 * Math.sqrt((p * (1 - p)) / rolls);
      expect(Math.abs(faceCounts[key] / rolls - p)).toBeLessThan(tolerance);
    }

    const legRng = seededRng(7830);
    const legRolls = 100000;
    let marked = 0;
    for (let i = 0; i < legRolls; i++) {
      const legs = generateLegMarkings(profile.markingBias, legRng);
      marked += Object.values(legs).filter(leg => leg !== 'none').length;
    }
    // Each of 4 legs marks at 0.35 (the cap of 4 never binds); the old seed gave 0.40.
    const perLeg = marked / (legRolls * 4);
    const tolerance = 4 * Math.sqrt((0.35 * 0.65) / (legRolls * 4));
    expect(Math.abs(perLeg - 0.35)).toBeLessThan(tolerance);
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
      // The migration sets only the three keys it owns, so a row with no markingBias gains just those.
      expect(result.breedGeneticProfile.markingBias).toEqual({
        legsGeneralProbability: profile.markingBias.legsGeneralProbability,
        legSpecificProbabilities: profile.markingBias.legSpecificProbabilities,
        face: profile.markingBias.face,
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
