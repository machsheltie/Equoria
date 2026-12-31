/**
 * Friesian white markings, one small step lower (Equoria-9dovn, Q-DESK-783 A). Real database (equoria_test or its
 * private lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.70, star 0.24, strip 0.03, blaze 0.00, snip 0.03; legsGeneralProbability
 * 0.05; leg type weights coronet 0.55, pastern 0.30, sock 0.10, stocking 0.05; maxLegsMarked 1.
 * New ruling (Q-DESK-783 A, KFPS inspection rules allow only a small forehead mark): strip, snip and leg white one small
 * step lower, star kept. Face: strip 0.02, snip 0.02, none 0.72. Legs: per-leg chance 0.04; mix coronet 0.58, pastern
 * 0.32, sock 0.08, stocking 0.02. No key moves more than 5 points. The cap of one marked leg is unchanged.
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
const breedName = 'Friesian';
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
    '20261221210000_friesian_markings',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Friesian.txt'), 'utf8'),
  'Friesian.txt',
);

const oldMarkingBias = {
  face: { none: 0.7, star: 0.24, strip: 0.03, blaze: 0, snip: 0.03 },
  legsGeneralProbability: 0.05,
  legSpecificProbabilities: { coronet: 0.55, pastern: 0.3, sock: 0.1, stocking: 0.05 },
  maxLegsMarked: 1,
};
const newMarkingBias = {
  face: { none: 0.72, star: 0.24, strip: 0.02, blaze: 0, snip: 0.02 },
  legsGeneralProbability: 0.04,
  legSpecificProbabilities: { coronet: 0.58, pastern: 0.32, sock: 0.08, stocking: 0.02 },
  maxLegsMarked: 1,
};

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Friesian white markings step (Equoria-9dovn)', () => {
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
      expect(markingBias.face.none).toBeCloseTo(0.72, 10);
      expect(markingBias.face.star).toBe(0.24);
      expect(markingBias.face.strip).toBeCloseTo(0.02, 10);
      expect(markingBias.face.blaze).toBe(0);
      expect(markingBias.face.snip).toBeCloseTo(0.02, 10);
      expect(markingBias.legsGeneralProbability).toBe(0.04);
      expect(markingBias.legSpecificProbabilities).toEqual(newMarkingBias.legSpecificProbabilities);
      expect(markingBias.maxLegsMarked).toBe(1);
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('no marking key moves more than 5 points and the white only falls', () => {
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(profile.markingBias.face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    const white = bias => ['strip', 'blaze', 'snip'].reduce((sum, key) => sum + bias.face[key], 0);
    expect(white(oldMarkingBias) - white(profile.markingBias)).toBeGreaterThan(0);
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(Object.values(profile.markingBias.legSpecificProbabilities).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(oldMarkingBias.legsGeneralProbability - profile.markingBias.legsGeneralProbability).toBeGreaterThan(0);
    expect(profile.markingBias.legSpecificProbabilities.stocking).toBeLessThan(
      oldMarkingBias.legSpecificProbabilities.stocking,
    );
  });

  it('the real generator draws the stepped face and leg shares from the seed profile', () => {
    const rolls = 200000;
    const faceRng = seededRng(783);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newMarkingBias.face)) {
      const tolerance = 4 * Math.sqrt((p * (1 - p)) / rolls) + 1e-12;
      expect(Math.abs(faceCounts[key] / rolls - p)).toBeLessThanOrEqual(tolerance);
    }

    // One leg at most: a horse is marked with chance 1 - 0.96^4; given marked, the type follows the mix.
    const legRng = seededRng(7830);
    const legRolls = 300000;
    let markedHorses = 0;
    const types = { coronet: 0, pastern: 0, sock: 0, stocking: 0 };
    for (let i = 0; i < legRolls; i++) {
      const marked = Object.values(generateLegMarkings(profile.markingBias, legRng)).filter(leg => leg !== 'none');
      expect(marked.length).toBeLessThanOrEqual(1);
      if (marked.length === 1) {
        markedHorses++;
        types[marked[0]]++;
      }
    }
    const pMarked = 1 - 0.96 ** 4;
    expect(Math.abs(markedHorses / legRolls - pMarked)).toBeLessThan(
      4 * Math.sqrt((pMarked * (1 - pMarked)) / legRolls),
    );
    for (const [type, p] of Object.entries(newMarkingBias.legSpecificProbabilities)) {
      expect(Math.abs(types[type] / markedHorses - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / markedHorses));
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
