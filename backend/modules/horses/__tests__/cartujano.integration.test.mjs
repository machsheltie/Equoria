/**
 * Cartujano against the real database (Equoria-8righ): one breed data set.
 * The database row's genetic profile is the corrected seed file (Grey at 75%, one fixed 5-point step toward the
 * Ministry's 81.56% for Carthusian PRE horses (Q-DESK-682 B), from Dot's color audit), so the data migration and the seed cannot drift apart.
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

describe('Cartujano in the real database (Equoria-8righ)', () => {
  let row;
  let seed;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: 'Cartujano' },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error('Breed "Cartujano" is missing from the test database.');
    }
    seed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Cartujano.txt'), 'utf8'),
      'Cartujano.txt',
    );
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seed.profile);
    expect(row.defaultTrait).toBe(seed.defaultTrait);
  });

  it('carries Grey as g/g 0.25, G/g 0.5357, G/G 0.2143 in the stored profile', () => {
    const weights = row.breedGeneticProfile.alleleWeights.G_Gray;
    expect(weights['g/g']).toBeCloseTo(0.25, 4);
    expect(weights['G/g']).toBeCloseTo(0.5357, 4);
    expect(weights['G/G']).toBeCloseTo(0.2143, 4);
  });
});
