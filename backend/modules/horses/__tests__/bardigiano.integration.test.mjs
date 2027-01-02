/**
 * Bardigiano against the real database (Equoria-9f1hr): one breed data set. The database row is the
 * seed file, so the corrected colors (rare Chestnut, every Bay shade, restrained white) reach the game.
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

  it('has the rare Chestnut genotype, every Bay shade, and no blaze, snip, sock or stocking', () => {
    const profile = row.breedGeneticProfile;
    // Equoria-dklvd.2 (owner ruling Q-DESK-1327, which authorises changing this test). Old contract: no e/e, so
    // Chestnut came in foals only. New contract: a few new horses are Chestnut.
    expect(profile.allowedAlleles.E_Extension).toContain('e/e');
    expect(profile.alleleWeights.E_Extension['e/e']).toBe(0.005);
    // Owner ruling 2026-12-17 (Equoria-j6cg4; authorises changing this test). Old contract, from a color audit: no
    // light Bay. New contract: a breed that is bay has every bay shade.
    expect(Object.keys(profile.shadeBias.Bay).sort()).toEqual([
      'blood',
      'copper',
      'dark',
      'honey',
      'light',
      'standard',
    ]);
    expect(Object.keys(profile.markingBias.face).sort()).toEqual(['none', 'star', 'strip']);
    expect(Object.keys(profile.markingBias.legSpecificProbabilities).sort()).toEqual(['coronet', 'pastern']);
    expect(profile.markingBias.maxLegsMarked).toBe(1);
    expect(profile.markingBias.maxLegsMarkedBySex).toEqual({ male: 1, female: 2 });
  });
});
