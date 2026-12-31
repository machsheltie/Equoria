/**
 * Mallorquín horse white markings, one small step lower (Equoria-ivsqb, Q-DESK-783 A). Real database (equoria_test or its
 * private lane), real marking generator, no mocks.
 *
 * Old contract (seed on master): face none 0.55, star 0.22, strip 0.12, blaze 0.06, snip 0.05; legsGeneralProbability
 * 0.05; leg type weights coronet 0.50, pastern 0.30, sock 0.12, stocking 0.08; maxLegsMarked 1.
 * New ruling (Q-DESK-783 A; the breeding programme allows only small forehead white and makes limb white eliminatory):
 * face white one small step lower (5 points): none 0.60, star 0.22, strip 0.10, blaze 0.04, snip 0.04. Legs: per-leg chance
 * kept 0.05; 5 points move within the mix from the tall marks to the small one: coronet 0.55, sock 0.09, stocking 0.06.
 * The cap of one leg and every color weight are unchanged.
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
const breedName = 'Mallorquín horse';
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
    '20261221530000_mallorquin_horse_colors',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Mallorquín horse.txt'), 'utf8'),
  'Mallorquín horse.txt',
);

const oldMarkingBias = {
  face: { none: 0.55, star: 0.22, strip: 0.12, blaze: 0.06, snip: 0.05 },
  legsGeneralProbability: 0.05,
  legSpecificProbabilities: { coronet: 0.5, pastern: 0.3, sock: 0.12, stocking: 0.08 },
  maxLegsMarked: 1,
};
const newMarkingBias = {
  face: { none: 0.6, star: 0.22, strip: 0.1, blaze: 0.04, snip: 0.04 },
  legsGeneralProbability: 0.05,
  legSpecificProbabilities: { coronet: 0.55, pastern: 0.3, sock: 0.09, stocking: 0.06 },
  maxLegsMarked: 1,
};

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Mallorquín horse white markings step (Equoria-ivsqb)', () => {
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
      expect(markingBias.face.none).toBeCloseTo(0.6, 10);
      expect(markingBias.face.star).toBeCloseTo(0.22, 10);
      expect(markingBias.face.strip).toBeCloseTo(0.1, 10);
      expect(markingBias.face.blaze).toBeCloseTo(0.04, 10);
      expect(markingBias.face.snip).toBeCloseTo(0.04, 10);
      expect(markingBias.legsGeneralProbability).toBe(0.05);
      expect(markingBias.legSpecificProbabilities).toEqual(newMarkingBias.legSpecificProbabilities);
      expect(markingBias.maxLegsMarked).toBe(1);
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('no marking key moves more than 5 points and the white only falls', () => {
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(profile.markingBias.face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    const white = bias => ['star', 'strip', 'blaze', 'snip'].reduce((sum, key) => sum + bias.face[key], 0);
    expect(white(oldMarkingBias) - white(profile.markingBias)).toBeCloseTo(0.05, 10);
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(Object.values(profile.markingBias.legSpecificProbabilities).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    // One leg move only: the per-leg chance stays and 5 points move from the tall marks to the small one.
    expect(profile.markingBias.legsGeneralProbability).toBe(oldMarkingBias.legsGeneralProbability);
    const leg = profile.markingBias.legSpecificProbabilities;
    const oldLeg = oldMarkingBias.legSpecificProbabilities;
    for (const key of Object.keys(oldLeg)) {
      expect(Math.abs(leg[key] - oldLeg[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    const high = bias => bias.sock + bias.stocking;
    expect(Object.keys(leg).sort()).toEqual(Object.keys(oldLeg).sort());
    expect(high(oldLeg) - high(leg)).toBeCloseTo(0.05, 10);
    expect(leg.sock).toBeLessThan(oldLeg.sock);
    expect(leg.stocking).toBeLessThan(oldLeg.stocking);
    expect(leg.coronet).toBeGreaterThan(oldLeg.coronet);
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

    // At most one leg is marked per horse (cap 1): count the type of the marked leg over many horses.
    const legRng = seededRng(7830);
    const legRolls = 400000;
    let markedHorses = 0;
    const types = { coronet: 0, pastern: 0, sock: 0, stocking: 0 };
    for (let i = 0; i < legRolls; i++) {
      const legs = Object.values(generateLegMarkings(profile.markingBias, legRng));
      expect(legs).toHaveLength(4);
      const marked = legs.filter(leg => leg !== 'none');
      expect(marked.length).toBeLessThanOrEqual(1);
      if (marked.length === 1) {
        markedHorses++;
        types[marked[0]]++;
      }
    }
    // The first leg that rolls marked wins the single slot: P(horse has a marked leg) = 1 - 0.95^4.
    const pHorse = 1 - 0.95 ** 4;
    expect(Math.abs(markedHorses / legRolls - pHorse)).toBeLessThan(4 * Math.sqrt((pHorse * (1 - pHorse)) / legRolls));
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
