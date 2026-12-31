/**
 * Adaev coat colors, with Wild Bay only from its gene (Equoria-g3xl4).
 *
 * Owner ruling Q-DESK-1133 A (2026-12-24): "yes, make Wild Bay as rare in Adaev starting horses as in other breeds."
 * It replaces only the Wild Bay part of Q-DESK-941 A. Old contract: Wild Bay was one of seven equal birth shades of bay,
 * and the wild bay allele A+ had the founder weights A+/A+ .002, A+/A .012, A+/a .0323, with every other agouti weight
 * scaled down to make room. New contract, the one every other bay breed follows (Equoria-j6cg4): Bay has no Wild Bay
 * birth shade, and A+ is 1% of A/A and of A/a with no A+/A+ founder. The other agouti weights are the breed's own from
 * before A+ was added. The allowed pairs do not change, so a living horse keeps its genes and still passes them on.
 *
 * Coat checks (coatStreamSuite.mjs), through the real generator and namer. Expected shares are hard-coded in
 * adaevCoatShares.mjs, worked out from the genotype weights by separate arithmetic. They pin the game as it rolls:
 * shadeBias weights that are all multiples of 0.05 are held in 10 slots (coatShade.mjs), so the Red Roan weights
 * 45/35/20 give 5, 4 and 2 slots of 11.
 *   whole  1,000,000 rolls, the seed as it is;
 *   forced 600,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *          rest, gray off; no Cream, one copy and two copies on a third each; true Dun and Roan on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype for each of the 35 shade tables, 0.15 allowed within the color.
 * A sampled tolerance is the smaller of its cap (0.15 points for a coat, 0.3 for a genotype or gray) and 4.2 sampling
 * deviations (sd) of its own share. The seeds are arbitrary and were fixed before any run. Five other seed sets (seed
 * + 11000 ... 55000) were run by script over the 151 sampled checks and none failed: largest deviation 0.0999 points
 * (D_Dun nd2/nd2), largest in sd 3.13 (Dunalino). The genotype tolerances run from 0.018 to 0.21 points.
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (before Equoria-g3xl4, now),
 * then per stream the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed
 * sets. Every seal brown modifier the breed can produce (Seal Brown Roan, Seal Buckskin, Seal Dun, Seal Brown
 * Dunskin, Seal Perlino) is checked by its own name.
 *   color                          old %     new %  streams
 *   Bay                      17.9      21.7  whole 0.078 (4.2 sd; worst 0.039, 2.1 sd); forced 0.028 (4.2 sd; worst 0.014, 2.1 sd)
 *   Bay Dun                    15      14.6  whole 0.15 (4.2 sd; worst 0.036, 1.0 sd); forced 0.095 (4.2 sd; worst 0.036, 1.6 sd)
 *   GREY                       13        13  whole 0.14 (4.2 sd; worst 0.017, 0.5 sd)
 *   Chestnut                 11.3      11.3  whole 0.044-0.062 (4.2 sd; worst 0.029, 1.9 sd); forced 0.025-0.035 (4.2 sd; worst 0.014, 1.7 sd)
 *   Black                    8.07      8.46  whole 0.085 (4.2 sd; worst 0.03, 1.5 sd); forced 0.048 (4.2 sd; worst 0.036, 3.1 sd)
 *   Red Dun                  7.52      7.52  whole 0.11 (4.2 sd; worst 0.034, 1.3 sd); forced 0.078 (4.2 sd; worst 0.021, 1.1 sd)
 *   Grulla                   5.38      5.64  whole 0.097 (4.2 sd; worst 0.033, 1.4 sd); forced 0.068 (4.2 sd; worst 0.021, 1.3 sd)
 *   Seal Brown               3.29      3.45  whole 0.032 (4.2 sd; worst 0.019, 2.6 sd); forced 0.028 (4.2 sd; worst 0.015, 2.3 sd); seal 0.15 (4.2 sd; worst 0.066, 1.9 sd)
 *   Seal Dun                 2.19       2.3  whole 0.063 (4.2 sd; worst 0.02, 1.3 sd); forced 0.068 (4.2 sd; worst 0.032, 2.0 sd)
 *   Buckskin                 1.84      1.91  whole 0.029 (4.2 sd; worst 0.015, 2.2 sd); forced 0.034 (4.2 sd; worst 0.017, 2.2 sd)
 *   Dunskin                  1.32      1.29  whole 0.047 (4.2 sd; worst 0.02, 1.8 sd); forced 0.094 (4.2 sd; worst 0.029, 1.3 sd)
 *   Bay Roan                 1.25      1.22  whole 0.046 (4.2 sd; worst 0.018, 1.6 sd); forced 0.13 (4.2 sd; worst 0.027, 0.9 sd)
 *   Palomino                0.992     0.992  whole 0.017 (4.2 sd; worst 0.011, 2.8 sd); forced 0.032 (4.2 sd; worst 0.015, 1.9 sd)
 *   Bay Dun Roan            0.789      0.77  whole 0.037 (4.2 sd; worst 0.016, 1.9 sd); forced 0.095 (4.2 sd; worst 0.047, 2.1 sd)
 *   Smoky Black              0.71     0.744  whole 0.036 (4.2 sd; worst 0.015, 1.7 sd); forced 0.067 (4.2 sd; worst 0.018, 1.1 sd)
 *   Dunalino                0.661     0.661  whole 0.034 (4.2 sd; worst 0.025, 3.1 sd); forced 0.077 (4.2 sd; worst 0.047, 2.6 sd)
 *   Red Roan                0.629     0.629  whole 0.033 (4.2 sd; worst 0.011, 1.4 sd); forced 0.11 (4.2 sd; worst 0.049, 1.9 sd)
 *   Blue Roan               0.487     0.511  whole 0.03 (4.2 sd; worst 0.0088, 1.2 sd); forced 0.11 (4.2 sd; worst 0.036, 1.3 sd)
 *   Smoky Grulla            0.473     0.496  whole 0.03 (4.2 sd; worst 0.004, 0.6 sd); forced 0.067 (4.2 sd; worst 0.03, 1.9 sd)
 *   Red Dun Roan            0.396     0.396  whole 0.026 (4.2 sd; worst 0.0066, 1.0 sd); forced 0.078 (4.2 sd; worst 0.042, 2.3 sd)
 *   Seal Brown Roan         0.314     0.329  whole 0.024 (4.2 sd; worst 0.0098, 1.7 sd); forced 0.13 (4.2 sd; worst 0.048, 1.5 sd)
 *   Seal Buckskin           0.289     0.303  whole 0.023 (4.2 sd; worst 0.013, 2.3 sd); forced 0.067 (4.2 sd; worst 0.036, 2.2 sd)
 *   Grulla Roan             0.283     0.297  whole 0.023 (4.2 sd; worst 0.0079, 1.5 sd); forced 0.068 (4.2 sd; worst 0.015, 0.9 sd)
 *   Perlino                  0.23     0.239  whole 0.021 (4.2 sd; worst 0.0092, 1.9 sd); forced 0.067 (4.2 sd; worst 0.032, 2.0 sd)
 *   Seal Brown Dunskin      0.193     0.202  whole 0.019 (4.2 sd; worst 0.0033, 0.7 sd); forced 0.067 (4.2 sd; worst 0.036, 2.2 sd)
 *   Wild Bay                 4.56     0.187  whole 0.018 (4.2 sd; worst 0.008, 1.8 sd); forced 0.068 (4.2 sd; worst 0.034, 2.1 sd)
 *   Perlino Dun             0.173     0.169  whole 0.017 (4.2 sd; worst 0.0097, 2.4 sd); forced 0.13 (4.2 sd; worst 0.053, 1.7 sd)
 *   Cremello                0.131      0.13  whole 0.015 (4.2 sd; worst 0.0077, 2.1 sd); forced 0.11 (4.2 sd; worst 0.068, 2.7 sd)
 *   Buckskin Roan           0.104     0.101  whole 0.013 (4.2 sd; worst 0.0041, 1.3 sd); forced 0.094 (4.2 sd; worst 0.053, 2.4 sd)
 *   Smoky Cream            0.0934    0.0979  whole 0.013 (4.2 sd; worst 0.005, 1.6 sd); forced 0.094 (4.2 sd; worst 0.04, 1.8 sd)
 *   Cremello Dun            0.087     0.087  whole 0.012 (4.2 sd; worst 0.0058, 2.0 sd); forced 0.11 (4.2 sd; worst 0.019, 0.8 sd)
 *   Seal Perlino           0.0634    0.0666  whole 0.011 (4.2 sd; worst 0.0048, 1.9 sd); forced 0.13 (4.2 sd; worst 0.051, 1.6 sd)
 *   Smoky Cream Dun        0.0622    0.0652  whole 0.011 (4.2 sd; worst 0.0023, 0.9 sd); forced 0.094 (4.2 sd; worst 0.023, 1.0 sd)
 *   Palomino Roan          0.0522    0.0522  whole 0.0096 (4.2 sd; worst 0.0021, 0.9 sd); forced 0.077 (4.2 sd; worst 0.026, 1.4 sd)
 *   Wild Buckskin           0.138    0.0164  whole 0.0054 (4.2 sd; worst 0.0016, 1.2 sd); forced 0.067 (4.2 sd; worst 0.023, 1.5 sd)
 *   Perlino Roan            0.013    0.0127  whole 0.0047 (4.2 sd; worst 0.0017, 1.5 sd); forced 0.094 (4.2 sd; worst 0.024, 1.1 sd)
 *   Wild Perlino           0.0172   0.00205  forced 0.067 (4.2 sd; worst 0.021, 1.3 sd)
 *
 * Base color check (the families this change moves; stream 20261224, 500,000 genotypes):
 *   family      founder share %   tolerance (points)   tolerance / sd
 *   chestnut        25.000              0.3                 4.9
 *   bay             48.186              0.3                 4.2
 *   wild bay         0.414              0.045               5.0
 *   seal brown       7.650              0.16                4.3
 *   black           18.750              0.3                 5.4
 *
 * Drives the real generator and color engine with the breed's real seed file and a seeded RNG; nothing is mocked.
 */
