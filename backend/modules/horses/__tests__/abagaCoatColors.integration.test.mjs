/**
 * Abaga coat colors against the real database (owner ruling 2026-12-10,
 * Equoria-5okvg): one breed data set. The database profile of Abaga is its seed
 * file, and rolling new horses from the database profile reaches only the real
 * breed's colors: Nonfading Black, Fading Black and the seven Seal Brown shades.
 *
 * Real DB (equoria_test), real generator, seeded RNG, no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const allowedNames = [
  'Nonfading Black',
  'Fading Black',
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
].sort();

describe('Abaga coat colors in the real database (Equoria-5okvg)', () => {
  let dbProfile;
  let seedProfile;

  beforeAll(async () => {
    const row = await prisma.breed.findUnique({ where: { name: 'Abaga' }, select: { breedGeneticProfile: true } });
    if (!row) {
      throw new Error('Seeded breed "Abaga" is missing; run npm run seed:breeds.');
    }
    dbProfile = row.breedGeneticProfile;
    seedProfile = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Abaga.txt'), 'utf8'),
      'Abaga.txt',
    ).profile;
  }, 60000);

  it('the database profile is the seed file', () => {
    expect(dbProfile).toEqual(seedProfile);
  });

  it('rolling from the database profile reaches only the real breed colors', () => {
    const rng = seededRng(20261211);
    const names = new Set();
    for (let i = 0; i < 20000; i++) {
      names.add(calculateBreedPhenotype(generateGenotype(dbProfile, rng), dbProfile, rng).colorName);
    }
    expect([...names].sort()).toEqual(allowedNames);
  });
});
