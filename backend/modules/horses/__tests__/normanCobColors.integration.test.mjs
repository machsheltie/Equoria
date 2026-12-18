/**
 * Norman Cob progressive Grey and classic Roan, one small step lower (Equoria-cfm2s, Q-DESK-682 B). Real database
 * (private lane), real generator, no mocks.
 *
 * Old contract (seed on master): Grey carriers 7% (g/g 0.93, G/g 0.07), Roan carriers 3% (rn/rn 0.97, Rn/rn 0.03).
 * Evidence: the IFCE Cob Normand breeding program (section 4) and ancestry registration (Art. 4) admit Bay and Chestnut
 * shades and noir pangare, with head and leg white; Grey and Roan are not in the book (qualitative, no numbers).
 * New ruling (Q-DESK-682 B): move only in the direction the research shows, never to a quoted number, within the
 * 5-point cap: Grey 7% -> 2% (g/g 0.98, G/g 0.02) and Roan 3% -> 0% (rn/rn 1, Rn/rn 0; only 3 points exist). Both
 * genotypes stay allowed, so carriers already in the game still breed. The base colors, markings, modifiers and shade
 * maps stay. Existing horses keep their coats.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Norman Cob';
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
    '20261221930000_norman_cob_colors_correction',
    'migration.sql',
  ),
  'utf8',
);
const { name: parsedName, profile } = parseBreedSourceFile(
  readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Norman Cob.txt'), 'utf8'),
  'Norman Cob.txt',
);

const oldGrey = { 'g/g': 0.93, 'G/g': 0.07 };
const oldRoan = { 'rn/rn': 0.97, 'Rn/rn': 0.03 };
const newGrey = { 'g/g': 0.98, 'G/g': 0.02 };
const newRoan = { 'rn/rn': 1, 'Rn/rn': 0 };

const priorProfile = () => {
  const previous = JSON.parse(JSON.stringify(profile));
  previous.alleleWeights.G_Gray = { ...oldGrey };
  previous.alleleWeights.Rn_Roan = { ...oldRoan };
  return previous;
};

describe('Norman Cob Grey and Roan step (Equoria-cfm2s)', () => {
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

  it('reads its own seed file, and the seed and the database row both carry the stepped Grey and Roan', () => {
    expect(parsedName).toBe(breedName);
    for (const source of [profile, row.breedGeneticProfile]) {
      expect(source.alleleWeights.G_Gray).toEqual(newGrey);
      expect(source.alleleWeights.Rn_Roan).toEqual(newRoan);
      expect(source.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
      expect(source.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    }
    expect(row.breedGeneticProfile).toEqual(profile);
  });

  it('is within the 5-point cap: Grey carriers fall exactly 5 points, Roan 3 points, base colors do not move', () => {
    expect(oldGrey['G/g']).toBeCloseTo(0.07, 10);
    expect(profile.alleleWeights.G_Gray['G/g']).toBeCloseTo(0.02, 10);
    expect(oldRoan['Rn/rn']).toBeCloseTo(0.03, 10);
    expect(profile.alleleWeights.Rn_Roan['Rn/rn']).toBe(0);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.45, 'E/E': 0.25 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
  });

  it('the real generator rolls the stepped Grey genotypes and never a Roan carrier from the seed profile', () => {
    const rolls = 200000;
    const rng = seededRng(7843);
    const counts = { 'g/g': 0, 'G/g': 0 };
    let roanCarriers = 0;
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      counts[genotype.G_Gray]++;
      if (genotype.Rn_Roan.includes('Rn')) {
        roanCarriers++;
      }
    }
    for (const [key, p] of Object.entries(newGrey)) {
      expect([key, Math.abs(counts[key] / rolls - p) < 4 * Math.sqrt((p * (1 - p)) / rolls)]).toEqual([key, true]);
    }
    expect(roanCarriers).toBe(0);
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

  it('keeps unrelated profile data when alleleWeights is missing', async () => {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`CREATE TEMP TABLE "breeds" ("name" text PRIMARY KEY, "breedGeneticProfile" jsonb) ON COMMIT DROP`;
      await tx.$executeRaw`INSERT INTO "breeds" VALUES (${breedName}, ${JSON.stringify({ booleanModifiersPrevalence: profile.booleanModifiersPrevalence })}::jsonb)`;
      await tx.$executeRawUnsafe(migrationSql);
      const [result] = await tx.$queryRaw`SELECT "breedGeneticProfile" FROM "breeds"`;
      expect(result.breedGeneticProfile.booleanModifiersPrevalence).toEqual(profile.booleanModifiersPrevalence);
      expect(result.breedGeneticProfile.alleleWeights).toEqual({ G_Gray: newGrey, Rn_Roan: newRoan });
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
