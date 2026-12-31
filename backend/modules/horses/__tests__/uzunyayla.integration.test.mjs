/**
 * Uzunyayla Black to Bay step and white markings, one small step each (Equoria-z7dz1, Q-DESK-682 B, Q-DESK-783 A). Real database
 * (equoria_test or its private lane), real generators, no mocks.
 *
 * Old contract (seed on master): A_Agouti a/a 0.5, A/a 0.336, A/A 0.0512, A/At 0.0256, At/At 0.0032, At/a 0.084; face none 0.55,
 * star 0.22, strip 0.12, blaze 0.04, snip 0.07; legsGeneralProbability 0.2; leg types coronet 0.4, pastern 0.3, sock 0.18,
 * stocking 0.12.
 * New ruling (Yilmaz breed paper: Bay usual, then Black and Grey, Chestnut rare, face and leg white disfavored): Black falls and
 * Bay with Seal Brown rises one 5-point step before Grey (a/a 0.4474, the other Agouti weights scaled up, sum 1); face none 0.60,
 * star 0.20, strip 0.10, blaze 0.03, snip 0.07 (5 points to none); the per-leg chance 0.20 -> 0.15 and the leg type mix stays
 * (one leg move only).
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
const breedName = 'Uzunyayla';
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
    '20261221510000_uzunyayla_colors',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Uzunyayla.txt'), 'utf8'),
  'Uzunyayla.txt',
);

const oldAgouti = { 'a/a': 0.5, 'A/a': 0.336, 'A/A': 0.0512, 'A/At': 0.0256, 'At/At': 0.0032, 'At/a': 0.084 };
// Today's weights: the step, then one part in a hundred of plain bay to wild bay (Equoria-j6cg4).
const newAgouti = {
  'a/a': 0.4474,
  'A/a': 0.3677,
  'A/A': 0.056,
  'A/At': 0.0283,
  'At/At': 0.0035,
  'At/a': 0.0928,
  'A+/A': 0.0006,
  'A+/a': 0.0037,
};
const oldMarkingBias = {
  face: { none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 },
  legsGeneralProbability: 0.2,
  legSpecificProbabilities: { coronet: 0.4, pastern: 0.3, sock: 0.18, stocking: 0.12 },
  maxLegsMarked: 4,
};
const newMarkingBias = {
  face: { none: 0.6, star: 0.2, strip: 0.1, blaze: 0.03, snip: 0.07 },
  legsGeneralProbability: 0.15,
  legSpecificProbabilities: { coronet: 0.4, pastern: 0.3, sock: 0.18, stocking: 0.12 },
  maxLegsMarked: 4,
};

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.A_Agouti = { ...oldAgouti };
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

// Owner ruling 2026-12-22 (Equoria-j6cg4; authorises changing this test). Old contract: this migration leaves today's
// breed file. New contract: a later migration added wild bay, so this one leaves the values recorded here.
const replayed = {
  ...profile,
  alleleWeights: {
    ...profile.alleleWeights,
    A_Agouti: { 'a/a': 0.4474, 'A/a': 0.3714, 'A/A': 0.0566, 'A/At': 0.0283, 'At/At': 0.0035, 'At/a': 0.0928 },
  },
};

describe('Uzunyayla Black to Bay and white markings step (Equoria-z7dz1)', () => {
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

  it('the seed and the database row carry the stepped agouti weights and markings', () => {
    for (const p of [profile, row.breedGeneticProfile]) {
      expect(p.alleleWeights.A_Agouti).toEqual(newAgouti);
      expect(p.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.35, 'E/E': 0.6 });
      expect(p.markingBias).toEqual(newMarkingBias);
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('no weight moves more than 5 points, Black and white only fall, Chestnut and Grey stay', () => {
    const cap = 0.05 + 1e-9;
    const a = profile.alleleWeights.A_Agouti;
    // Black before Grey: (1 - e/e) x a/a, falls by 5 points (rounded weights: 4.997).
    const blackBefore = 0.95 * oldAgouti['a/a'];
    const blackAfter = 0.95 * a['a/a'];
    expect(blackBefore - blackAfter).toBeGreaterThan(0.0499);
    expect(blackBefore - blackAfter).toBeLessThanOrEqual(cap);
    expect(Object.values(a).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 10);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.05 });
    const face = profile.markingBias.face;
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(cap);
      expect(face[key] <= oldMarkingBias.face[key] || key === 'none').toBe(true);
    }
    expect(face.none - oldMarkingBias.face.none).toBeCloseTo(0.05, 10);
    expect(Object.values(face).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 10);
    // One leg move only: the per-leg chance falls 5 points and the type mix is untouched.
    expect(oldMarkingBias.legsGeneralProbability - profile.markingBias.legsGeneralProbability).toBeCloseTo(0.05, 10);
    expect(profile.markingBias.legSpecificProbabilities).toEqual(oldMarkingBias.legSpecificProbabilities);
    expect(profile.markingBias.maxLegsMarked).toBe(4);
  });

  it('the real generators draw the stepped face and leg shares from the seed profile', () => {
    const rolls = 200000;
    const faceRng = seededRng(7831);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newMarkingBias.face)) {
      const tolerance = 4 * Math.sqrt((p * (1 - p)) / rolls) + 1e-12;
      expect(Math.abs(faceCounts[key] / rolls - p)).toBeLessThanOrEqual(tolerance);
    }

    const legRng = seededRng(7832);
    const legRolls = 200000;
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
    const pLeg = 0.15;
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
          { name: breedName, breedGeneticProfile: replayed },
          { name: 'otherBreed', breedGeneticProfile: {} },
        ]);
      }
    });
  });

  it.each([
    ['missing', {}],
    ['null', { alleleWeights: null, markingBias: null }],
  ])('keeps unrelated profile data when alleleWeights and markingBias are %s', async (_, optional) => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence, ...optional })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(replayed.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights).toEqual({ A_Agouti: replayed.alleleWeights.A_Agouti });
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
