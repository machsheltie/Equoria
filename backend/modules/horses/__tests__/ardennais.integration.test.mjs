/**
 * Ardennais against the real database (Equoria-xcqmw): one breed data set.
 * The database row is the seed file, so the cream correction (n/Cr 0.03 -> 0.002) lives in
 * both the seed file and the 20261214180000_ardennais_cream_rare migration.
 *
 * Real DB (equoria_test or a private test lane), no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));

describe('Ardennais in the real database (Equoria-xcqmw)', () => {
  let row;
  let seed;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: 'Ardennais' },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error('Breed "Ardennais" is missing from the test database.');
    }
    seed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Ardennais.txt'), 'utf8'),
      'Ardennais.txt',
    );
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seed.profile);
    expect(row.defaultTrait).toBe(seed.defaultTrait);
  });

  it('stores cream as a rare exception only (n/Cr 0.002), not the old routine 3 percent', () => {
    expect(row.breedGeneticProfile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.998, 'n/Cr': 0.002 });
  });
});
