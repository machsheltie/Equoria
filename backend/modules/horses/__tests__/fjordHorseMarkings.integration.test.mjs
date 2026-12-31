/**
 * Fjord horse white markings, one small step lower (Equoria-lzgzb, Q-DESK-783 A). Real database (equoria_test or its
 * private lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.70, star 0.16, strip 0.06, blaze 0.03, snip 0.05; legsGeneralProbability 0.10;
 * leg type weights coronet 0.45, pastern 0.30, sock 0.15, stocking 0.10; maxLegsMarked 2. Norwegian breeding plan: no ordinary
 * leg white, only a small forehead star, other face white disqualifies.
 * New ruling (Q-DESK-783 A): face none 0.75 with the disqualified types scaled down (strip 0.04, blaze 0.02, snip 0.03; star kept);
 * per-leg chance 0.10 -> 0.05; leg type mix, cap and every other key unchanged.
 *
 * Q-DESK-853 was answered on 2026-12-17, and Q-DESK-964 A (2026-12-21) adds the rule by sex. That later contract is tested in
 * breedColorBatch5.integration.test.mjs; this file keeps the step above, which its migration must still give.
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
const breedName = 'Fjord horse';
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
    '20261221670000_fjord_horse_white_markings_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Fjord horse.txt'), 'utf8'),
  'Fjord horse.txt',
);

const oldMarkingBias = {
  face: { none: 0.7, star: 0.16, strip: 0.06, blaze: 0.03, snip: 0.05 },
  legsGeneralProbability: 0.1,
  legSpecificProbabilities: { coronet: 0.45, pastern: 0.3, sock: 0.15, stocking: 0.1 },
  maxLegsMarked: 2,
};
const newMarkingBias = {
  face: { none: 0.75, star: 0.16, strip: 0.04, blaze: 0.02, snip: 0.03 },
  legsGeneralProbability: 0.05,
  legSpecificProbabilities: { coronet: 0.45, pastern: 0.3, sock: 0.15, stocking: 0.1 },
  maxLegsMarked: 2,
};

// Owner ruling Q-DESK-964 A (Equoria-zswzv; authorises changing this test). Old contract: this migration leaves today's breed file.
// New contract: a later migration limited face white by sex and removed leg white, so this one leaves the values recorded here.
const replayed = { ...profile, markingBias: newMarkingBias };

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Fjord horse white markings step (Equoria-lzgzb)', () => {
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

  it('the database row equals the seed', () => {
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('is one small step: no weight moves more than 5 points and the weights still sum to 1', () => {
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(replayed.markingBias.face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    for (const key of Object.keys(oldMarkingBias.legSpecificProbabilities)) {
      expect(
        Math.abs(replayed.markingBias.legSpecificProbabilities[key] - oldMarkingBias.legSpecificProbabilities[key]),
      ).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    expect(Object.values(replayed.markingBias.face).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 10);
    expect(Object.values(replayed.markingBias.legSpecificProbabilities).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 10);
    expect(oldMarkingBias.legsGeneralProbability - replayed.markingBias.legsGeneralProbability).toBeCloseTo(0.05, 10);
    expect(replayed.markingBias.face.none - oldMarkingBias.face.none).toBeCloseTo(0.05, 10);
    // Star (the one allowed face mark) and the leg type mix are untouched.
    expect(replayed.markingBias.face.star).toBe(oldMarkingBias.face.star);
    expect(replayed.markingBias.legSpecificProbabilities).toEqual(oldMarkingBias.legSpecificProbabilities);
  });

  it('the real generator draws the stepped face and leg shares', () => {
    const rolls = 200000;
    const faceRng = seededRng(7831);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(replayed.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newMarkingBias.face)) {
      const tolerance = 4 * Math.sqrt((p * (1 - p)) / rolls);
      expect(Math.abs(faceCounts[key] / rolls - p)).toBeLessThan(tolerance);
    }

    const legRng = seededRng(78310);
    const legRolls = 100000;
    let marked = 0;
    for (let i = 0; i < legRolls; i++) {
      const legs = generateLegMarkings(replayed.markingBias, legRng);
      marked += Object.values(legs).filter(leg => leg !== 'none').length;
    }
    // Each of 4 legs marks at 0.05; the cap of 2 binds only on rare 3+ draws (about 0.5% of horses), so the per-leg share
    // sits just under 0.05. The old seed gave about 0.098: far outside this band.
    const perLeg = marked / (legRolls * 4);
    expect(perLeg).toBeGreaterThan(0.045);
    expect(perLeg).toBeLessThan(0.053);
  });

  it('replays the migration twice on the old contract, reaches the step and leaves other rows alone', async () => {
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
        face: replayed.markingBias.face,
        legsGeneralProbability: replayed.markingBias.legsGeneralProbability,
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
// Named for one wide run, never to land (Equoria-dklvd.2).
