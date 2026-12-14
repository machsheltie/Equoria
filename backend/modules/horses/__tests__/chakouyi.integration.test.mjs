/**
 * Chakouyi against the real database (Equoria-axr9z): one breed data set.
 * The database row's genetic profile is the corrected seed file (founder color mix moved one 5-point step toward the Tianzhu gazetteer,
 * Q-DESK-682 B, from Dot's color audit), so the data migration and the seed cannot drift apart.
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

describe('Chakouyi in the real database (Equoria-axr9z)', () => {
  let row;
  let seed;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: 'Chakouyi' },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error('Breed "Chakouyi" is missing from the test database.');
    }
    seed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Chakouyi.txt'), 'utf8'),
      'Chakouyi.txt',
    );
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seed.profile);
    expect(row.defaultTrait).toBe(seed.defaultTrait);
  });

  it('stores the corrected Grey and Extension weights', () => {
    const weights = row.breedGeneticProfile.alleleWeights;
    expect(weights.G_Gray['G/g']).toBeCloseTo(0.15, 4);
    expect(weights.E_Extension['e/e']).toBeCloseTo(0.2059, 4);
  });
});
