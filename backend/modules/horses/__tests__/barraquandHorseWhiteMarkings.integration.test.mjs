/**
 * Barraquand horse white markings against the real database (Equoria-xi3v8, Q-DESK-783 A): one breed data set. The database
 * row is the seed file; migration 20261221330000 turns the prior row into the seed, run twice. Real DB (equoria_test or its
 * private lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.75, star 0.12, strip 0.06, blaze 0.01, snip 0.06; legsGeneralProbability 0.02,
 * maxLegsMarked 4; leg type weights coronet 0.40, pastern 0.30, sock 0.18, stocking 0.12.
 * New ruling (studbook initial-entry text: no white leg marks, head white only above the eye line): snip 0.01 with none 0.80
 * (star, strip and blaze kept), and one 5-point move in the leg type mix from stocking to coronet (coronet 0.45, pastern 0.30,
 * sock 0.18, stocking 0.07); legsGeneralProbability stays 0.02 and the four-leg cap stays. Coat colors do not change.
 *
 * Measured marking coverage (real generator, fixed seeds; each face check is 4.2 sampling deviations of its own share): face
 * 400,000 rolls, every face value; leg mix over 400,000 marked-chance horses (hard-coded type shares, each at 4.2 deviations).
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
const breedName = 'Barraquand horse';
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
    '20261221330000_barraquand_markings',
    'migration.sql',
  ),
  'utf8',
);
const { profile, defaultTrait } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Barraquand horse.txt'), 'utf8'),
  'Barraquand horse.txt',
);

const oldMarkingBias = {
  face: { none: 0.75, star: 0.12, strip: 0.06, blaze: 0.01, snip: 0.06 },
  legsGeneralProbability: 0.02,
  legSpecificProbabilities: { coronet: 0.4, pastern: 0.3, sock: 0.18, stocking: 0.12 },
  maxLegsMarked: 4,
};
const newFace = { none: 0.8, star: 0.12, strip: 0.06, blaze: 0.01, snip: 0.01 };
const newLegTypes = { coronet: 0.45, pastern: 0.3, sock: 0.18, stocking: 0.07 };
const sigmas = 4.2;
const within = (share, p, count) => Math.abs(share - p) < sigmas * Math.sqrt((p * (1 - p)) / count);

// The row as it stood before this bead (the old contract).
const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Barraquand horse white markings in the real database (Equoria-xi3v8)', () => {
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

  it('stores the stepped markings; every coat weight, the leg types and the four-leg cap stay', () => {
    const { alleleWeights, appearanceTendencyMeans, markingBias } = row.breedGeneticProfile;
    expect(alleleWeights.E_Extension).toEqual({ 'E/E': 1 });
    expect(alleleWeights.A_Agouti).toEqual({ 'A/A': 0.6336, 'A/At': 0.32, 'At/At': 0.04, 'A+/A': 0.0064 });
    expect(alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 510, status: 'derived' });
    expect(markingBias.face).toEqual(newFace);
    expect(markingBias.legsGeneralProbability).toBe(0.02);
    expect(markingBias.legSpecificProbabilities).toEqual(newLegTypes);
    expect(markingBias.maxLegsMarked).toBe(4);
  });

  it('no weight moves more than 5 points and the face weights still sum to 1', () => {
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(profile.markingBias.face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(profile.markingBias.legsGeneralProbability).toBe(oldMarkingBias.legsGeneralProbability);
    for (const key of Object.keys(oldMarkingBias.legSpecificProbabilities)) {
      expect(
        Math.abs(profile.markingBias.legSpecificProbabilities[key] - oldMarkingBias.legSpecificProbabilities[key]),
      ).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    expect(
      oldMarkingBias.legSpecificProbabilities.stocking - profile.markingBias.legSpecificProbabilities.stocking,
    ).toBeCloseTo(0.05, 10);
    expect(
      profile.markingBias.legSpecificProbabilities.coronet - oldMarkingBias.legSpecificProbabilities.coronet,
    ).toBeCloseTo(0.05, 10);
    expect(oldMarkingBias.face.snip - profile.markingBias.face.snip).toBeCloseTo(0.05, 10);
    expect(profile.markingBias.face.none - oldMarkingBias.face.none).toBeCloseTo(0.05, 10);
  });

  it('the real generator draws the stepped face shares from the seed profile (every face value)', () => {
    const rolls = 400000;
    const faceRng = seededRng(41231);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newFace)) {
      expect([key, within(faceCounts[key] / rolls, p, rolls)]).toEqual([key, true]);
    }
    expect(within(faceCounts.snip / rolls, 0.06, rolls)).toBe(false);
    expect(within(faceCounts.none / rolls, 0.75, rolls)).toBe(false);
  });

  it('the real generator draws the stepped leg type mix from the seed profile', () => {
    // Per-leg chance 0.02 with a fixed leg count of 4 gives about 0.08 marked legs per horse; 400,000 horses is plenty.
    const horses = 400000;
    const legRng = seededRng(412311);
    const counts = { coronet: 0, pastern: 0, sock: 0, stocking: 0 };
    let marks = 0;
    for (let i = 0; i < horses; i++) {
      for (const leg of Object.values(generateLegMarkings(profile.markingBias, legRng))) {
        if (leg !== 'none') {
          marks++;
          counts[leg]++;
        }
      }
    }
    // Hard-coded: about 0.02 x 4 x 400,000 = 32,000 marks; leg white is lowered by type, not removed.
    expect(marks).toBeGreaterThan(29000);
    expect(marks).toBeLessThan(35000);
    for (const [key, p] of Object.entries(newLegTypes)) {
      expect([key, within(counts[key] / marks, p, marks)]).toEqual([key, true]);
    }
    expect(within(counts.stocking / marks, 0.12, marks)).toBe(false);
    expect(within(counts.coronet / marks, 0.4, marks)).toBe(false);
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
