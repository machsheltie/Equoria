/**
 * Bardigiano against the real database (Equoria-9f1hr): one breed data set. The database row is the
 * seed file, so the corrected colors (no Chestnut, no light Bay, restrained white) reach the game.
 * Real DB (equoria_test lane), no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));

describe('Bardigiano in the real database (Equoria-9f1hr)', () => {
  let row;
  let seed;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: 'Bardigiano' },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error('Breed "Bardigiano" is missing from the test database.');
    }
    seed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Bardigiano.txt'), 'utf8'),
      'Bardigiano.txt',
    );
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seed.profile);
    expect(row.defaultTrait).toBe(seed.defaultTrait);
  });

  it('has no Chestnut genotype, no light Bay, and no blaze, snip, sock or stocking', () => {
    const profile = row.breedGeneticProfile;
    expect(profile.allowedAlleles.E_Extension).not.toContain('e/e');
    expect(profile.alleleWeights.E_Extension['e/e']).toBeUndefined();
    expect(profile.shadeBias.Bay.light).toBeUndefined();
    expect(Object.keys(profile.markingBias.face).sort()).toEqual(['none', 'star', 'strip']);
    expect(Object.keys(profile.markingBias.legSpecificProbabilities).sort()).toEqual(['coronet', 'pastern']);
    expect(profile.markingBias.maxLegsMarked).toBe(1);
    expect(profile.markingBias.maxLegsMarkedBySex).toEqual({ male: 1, female: 2 });
  });
});
