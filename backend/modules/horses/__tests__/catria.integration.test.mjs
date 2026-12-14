/**
 * Catria against the real database (Equoria-4dpfe): one breed data set.
 * The database row's genetic profile is the corrected seed file (true-Dun route admitted at the rare default
 * per Q-DESK-752, from Dot's color audit), so the data migration and the seed cannot drift apart.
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

describe('Catria in the real database (Equoria-4dpfe)', () => {
  let row;
  let seed;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: 'Catria' },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error('Breed "Catria" is missing from the test database.');
    }
    seed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Catria.txt'), 'utf8'),
      'Catria.txt',
    );
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seed.profile);
    expect(row.defaultTrait).toBe(seed.defaultTrait);
  });

  it('carries true Dun as D/nd1 at 0.01 in the stored profile', () => {
    expect(row.breedGeneticProfile.allowedAlleles.D_Dun).toContain('D/nd1');
    expect(row.breedGeneticProfile.alleleWeights.D_Dun['D/nd1']).toBeCloseTo(0.01, 4);
  });
});
