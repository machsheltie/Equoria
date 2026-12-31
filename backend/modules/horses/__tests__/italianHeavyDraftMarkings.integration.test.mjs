/**
 * Italian Heavy Draft white markings, one small step lower (Equoria-187ql, Q-DESK-782 A). Real database (equoria_test or
 * its private lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.30, star 0.24, strip 0.16, blaze 0.16, snip 0.14; legsGeneralProbability
 * 0.45; leg type weights coronet 0.28, pastern 0.27, sock 0.25, stocking 0.20; maxLegsMarked 4.
 * New ruling (Q-DESK-782 A): one small step less stripe, blaze, snip and stocking white; keep stars and low leg white;
 * nothing else changes. Step size is the color rule's: no marking family moves more than 5 points.
 * Face: strip 0.16 -> 0.14, blaze 0.16 -> 0.14, snip 0.14 -> 0.13 (together 5 points), none 0.30 -> 0.35, star unchanged.
 * Legs: the per-leg chance falls 0.45 -> 0.41 and the type mix moves off stockings so that the per-leg chance of a
 * coronet, pastern or sock stays the same (0.126, 0.1215, 0.1125, to 3 decimals) while the per-leg stocking chance falls
 * 0.09 -> 0.05 (4 points). The cap of four marked legs is unchanged.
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
const breedName = 'Italian Heavy Draft';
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
    '20261217680000_italian_heavy_draft_markings_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Italian Heavy Draft.txt'), 'utf8'),
  'Italian Heavy Draft.txt',
);

const oldMarkingBias = {
  face: { none: 0.3, star: 0.24, strip: 0.16, blaze: 0.16, snip: 0.14 },
  legsGeneralProbability: 0.45,
  legSpecificProbabilities: { coronet: 0.28, pastern: 0.27, sock: 0.25, stocking: 0.2 },
  maxLegsMarked: 4,
};
const newMarkingBias = {
  face: { none: 0.35, star: 0.24, strip: 0.14, blaze: 0.14, snip: 0.13 },
  legsGeneralProbability: 0.41,
  legSpecificProbabilities: { coronet: 0.307, pastern: 0.296, sock: 0.275, stocking: 0.122 },
  maxLegsMarked: 4,
};
const perLeg = bias =>
  Object.fromEntries(
    Object.entries(bias.legSpecificProbabilities).map(([k, w]) => [k, bias.legsGeneralProbability * w]),
  );

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Italian Heavy Draft white markings step (Equoria-187ql)', () => {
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

  it('the seed and the database row carry the stepped markings, star kept', () => {
    for (const markingBias of [profile.markingBias, row.breedGeneticProfile.markingBias]) {
      expect(markingBias.face.none).toBeCloseTo(0.35, 10);
      expect(markingBias.face.star).toBe(0.24);
      expect(markingBias.face.strip).toBeCloseTo(0.14, 10);
      expect(markingBias.face.blaze).toBeCloseTo(0.14, 10);
      expect(markingBias.face.snip).toBeCloseTo(0.13, 10);
      expect(markingBias.legsGeneralProbability).toBe(0.41);
      expect(markingBias.legSpecificProbabilities).toEqual(newMarkingBias.legSpecificProbabilities);
      expect(markingBias.maxLegsMarked).toBe(4);
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('no marking family moves more than 5 points, low leg white stays, stocking white falls', () => {
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(profile.markingBias.face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    const white = bias => ['strip', 'blaze', 'snip'].reduce((sum, key) => sum + bias.face[key], 0);
    expect(white(oldMarkingBias) - white(profile.markingBias)).toBeLessThanOrEqual(0.05 + 1e-9);
    expect(white(oldMarkingBias) - white(profile.markingBias)).toBeGreaterThan(0);
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(Object.values(profile.markingBias.legSpecificProbabilities).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);

    const before = perLeg(oldMarkingBias);
    const after = perLeg(profile.markingBias);
    for (const low of ['coronet', 'pastern', 'sock']) {
      expect(Math.abs(after[low] - before[low])).toBeLessThan(0.001);
    }
    expect(before.stocking - after.stocking).toBeGreaterThan(0);
    expect(before.stocking - after.stocking).toBeLessThanOrEqual(0.05 + 1e-9);
  });

  it('the real generator draws the stepped face and leg shares from the seed profile', () => {
    const rolls = 200000;
    const faceRng = seededRng(782);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newMarkingBias.face)) {
      const tolerance = 4 * Math.sqrt((p * (1 - p)) / rolls);
      expect(Math.abs(faceCounts[key] / rolls - p)).toBeLessThan(tolerance);
    }

    const legRng = seededRng(7820);
    const legRolls = 100000;
    let marked = 0;
    let stockings = 0;
    for (let i = 0; i < legRolls; i++) {
      const legs = generateLegMarkings(profile.markingBias, legRng);
      for (const leg of Object.values(legs)) {
        if (leg !== 'none') {
          marked++;
        }
        if (leg === 'stocking') {
          stockings++;
        }
      }
    }
    // The cap of 4 never binds on 4 legs; each leg marks at 0.41 and is a stocking at 0.41 * 0.122 = 0.05.
    const n = legRolls * 4;
    expect(Math.abs(marked / n - 0.41)).toBeLessThan(4 * Math.sqrt((0.41 * 0.59) / n));
    expect(Math.abs(stockings / n - 0.05002)).toBeLessThan(4 * Math.sqrt((0.05 * 0.95) / n));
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
      expect(result.breedGeneticProfile.markingBias).toEqual({
        face: profile.markingBias.face,
        legsGeneralProbability: profile.markingBias.legsGeneralProbability,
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
