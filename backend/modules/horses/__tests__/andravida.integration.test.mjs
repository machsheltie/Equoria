/**
 * Andravida against the real database (Equoria-sf6xb): one breed data set.
 * The database row is the seed file (the Red Roan correction from Dot's color audit,
 * migrations 20261214160000_andravida_red_roan and 20261218150000_andravida_roan_one_percent, Q-DESK-691),
 * and the stored profile lets Rn/rn roll at 0.0125 (1 percent visible roan).
 * Real DB (equoria_test lane), no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Andravida';

describe('Andravida in the real database (Equoria-sf6xb)', () => {
  let row;
  let seedProfile;
  let seedDefaultTrait;

  beforeAll(async () => {
    row = await prisma.breed.findUnique({
      where: { name: breedName },
      select: { id: true, name: true, defaultTrait: true, breedGeneticProfile: true },
    });
    if (!row) {
      throw new Error(`Breed "${breedName}" is missing from the test database.`);
    }
    const parsed = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Andravida.txt'), 'utf8'),
      'Andravida.txt',
    );
    seedProfile = parsed.profile;
    seedDefaultTrait = parsed.defaultTrait;
  }, 60000);

  it('the database row is the seed file: same profile, same default discipline', () => {
    expect(row.breedGeneticProfile).toEqual(seedProfile);
    expect(row.defaultTrait).toBe(seedDefaultTrait);
  });

  it('allows Rn/rn roan next to the grays, and keeps gray at 20 percent', () => {
    const { allowedAlleles, alleleWeights } = row.breedGeneticProfile;
    expect(allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(alleleWeights.Rn_Roan['Rn/rn']).toBeCloseTo(0.0125, 4);
    expect(alleleWeights.G_Gray['G/g'] + alleleWeights.G_Gray['G/G']).toBeCloseTo(0.2, 4);
  });
});
