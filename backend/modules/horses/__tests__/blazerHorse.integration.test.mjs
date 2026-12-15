/**
 * Blazer horse against the real database (Equoria-3hsla): one breed data set.
 * The database row's colors are the seed file's colors (the 20261214140000 migration), so a new
 * horse of the breed can be Roan or Silver as the seed says.
 *
 * Real DB (equoria_test), no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Blazer horse';

describe('Blazer horse in the real database (Equoria-3hsla)', () => {
  let row;
  let seed;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: breedName },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error(`Breed "${breedName}" is missing from the test database.`);
    }
    seed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Blazer horse.txt'), 'utf8'),
      'Blazer horse.txt',
    );
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seed.profile);
    expect(row.defaultTrait).toBe(seed.defaultTrait);
  });

  it('stores the roan and silver colors at the Q-DESK-687 rates', () => {
    const { allowedAlleles, alleleWeights, shadeBias } = row.breedGeneticProfile;
    expect(allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(alleleWeights.Rn_Roan['Rn/rn']).toBeCloseTo(0.01, 5);
    expect(alleleWeights.Z_Silver['Z/n']).toBeCloseTo(0.015, 5);
    expect(Object.keys(shadeBias)).toEqual(
      expect.arrayContaining(['Blue Roan', 'Red Roan', 'Silver Bay', 'Silver Black']),
    );
  });
});
