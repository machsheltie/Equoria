/**
 * Catria white markings, one small step lower (Equoria-j85xn, Q-DESK-783 A). Real database (equoria_test or its private lane),
 * real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.50, star 0.22, strip 0.14, blaze 0.06, snip 0.08; legsGeneralProbability 0.30;
 * leg type weights coronet 0.34, pastern 0.30, sock 0.22, stocking 0.14; maxLegsMarked 4.
 * New ruling (Q-DESK-783 A; the conservation standard lists medium and high stockings as defects, no face evidence):
 * face untouched; per-leg chance and cap kept; 5 points move within the mix from the tall marks to the small one:
 * coronet 0.39, pastern 0.30, sock 0.19, stocking 0.12. Every color weight is unchanged.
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
const breedName = 'Catria';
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
    '20261221580000_catria_white_markings_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Catria.txt'), 'utf8'),
  'Catria.txt',
);

const oldMarkingBias = {
  face: { none: 0.5, star: 0.22, strip: 0.14, blaze: 0.06, snip: 0.08 },
  legsGeneralProbability: 0.3,
  legSpecificProbabilities: { coronet: 0.34, pastern: 0.3, sock: 0.22, stocking: 0.14 },
  maxLegsMarked: 4,
};
const newMarkingBias = {
  face: oldMarkingBias.face,
  legsGeneralProbability: 0.3,
  legSpecificProbabilities: { coronet: 0.39, pastern: 0.3, sock: 0.19, stocking: 0.12 },
  maxLegsMarked: 4,
};

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Catria white markings step (Equoria-j85xn)', () => {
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
      expect(markingBias).toEqual(newMarkingBias);
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('only the leg type mix moves, by 5 points from the tall marks to the small one', () => {
    expect(profile.markingBias.face).toEqual(oldMarkingBias.face);
    expect(profile.markingBias.legsGeneralProbability).toBe(oldMarkingBias.legsGeneralProbability);
    expect(profile.markingBias.maxLegsMarked).toBe(oldMarkingBias.maxLegsMarked);
    const leg = profile.markingBias.legSpecificProbabilities;
    const oldLeg = oldMarkingBias.legSpecificProbabilities;
    expect(Object.keys(leg).sort()).toEqual(Object.keys(oldLeg).sort());
    expect(Object.values(leg).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    for (const key of Object.keys(oldLeg)) {
      expect(Math.abs(leg[key] - oldLeg[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    expect(oldLeg.sock + oldLeg.stocking - (leg.sock + leg.stocking)).toBeCloseTo(0.05, 10);
    expect(leg.sock).toBeLessThan(oldLeg.sock);
    expect(leg.stocking).toBeLessThan(oldLeg.stocking);
    expect(leg.coronet).toBeGreaterThan(oldLeg.coronet);
    expect(leg.pastern).toBe(oldLeg.pastern);
  });

  it('the real generator draws the stepped leg type shares from the seed profile (and the face as before)', () => {
    const rolls = 100000;
    const faceRng = seededRng(783);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newMarkingBias.face)) {
      expect(Math.abs(faceCounts[key] / rolls - p)).toBeLessThanOrEqual(4 * Math.sqrt((p * (1 - p)) / rolls) + 1e-12);
    }

    // Each leg is marked independently (0.30 per leg, up to 4): count the type of every marked leg.
    const legRng = seededRng(7830);
    const horses = 40000;
    let marked = 0;
    const types = { coronet: 0, pastern: 0, sock: 0, stocking: 0 };
    for (let i = 0; i < horses; i++) {
      const legs = Object.values(generateLegMarkings(profile.markingBias, legRng));
      expect(legs).toHaveLength(4);
      for (const leg of legs) {
        if (leg !== 'none') {
          marked++;
          types[leg]++;
        }
      }
    }
    expect(Math.abs(marked / (horses * 4) - 0.3)).toBeLessThan(4 * Math.sqrt((0.3 * 0.7) / (horses * 4)));
    for (const [type, p] of Object.entries(newMarkingBias.legSpecificProbabilities)) {
      expect(Math.abs(types[type] / marked - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / marked));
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
      // The migration writes only the leg type mix, so nothing else is invented for a profile that lacked markingBias.
      expect(result.breedGeneticProfile.markingBias).toEqual({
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
