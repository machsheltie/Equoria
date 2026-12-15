/**
 * American Cream Draft against the real database (Equoria-2nchm): the database row is the seed file,
 * including the single-Cream correction (Cr_Cream n/n and n/Cr, n/Cr 0.005, Q-DESK-693) from Dot's color audit.
 *
 * Real DB (a private lane or equoria_test), no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'American Cream Draft';

describe('American Cream Draft in the real database (Equoria-2nchm)', () => {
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
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', `${breedName}.txt`), 'utf8'),
      `${breedName}.txt`,
    );
  }, 60000);

  it('the database row is the seed file: same profile, same default trait', () => {
    expect(row.breedGeneticProfile).toEqual(seed.profile);
    expect(row.defaultTrait).toBe(seed.defaultTrait);
  });

  it('carries one Cream copy and no Cream pair', () => {
    expect(row.breedGeneticProfile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(row.breedGeneticProfile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.005 });
  });
});
