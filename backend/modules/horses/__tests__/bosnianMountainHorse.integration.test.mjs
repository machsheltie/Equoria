/**
 * Bosnian Mountain Horse against the real database (Equoria-6q7fq): one breed data set.
 * The database row's genetic profile is the corrected seed file (Grey removed, true-Dun route restored per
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

describe('Bosnian Mountain Horse in the real database (Equoria-6q7fq)', () => {
  let row;
  let seed;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: 'Bosnian Mountain Horse' },
      select: { name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error('Breed "Bosnian Mountain Horse" is missing from the test database.');
    }
    seed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Bosnian Mountain Horse.txt'), 'utf8'),
      'Bosnian Mountain Horse.txt',
    );
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seed.profile);
    expect(row.defaultTrait).toBe(seed.defaultTrait);
  });

  it('carries no Grey and true Dun at D/nd2 0.13 in the stored profile', () => {
    expect(row.breedGeneticProfile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(row.breedGeneticProfile.alleleWeights.D_Dun['D/nd2']).toBeCloseTo(0.13, 4);
  });
});
