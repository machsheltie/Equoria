/**
 * Bashkir horse against the real database (Equoria-ewu0q): one breed data set.
 * The database row's genetic profile is the corrected seed file (progressive Grey added per
 * Dot's color audit), so the data migration and the seed cannot drift apart.
 *
 * Real DB (equoria_test or a private lane copy), no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));

describe('Bashkir horse in the real database (Equoria-ewu0q)', () => {
  let row;
  let seed;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: 'Bashkir horse' },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error('Breed "Bashkir horse" is missing from the test database.');
    }
    seed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Bashkir horse.txt'), 'utf8'),
      'Bashkir horse.txt',
    );
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seed.profile);
    expect(row.defaultTrait).toBe(seed.defaultTrait);
  });

  it('carries progressive Grey at G/g 0.05 in the stored profile', () => {
    expect(row.breedGeneticProfile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(row.breedGeneticProfile.alleleWeights.G_Gray['G/g']).toBeCloseTo(0.05, 4);
  });
});
