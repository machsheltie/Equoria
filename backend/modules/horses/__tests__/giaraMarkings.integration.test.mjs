/**
 * Giara Horse white markings, one small step lower (Equoria-hrsd9, Q-DESK-783 A). Real database (equoria_test or its
 * private lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.55, star 0.20, strip 0.12, blaze 0.05, snip 0.08; legsGeneralProbability
 * 0.22; leg type weights coronet 0.42, pastern 0.30, sock 0.16, stocking 0.12; maxLegsMarked 4.
 * New ruling (Q-DESK-783 A, Italian ministry breed profile: white very rare, white not seen in isolated plateau groups): face
 * white one small step lower, star kept. Face: strip 0.10, blaze 0.04, snip 0.06, none 0.60. Legs: one step only, per-leg chance 0.17;
 * mix unchanged (coronet 0.42, pastern 0.30, sock 0.16, stocking 0.12). No key moves more than 5 points. The cap of four is unchanged.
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
const breedName = 'Giara Horse';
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
    '20261221270000_giara_markings',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Giara Horse.txt'), 'utf8'),
  'Giara Horse.txt',
);

const oldMarkingBias = {
  face: { none: 0.55, star: 0.2, strip: 0.12, blaze: 0.05, snip: 0.08 },
  legsGeneralProbability: 0.22,
  legSpecificProbabilities: { coronet: 0.42, pastern: 0.3, sock: 0.16, stocking: 0.12 },
  maxLegsMarked: 4,
};
const newMarkingBias = {
  face: { none: 0.6, star: 0.2, strip: 0.1, blaze: 0.04, snip: 0.06 },
  legsGeneralProbability: 0.17,
  legSpecificProbabilities: { coronet: 0.42, pastern: 0.3, sock: 0.16, stocking: 0.12 },
  maxLegsMarked: 4,
};

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Giara Horse white markings step (Equoria-hrsd9)', () => {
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
      expect(markingBias.face.none).toBeCloseTo(0.6, 10);
      expect(markingBias.face.star).toBe(0.2);
      expect(markingBias.face.strip).toBeCloseTo(0.1, 10);
      expect(markingBias.face.blaze).toBeCloseTo(0.04, 10);
      expect(markingBias.face.snip).toBeCloseTo(0.06, 10);
      expect(markingBias.legsGeneralProbability).toBe(0.17);
      expect(markingBias.legSpecificProbabilities).toEqual(newMarkingBias.legSpecificProbabilities);
      expect(markingBias.maxLegsMarked).toBe(4);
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
    expect(oldMarkingBias.legsGeneralProbability - profile.markingBias.legsGeneralProbability).toBeLessThanOrEqual(
      0.05 + 1e-9,
    );
    // One leg move only: the leg type mix (and so the sock+stocking share) stays exactly as it was.
    expect(profile.markingBias.legSpecificProbabilities).toEqual(oldMarkingBias.legSpecificProbabilities);
    const high = bias => bias.legSpecificProbabilities.sock + bias.legSpecificProbabilities.stocking;
    expect(high(profile.markingBias)).toBeCloseTo(0.28, 10);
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

    // Up to four legs: each leg is marked with chance 0.17 and the type follows the mix, so count per leg.
    const legRng = seededRng(7830);
    const legRolls = 100000;
    let markedLegs = 0;
    const types = { coronet: 0, pastern: 0, sock: 0, stocking: 0 };
    for (let i = 0; i < legRolls; i++) {
      const legs = Object.values(generateLegMarkings(profile.markingBias, legRng));
      expect(legs).toHaveLength(4);
      for (const leg of legs) {
        if (leg !== 'none') {
          markedLegs++;
          types[leg]++;
        }
      }
    }
    const pLeg = 0.17;
    const legTotal = legRolls * 4;
    expect(Math.abs(markedLegs / legTotal - pLeg)).toBeLessThan(4 * Math.sqrt((pLeg * (1 - pLeg)) / legTotal));
    for (const [type, p] of Object.entries(newMarkingBias.legSpecificProbabilities)) {
      expect(Math.abs(types[type] / markedLegs - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / markedLegs));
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
