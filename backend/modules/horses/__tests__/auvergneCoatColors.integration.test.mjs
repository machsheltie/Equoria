/**
 * Auvergne coat colors against the real database (Equoria-euu1q): one breed data set. The
 * database profile of Auvergne is its seed file, and rolling new horses from the database profile
 * reaches the Bay and Seal Brown shades and, rarely, the Chestnut and Black ones.
 *
 * Real DB, real generator, seeded RNG, no mocks.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));

describe('Auvergne coat colors in the real database (Equoria-euu1q)', () => {
  let dbProfile;
  let seedProfile;

  beforeAll(async () => {
    const row = await prisma.breed.findUnique({ where: { name: 'Auvergne' }, select: { breedGeneticProfile: true } });
    if (!row) {
      throw new Error('Seeded breed "Auvergne" is missing; run npm run seed:breeds.');
    }
    dbProfile = row.breedGeneticProfile;
    seedProfile = parseBreedSourceFile(
      readFileSync(join(here, '..', '..', '..', 'data', 'breeds', 'Auvergne.txt'), 'utf8'),
      'Auvergne.txt',
    ).profile;
  }, 60000);

  it('the database profile is the seed file', () => {
    expect(dbProfile).toEqual(seedProfile);
  });

  it('rolling from the database profile reaches the Bay, Seal Brown, Chestnut and Black shades and no other', () => {
    const rng = seededRng(20261211);
    const names = new Set();
    for (let i = 0; i < 20000; i++) {
      names.add(calculateBreedPhenotype(generateGenotype(dbProfile, rng), dbProfile, rng).colorName);
    }
    expect([...names].sort()).toEqual(
      [
        // Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: three
        // bays and seven seal browns. New contract: every bay shade, wild bay, and no Sealskin without cream.
        'Wild Bay',
        'Blood Bay',
        'Copper Bay',
        'Honey Bay',
        'Golden Bay',
        'Mahogany Bay',
        'Standard Bay',
        'Standard Seal Brown',
        'Dark Seal Brown',
        'Light Seal Brown',
        'Black Seal Brown',
        'Mahogany Seal Brown',
        'Chocolate Seal Brown',
        // Equoria-dklvd.2 (owner ruling Q-DESK-1327, which authorises changing this test).
        // Old contract: no new horse is chestnut or black. New contract: a few are.
        'Standard Chestnut',
        'Red Chestnut',
        'Light Chestnut',
        'Golden Chestnut',
        'Dark Chestnut',
        'Liver Chestnut',
        'Nonfading Black',
        'Fading Black',
      ].sort(),
    );
  });
});
