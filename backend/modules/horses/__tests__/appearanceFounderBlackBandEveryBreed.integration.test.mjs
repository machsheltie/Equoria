/**
 * Equoria-mihas: a founder horse's black distribution sits in its legacy Agouti
 * band for EVERY seeded breed, with no chance deciding the result.
 *
 * Master CI failed intermittently because the starter test demanded the plain
 * band while the founder draw rarely and legitimately puts a dominant-A bay
 * founder in the A+ band (Wild Bay, Q-DESK-624). This test removes the chance:
 * for each breed's real stored means it forces both sides of that draw, for
 * every anchor allele, and checks the exact band the contract allows.
 *
 * Real seeded breed rows, real builder. No mocks.
 */

import { describe, it, expect, beforeAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { buildBreedSeedTendencyRecord, canDrawWildBay } from '../index.mjs';
import { legacyAgoutiBands } from '../services/appearanceTendencyModel.mjs';

// Rolls the Wild Bay chance forces: below 1% takes it, anything else refuses it.
const takeWildBay = 0.005;
const refuseWildBay = 0.5;

/** A rng that answers `first` once, then the distribution centre (0.5). */
function rngStartingWith(first) {
  let used = false;
  return () => {
    if (used) {
      return 0.5;
    }
    used = true;
    return first;
  };
}

function bandOf(value) {
  return Object.keys(legacyAgoutiBands).find(
    band => value >= legacyAgoutiBands[band][0] && value <= legacyAgoutiBands[band][1],
  );
}

let breeds;

beforeAll(async () => {
  const rows = await prisma.breed.findMany({ select: { name: true, breedGeneticProfile: true } });
  breeds = rows.filter(row => row.breedGeneticProfile?.appearanceTendencyMeans);
}, 30000);

describe('founder black distribution band, every breed', () => {
  it('finds the seeded breeds', () => {
    expect(breeds.length).toBeGreaterThan(50);
  });

  it('puts each anchor allele in its own band, and a Wild Bay draw only on a bay founder with dominant A', () => {
    const failures = [];
    for (const breed of breeds) {
      const breedMeans = breed.breedGeneticProfile.appearanceTendencyMeans;
      for (const agouti of ['A+/a', 'A/a', 'A/A', 'At/a', 'At/At', 'A/At']) {
        for (const extension of ['E/E', 'E/e', 'e/e']) {
          const colorGenotype = { E_Extension: extension, A_Agouti: agouti };
          const anchor = ['A+', 'A', 'At'].find(allele => agouti.split('/').includes(allele));
          const eligible = canDrawWildBay(colorGenotype, anchor);
          for (const roll of [takeWildBay, refuseWildBay]) {
            const record = buildBreedSeedTendencyRecord({
              breedMeans,
              colorGenotype,
              rng: rngStartingWith(roll),
            });
            const value = record.values?.bayBlackDistribution;
            const expected = eligible && roll === takeWildBay ? 'A+' : anchor;
            if (bandOf(value) !== expected) {
              failures.push(
                `${breed.name} ${agouti} ${extension} roll ${roll}: ${value} is band ${bandOf(value)}, want ${expected}`,
              );
            }
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });
});
