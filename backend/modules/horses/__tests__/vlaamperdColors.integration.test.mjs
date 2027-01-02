/**
 * Vlaamperd visible Chestnut and white markings, one small step lower (Equoria-eypd9, Q-DESK-682 B, Q-DESK-783 A). Real
 * database (equoria_test or its private lane), real generators, no mocks.
 *
 * Old contract (seed on master): E_Extension e/e 0.02, E/e 0.20, E/E 0.78; face none 0.55, star 0.22, strip 0.12, blaze 0.04,
 * snip 0.07; legsGeneralProbability 0.20; leg types coronet 0.40, pastern 0.30, sock 0.18, stocking 0.12.
 * New ruling (2023 breeders' standard: jet-black unmarked stallions, mares only a small forehead mark and hind-foot white): visible
 * Chestnut 2 -> 0 points (within the 5-point cap), carriers E/e kept at 0.20 and e/e still an allowed genotype; face star 0.20,
 * strip 0.10, blaze 0.03 (none 0.60, snip 0.07 kept); the per-leg chance stays and 5 points move within the leg type mix from
 * stocking to coronet (coronet 0.45, stocking 0.07).
 *
 * Equoria-dklvd.2 (owner ruling Q-DESK-1327, which authorises changing this test). Old contract: this migration leaves
 * today's seed, with e/e 0. New contract: a later migration gives e/e 0.005 of the carriers' weight, so this one leaves the
 * weights recorded in `replayed`, and foalColorsSoldMigrations.integration.test.mjs takes them on to the seed.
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
const breedName = 'Vlaamperd';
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
    '20261221460000_vlaamperd_colors_markings',
    'migration.sql',
  ),
  'utf8',
);
const { profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Vlaamperd.txt'), 'utf8'),
  'Vlaamperd.txt',
);

const oldExtension = { 'e/e': 0.02, 'E/e': 0.2, 'E/E': 0.78 };
const oldMarkingBias = {
  face: { none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 },
  legsGeneralProbability: 0.2,
  legSpecificProbabilities: { coronet: 0.4, pastern: 0.3, sock: 0.18, stocking: 0.12 },
  maxLegsMarked: 4,
};
const newMarkingBias = {
  face: { none: 0.6, star: 0.2, strip: 0.1, blaze: 0.03, snip: 0.07 },
  legsGeneralProbability: 0.2,
  legSpecificProbabilities: { coronet: 0.45, pastern: 0.3, sock: 0.18, stocking: 0.07 },
  maxLegsMarked: 4,
};

// What this migration leaves.
const replayed = {
  ...profile,
  alleleWeights: { ...profile.alleleWeights, E_Extension: { 'e/e': 0, 'E/e': 0.2, 'E/E': 0.8 } },
};

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.E_Extension = { ...oldExtension };
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  return previous;
};

describe('Vlaamperd Chestnut and white markings step (Equoria-eypd9)', () => {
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

  it('the seed and the database row carry the stepped extension weights and markings', () => {
    for (const p of [profile, row.breedGeneticProfile]) {
      expect(p.alleleWeights.E_Extension).toEqual({ 'e/e': 0.005, 'E/e': 0.195, 'E/E': 0.8 });
      expect(p.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
      expect(p.markingBias).toEqual(newMarkingBias);
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('no weight moves more than 5 points, Chestnut and white only fall, carriers give 0.005, agouti stays', () => {
    const e = profile.alleleWeights.E_Extension;
    expect(oldExtension['e/e'] - e['e/e']).toBeCloseTo(0.015, 12);
    expect(oldExtension['E/e'] - e['E/e']).toBeCloseTo(0.005, 12);
    for (const key of Object.keys(oldExtension)) {
      expect(Math.abs(e[key] - oldExtension[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    const face = profile.markingBias.face;
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    expect(oldMarkingBias.face.none - face.none).toBeCloseTo(-0.05, 10);
    expect(face.snip).toBe(oldMarkingBias.face.snip);
    expect(Object.values(face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    // One leg move only: the per-leg chance stays and 5 points move from the tall marks to the small one.
    expect(profile.markingBias.legsGeneralProbability).toBe(oldMarkingBias.legsGeneralProbability);
    const leg = profile.markingBias.legSpecificProbabilities;
    const oldLeg = oldMarkingBias.legSpecificProbabilities;
    expect(Object.values(leg).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(oldLeg.stocking - leg.stocking).toBeCloseTo(0.05, 10);
    expect(leg.sock).toBe(oldLeg.sock);
    expect(leg.coronet - oldLeg.coronet).toBeCloseTo(0.05, 10);
    expect(leg.pastern).toBe(oldLeg.pastern);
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
    const pLeg = 0.2;
    const legTotal = legRolls * 4;
    expect(Math.abs(markedLegs / legTotal - pLeg)).toBeLessThan(4 * Math.sqrt((pLeg * (1 - pLeg)) / legTotal));
    for (const [type, p] of Object.entries(newMarkingBias.legSpecificProbabilities)) {
      expect(Math.abs(types[type] / markedLegs - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / markedLegs));
    }
  });

  it('replays the migration twice on the old contract, reaches what it wrote and leaves other rows alone', async () => {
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
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights).toEqual({ E_Extension: replayed.alleleWeights.E_Extension });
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
