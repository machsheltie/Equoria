/**
 * Bosnian Mountain Horse against the real database (Equoria-6q7fq): one breed data set.
 * The database row's genetic profile is the corrected seed file (Grey removed, true-Dun route restored per
 * Dot's color audit, then Q-DESK-692 A Chestnut and white and the Q-DESK-682 B Dun step), so the data migrations and the
 * seed cannot drift apart.
 *
 * Equoria-6rvlc (owner rulings Q-DESK-692 A and 682 B, which authorise changing this test). Old contract: e/e 0.15,
 * E/e 0.48, E/E 0.37. New contract: a second small step, e/e 0.1, E/e 0.5082, E/E 0.3918.
 * Equoria-2b6fq (Q-DESK-692 A and 682 B, which authorise changing this test): a third small step, e/e 0.05, E/e 0.5364,
 * E/E 0.4136.
 * Equoria-wwrai (Q-DESK-682 B, which authorises changing this test). Old contract: D/nd1 0.02, D/nd2 0.03. New contract: a
 * further half step, D/nd1 0.03 and D/nd2 0.045.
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

  it('carries no Grey, true Dun at its approved weights, fewer Chestnuts and only small white in the stored profile', () => {
    const profile = row.breedGeneticProfile;
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.5364, 'E/E': 0.4136 });
    expect(profile.alleleWeights.D_Dun['D/nd1']).toBeCloseTo(0.03, 4);
    expect(profile.alleleWeights.D_Dun['D/nd2']).toBeCloseTo(0.045, 4);
    expect(profile.markingBias.face).toEqual({ none: 0.58, star: 0.26, strip: 0.16 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.15);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({ coronet: 0.55, pastern: 0.45 });
  });
});