import { describe, it, expect } from '@jest/globals';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { getBaseColor } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { describeAllowedCoats, describeBreedCoats, readBreed, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './adaevCoatShares.mjs';

const { profile } = readBreed('Adaev');

const founders = 500000;
// family: [founder share, tolerance], both as fractions of all new horses.
const baseColors = {
  chestnut: [0.25, 0.003],
  bay: [0.48186, 0.003],
  wildBay: [0.00414, 0.00045],
  sealBrown: [0.0765, 0.0016],
  black: [0.1875, 0.003],
};

/** Every name one genotype can get: the shade roll walked in even steps, never drawn. */
function namesOf(genotype, steps) {
  const counts = {};
  for (let i = 0; i < steps; i++) {
    const { colorName } = calculateBreedPhenotype(genotype, profile, () => (i + 0.5) / steps);
    counts[colorName] = (counts[colorName] ?? 0) + 1;
  }
  return counts;
}

describe('Adaev Wild Bay comes only from the wild bay gene (Equoria-g3xl4, Q-DESK-1133 A)', () => {
  it('gives the wild bay gene the founder weights every other bay breed has', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.25,
      'A/a': 0.3564,
      'A/A': 0.19008,
      'A/At': 0.096,
      'At/At': 0.012,
      'At/a': 0.09,
      'A+/A': 0.00192,
      'A+/a': 0.0036,
    });
  });

  it('still allows every wild bay pair, so living horses keep and pass on their genes', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/A',
      'A+/a',
    ]);
  });

  it('gives the six bays one equal weight and Wild Bay no birth shade', () => {
    expect(profile.shadeBias.Bay).toEqual({
      light: 0.167,
      standard: 0.167,
      dark: 0.167,
      honey: 0.167,
      copper: 0.167,
      blood: 0.167,
    });
  });

  it('splits plain bay in six equal parts of 10,000 even steps, with no Wild Bay', () => {
    expect(namesOf({ E_Extension: 'E/e', A_Agouti: 'A/a' }, 10000)).toEqual({
      'Golden Bay': 1667,
      'Standard Bay': 1666,
      'Mahogany Bay': 1667,
      'Honey Bay': 1667,
      'Copper Bay': 1666,
      'Blood Bay': 1667,
    });
  });

  it.each(['A+/A+', 'A+/A', 'A+/a'])('names every plain %s bay Wild Bay', pair => {
    expect(namesOf({ E_Extension: 'E/e', A_Agouti: pair }, 100)).toEqual({ 'Wild Bay': 100 });
  });

  it('gives no horse without the gene a Wild name, over every allowed coat the breed can carry', () => {
    const { E_Extension, A_Agouti, Cr_Cream, D_Dun, G_Gray, Rn_Roan } = profile.allowedAlleles;
    const plainPairs = A_Agouti.filter(pair => !pair.includes('A+'));
    expect(plainPairs).toHaveLength(6);
    const wild = [];
    let coats = 0;
    for (const extension of E_Extension) {
      for (const agouti of plainPairs) {
        for (const cream of Cr_Cream) {
          for (const dun of D_Dun) {
            for (const gray of G_Gray) {
              for (const roan of Rn_Roan) {
                const genotype = {
                  E_Extension: extension,
                  A_Agouti: agouti,
                  Cr_Cream: cream,
                  D_Dun: dun,
                  G_Gray: gray,
                  Rn_Roan: roan,
                };
                coats += 1;
                // 42 steps land in every shade: no table has a shade under a seventh.
                wild.push(...Object.keys(namesOf(genotype, 42)).filter(name => /wild/i.test(name)));
              }
            }
          }
        }
      }
    }
    expect(coats).toBe(1944);
    expect(wild).toEqual([]);
  });

  it('gives new Adaevs the base color shares of the coverage table', () => {
    const rng = seededRng(20261224);
    const counts = {};
    for (let i = 0; i < founders; i++) {
      const base = getBaseColor(generateGenotype(profile, rng));
      counts[base] = (counts[base] ?? 0) + 1;
    }
    expect(Object.keys(counts).sort()).toEqual(Object.keys(baseColors).sort());
    for (const [family, [share, tolerance]] of Object.entries(baseColors)) {
      expect([family, Math.abs(counts[family] / founders - share) <= tolerance]).toEqual([family, true]);
    }
  });

  it('allows each share at least 4 standard deviations of sampling noise', () => {
    const tooTight = Object.entries(baseColors).filter(
      ([, [share, tolerance]]) => tolerance / Math.sqrt((share * (1 - share)) / 500000) < 4,
    );
    expect(tooTight).toEqual([]);
  });
});

describeBreedCoats({
  breed: 'Adaev',
  bead: 'Equoria-g3xl4',
  discipline: 'Endurance',
  expected,
  streams: {
    whole: { rolls: 1000000, seeds: [20264001, 20264002] },
    forced: {
      rolls: 600000,
      seeds: [20264003, 20264004],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        Cr_Cream: { 'n/n': 0.34, 'n/Cr': 0.33, 'Cr/Cr': 0.33 },
        D_Dun: { 'nd2/nd2': 0.5, 'D/nd1': 0.5 },
        Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20264005, 20264006], forced: sealLoci },
  },
});
describeAllowedCoats('Adaev', expected);
// throwaway: run by name for Equoria-lvdh1
