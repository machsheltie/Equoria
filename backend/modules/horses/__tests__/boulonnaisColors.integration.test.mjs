/**
 * Boulonnais colors against the real database (Equoria-z5q0t): one breed data set.
 * The database row is the seed file, so the Red Roan and Bay Roan correction reaches new horses.
 * Real DB (equoria_test or the lane database), no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));

describe('Boulonnais colors in the real database (Equoria-z5q0t)', () => {
  let row;
  let seed;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: 'Boulonnais' },
      select: { defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error('Breed "Boulonnais" is missing; apply the 20261218120000_boulonnais_roan_one_percent migration.');
    }
    seed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Boulonnais.txt'), 'utf8'),
      'Boulonnais.txt',
    );
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seed.profile);
    expect(row.defaultTrait).toBe(seed.defaultTrait);
  });

  it('allows roan, so Red Roan and Bay Roan can be rolled, and keeps Pinto off', () => {
    const profile = row.breedGeneticProfile;
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.9714, 'Rn/rn': 0.0286 });
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
  });
});
