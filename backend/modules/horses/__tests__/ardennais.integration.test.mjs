/**
 * Ardennais against the real database (Equoria-xcqmw): one breed data set.
 * The database row is the seed file, so the cream correction (n/Cr 0.03 -> 0.002) lives in
 * both the seed file and the 20261214180000_ardennais_cream_rare migration.
 *
 * Real DB (equoria_test or a private test lane), no mocks.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors and Q-DESK-1311; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 *
 * Grey goes down (Equoria-dklvd.5; owner rulings Q-DESK-681 A and 682 B, which authorize changing this test), in two
 * steps: the migrations 20270103130000_ardennais_grey_step_one and 20270103220200_ardennais_grey_step_two. Old contract:
 * the row and the seed file hold the first step. New contract: they hold the second and last step.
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

  it('stores cream as a rare exception only (0.002 of new horses), not the old routine 3 percent', () => {
    expect(row.breedGeneticProfile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.998, 'n/Cr': 0.0016, 'Cr/Cr': 0.0004 });
  });

  it('stores the second and last step down of grey, in the row and in the seed file', () => {
    const grey = { 'g/g': 0.995, 'G/g': 0.004, 'G/G': 0.001 };
    expect(row.breedGeneticProfile.alleleWeights.G_Gray).toEqual(grey);
    expect(seed.profile.alleleWeights.G_Gray).toEqual(grey);
  });
});
