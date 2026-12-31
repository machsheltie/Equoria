/**
 * Azteca follows the Mexican AMCCRA main studbook (Equoria-bjpoc, Q-DESK-680 A, Q-DESK-783 A). Real database
 * (equoria_test or its private lane), real genotype and marking generators, no mocks.
 *
 * Old contract (seed on master): Tobiano allowed to/to 0.90, TO/to 0.09, TO/TO 0.01; face none 0.28, star 0.24,
 * strip 0.16, blaze 0.18, snip 0.14; legsGeneralProbability 0.50; leg type weights coronet 0.25, pastern 0.26,
 * sock 0.26, stocking 0.23; maxLegsMarked 4.
 * New ruling: the Mexican standard (2023, zfdp.de Zuchtprogramm Azteke p. 7) excludes Pinto, white above knee or hock
 * and excessive facial white, and prefers minimal white. Tobiano is removed (to/to only); strip, blaze, snip and the
 * per-leg chance go one small step lower (Q-DESK-783 A, no family over 5 points): strip 0.14, blaze 0.16, snip 0.13,
 * none 0.33, star 0.24 unchanged; legs 0.45; type mix and cap unchanged. Sabino1 (SB1/n 0.05) is kept: white-marking
 * gene rates wait on Dot's research (Q-DESK-683). No other locus moves.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateFaceMarking, generateLegMarkings } from '../services/markingGenerationService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Azteca';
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
    '20261217830000_azteca_mexican_standard_no_tobiano_markings_step',
    'migration.sql',
  ),
  'utf8',
);
const { profile, name: parsedName } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Azteca.txt'), 'utf8'),
  'Azteca.txt',
);

const oldMarkingBias = {
  face: { none: 0.28, star: 0.24, strip: 0.16, blaze: 0.18, snip: 0.14 },
  legsGeneralProbability: 0.5,
  legSpecificProbabilities: { coronet: 0.25, pastern: 0.26, sock: 0.26, stocking: 0.23 },
  maxLegsMarked: 4,
};
const newFace = { none: 0.33, star: 0.24, strip: 0.14, blaze: 0.16, snip: 0.13 };

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.markingBias = JSON.parse(JSON.stringify(oldMarkingBias));
  previous.allowedAlleles.TO_Tobiano = ['to/to', 'TO/to', 'TO/TO'];
  previous.alleleWeights.TO_Tobiano = { 'to/to': 0.9, 'TO/to': 0.09, 'TO/TO': 0.01 };
  return previous;
};

describe('Azteca Mexican standard: no Tobiano, white one step lower (Equoria-bjpoc)', () => {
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

  it('parses the Azteca seed and the database row equals it', () => {
    expect(parsedName).toBe('Azteca');
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('the seed and the database row carry the stepped markings and a Tobiano-free pool', () => {
    for (const p of [profile, row.breedGeneticProfile]) {
      expect(p.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
      expect(p.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
      expect(p.markingBias.face.none).toBeCloseTo(0.33, 10);
      expect(p.markingBias.face.star).toBe(0.24);
      expect(p.markingBias.face.strip).toBeCloseTo(0.14, 10);
      expect(p.markingBias.face.blaze).toBeCloseTo(0.16, 10);
      expect(p.markingBias.face.snip).toBeCloseTo(0.13, 10);
      expect(p.markingBias.legsGeneralProbability).toBe(0.45);
      expect(p.markingBias.legSpecificProbabilities).toEqual(oldMarkingBias.legSpecificProbabilities);
      expect(p.markingBias.maxLegsMarked).toBe(4);
      // Kept: Sabino1 and the other white-gene rates are untouched (Q-DESK-683).
      expect(p.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.95, 'SB1/n': 0.05 });
    }
  });

  it('no marking family moves more than 5 points and the face weights still sum to 1', () => {
    for (const key of Object.keys(oldMarkingBias.face)) {
      expect(Math.abs(profile.markingBias.face[key] - oldMarkingBias.face[key])).toBeLessThanOrEqual(0.05 + 1e-9);
    }
    const white = ['strip', 'blaze', 'snip'].reduce((sum, key) => sum + profile.markingBias.face[key], 0);
    const oldWhite = ['strip', 'blaze', 'snip'].reduce((sum, key) => sum + oldMarkingBias.face[key], 0);
    expect(oldWhite - white).toBeCloseTo(0.05, 10);
    expect(Object.values(profile.markingBias.face).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(oldMarkingBias.legsGeneralProbability - profile.markingBias.legsGeneralProbability).toBeCloseTo(0.05, 10);
  });

  it('the real generator draws the stepped face and leg shares from the seed profile', () => {
    const rolls = 200000;
    const faceRng = seededRng(20261217);
    const faceCounts = { none: 0, star: 0, strip: 0, blaze: 0, snip: 0 };
    for (let i = 0; i < rolls; i++) {
      faceCounts[generateFaceMarking(profile.markingBias, faceRng)]++;
    }
    for (const [key, p] of Object.entries(newFace)) {
      const tolerance = 4 * Math.sqrt((p * (1 - p)) / rolls);
      expect(Math.abs(faceCounts[key] / rolls - p)).toBeLessThan(tolerance);
    }

    const legRng = seededRng(202612170);
    const legRolls = 100000;
    let marked = 0;
    for (let i = 0; i < legRolls; i++) {
      const legs = generateLegMarkings(profile.markingBias, legRng);
      marked += Object.values(legs).filter(leg => leg !== 'none').length;
    }
    // Each of 4 legs marks at 0.45; the old seed gave 0.50.
    const perLeg = marked / (legRolls * 4);
    const tolerance = 4 * Math.sqrt((0.45 * 0.55) / (legRolls * 4));
    expect(Math.abs(perLeg - 0.45)).toBeLessThan(tolerance);
  });

  it('the real generator never rolls a Tobiano gene or a Tobiano coat, and Sabino1 stays near 5 percent', () => {
    const rolls = 60000;
    const rng = seededRng(1217830);
    let tobiano = 0;
    let tobianoName = 0;
    let sabino = 0;
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      if (genotype.TO_Tobiano !== 'to/to') {
        tobiano++;
      }
      if (/tobiano/i.test(phenotype.colorName)) {
        tobianoName++;
      }
      if (genotype.SB1_Sabino1 === 'SB1/n') {
        sabino++;
      }
    }
    expect(tobiano).toBe(0);
    expect(tobianoName).toBe(0);
    expect(Math.abs(sabino / rolls - 0.05)).toBeLessThan(4 * Math.sqrt((0.05 * 0.95) / rolls));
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

  it('keeps unrelated profile data when markingBias is missing or null', async () => {
    for (const optional of [{}, { markingBias: null }]) {
      await prisma.$transaction(async tx => {
        await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
        const base = {
          allowedAlleles: { TO_Tobiano: ['to/to', 'TO/to'] },
          alleleWeights: { TO_Tobiano: { 'to/to': 0.9, 'TO/to': 0.1 } },
          booleanModifiersPrevalence: profile.booleanModifiersPrevalence,
          ...optional,
        };
        await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify(base)}::jsonb)`;
        await tx.$executeRawUnsafe(migrationSql);
        const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
        expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
        expect(result.breedGeneticProfile.markingBias).toEqual({
          face: profile.markingBias.face,
          legsGeneralProbability: profile.markingBias.legsGeneralProbability,
        });
      });
    }
  });

  it('leaves non-object profiles and profiles without allele objects untouched', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES
        (${breedName}, NULL), (${breedName}, 'null'::jsonb), (${breedName}, '[]'::jsonb), (${breedName}, '"legacy"'::jsonb),
        (${breedName}, '{}'::jsonb)`;
      expect(await tx.$executeRawUnsafe(migrationSql)).toBe(0);
    });
  });
});
// throwaway: run by name for Equoria-lvdh1
