/**
 * Equoria-mihas: a founder horse's black distribution sits in its legacy Agouti
 * band for EVERY seeded breed, with no chance deciding the result.
 *
 * Equoria-8xxnf.36 changed the contract. Old (Q-DESK-624, 2026-12-11): 1% of bay
 * founders drew the A+ band (Wild Bay) whatever they showed. New (owner
 * 2026-12-22): every bay breed rolls Wild Bay itself, so the band is the anchor's
 * own unless the horse is shown as a Wild Bay. For each breed's real stored means
 * this gives every anchor allele a low first roll and a middle one, with and
 * without the Wild Bay name.
 *
 * Real seeded breed rows, real builder. No mocks.
 */

import { describe, it, expect, beforeAll } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { buildBreedSeedTendencyRecord } from '../index.mjs';
import { legacyAgoutiBands } from '../services/appearanceTendencyModel.mjs';

// The first of these was a hidden Wild Bay for an ordinary bay under the old contract.
const firstRolls = [0.005, 0.5];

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

  it('puts each anchor allele in its own band whatever is rolled, and only a horse shown as Wild Bay in the A+ band', () => {
    const failures = [];
    for (const breed of breeds) {
      const breedMeans = breed.breedGeneticProfile.appearanceTendencyMeans;
      for (const agouti of ['A+/a', 'A/a', 'A/A', 'At/a', 'At/At', 'A/At']) {
        for (const extension of ['E/E', 'E/e', 'e/e']) {
          const colorGenotype = { E_Extension: extension, A_Agouti: agouti };
          const anchor = ['A+', 'A', 'At'].find(allele => agouti.split('/').includes(allele));
          for (const roll of firstRolls) {
            for (const [colorName, expected] of [
              ['Standard Bay', anchor],
              ['Wild Bay', 'A+'],
            ]) {
              const record = buildBreedSeedTendencyRecord({
                breedMeans,
                colorGenotype,
                phenotype: { colorName },
                rng: rngStartingWith(roll),
              });
              const value = record.values?.bayBlackDistribution;
              if (bandOf(value) !== expected) {
                failures.push(
                  `${breed.name} ${agouti} ${extension} ${colorName} roll ${roll}: ${value} is band ${bandOf(value)}, want ${expected}`,
                );
              }
            }
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });
});
