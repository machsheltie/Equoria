/**
 * American Quarter Horse coat colors (Equoria-0r2eu). Targets are game estimates, never observations, never shown to
 * players.
 *
 * Old contract (seed before this bead): Extension e/e 0.45, E/e 0.40, E/E 0.15; Agouti a/a 0.45, A/a 0.28, A/A 0.128,
 * A/At 0.064, At/At 0.008, At/a 0.07; no Silver; W4 0.005 and W20 0.003; Frame 0.03; Splash White 1 only (0.03).
 * New contract: e/e 0.50, E/e 0.364, E/E 0.136 (Q-DESK-682 B: one 5-point step, chestnut up and black down, from the
 * AQHA 2006 registrations by color); a/a 0.395, A/a 0.308, A/A 0.1408, A/At 0.0704, At/At 0.0088, At/a 0.077; Silver
 * Z/n, W10, W22, SW2, SW3 and SW6 at 0.005 each, about 1 founder in 200 (Q-DESK-969 A: a lab count proves a gene, it
 * never sets a rate); W4 removed (Q-DESK-612, Q-DESK-760: found only in the Camarillo White family); Frame 0.005 (the
 * floor: none in Tryon 2009's 851 tested). Cream, dun, champagne, Grey, Roan, Pearl, W20, markings and modifiers do not
 * move (Sabino 1 moved later, see the last note). Founder shares, old -> new (percent, exact enumeration): Chestnut 28.44 -> 31.44, Black
 * 15.64 -> 12.36, Bay 16.40 -> 16.24, Seal Brown 2.71 -> 2.68, Grey 6.97 -> 6.93, white 0.50 -> 1.00, Silver 0 -> 0.23.
 * Breeding keeps any non-lethal genotype whose genes belong to the breed; this test covers starting horses only.
 *
 * Streams, through the real generator and namer, each on its own pair of seeds (genotype, shade):
 *   whole    1,000,000 rolls, the seed as it is;
 *   rare       900,000 rolls, Gray, White and Silver off, Cream in thirds, True Dun, Roan and Champagne half, Pearl
 *              half none, a quarter one copy, a quarter two (forced loci);
 *   silver     600,000 rolls, the rare stream with every founder carrying one Silver (forced loci);
 *   seal       900,000 rolls, forced Seal Brown loci, so the six shades roll at one sixth of the family each;
 *   shades     4,200 evenly spaced shade rolls of one fixed genotype per shade entry: exact to 0.024 points of the
 *              color, no sampling error, 0.15 allowed.
 * Every expected share is hard-coded in percent of its stream, by exact enumeration of the genotype weights through the
 * real namer and shade slots (never read from the seed under test). A sampled check's tolerance is the smaller of its
 * cap (0.15 points for a coat, 0.3 for a family, a gray share, a flag or a genotype) and 4.2 sampling deviations of its
 * own share: coats on the whole breed (73) 0.0046-0.139, rare (94) 0.0062-0.146, silver (70) 0.016-0.131, all 4.2 sd;
 * Seal Brown shades (7) 0.150, 4.07 sd; families and gray (16) 0.019-0.195 and genotypes (45) 0.013-0.210, 4.2 sd. The
 * rarest sampled check still expects 120 rolls. Seeds: arbitrary and fixed before any run. Five other seed sets (seed
 * + 11000 ... 55000) were run by script on these loops over 308 checks, none failed; largest deviation 0.1019 points
 * (2.21 sd), largest in sampling deviations 3.11 (0.0406 points).
 *
 * MEASURED coverage table (every shade family and seal brown modifier; share in percent of founders; per stream the
 * tolerance in points of that stream, the smallest sd multiple, and the worst deviation over the five other seed sets in
 * points and in sd). Every shade entry also has the exact shade check above. Plain Dominant White cannot be rolled:
 * with W4 gone no founder or foal shows it, and a check asserts it never rolls.
 *   family or coat                      founder %  stream tolerance (sd; worst, sd)
 *   Chestnut                               31.44  whole 0.059-0.14 (4.2 sd; worst 0.069, 2.5 sd); rare 0.016-0.035 (4.2 sd; worst 0.020, 2.3 sd); silver 0.017-0.043 (4.2 sd; worst 0.026, 2.9 sd)
 *   Bay                                    16.24  whole 0.090-0.10 (4.2 sd; worst 0.048, 2.2 sd); rare 0.022-0.025 (4.2 sd; worst 0.014, 2.5 sd)
 *   Seal Brown                             2.684  whole 0.026 (4.2 sd; worst 0.016, 2.6 sd); rare 0.0062 (4.2 sd; worst 0.0029, 1.9 sd); seal 0.15 (4.1 sd; worst 0.074, 2.0 sd)
 *   Black                                  12.36  whole 0.10 (4.2 sd; worst 0.049, 2.0 sd); rare 0.025 (4.2 sd; worst 0.012, 2.0 sd)
 *   Palomino                               6.091  whole 0.056-0.065 (4.2 sd; worst 0.030, 2.2 sd); rare 0.025-0.028 (4.2 sd; worst 0.0066, 1.0 sd); silver 0.030-0.035 (4.2 sd; worst 0.011, 1.6 sd)
 *   Buckskin                               3.147  whole 0.041-0.047 (4.2 sd; worst 0.017, 1.7 sd); rare 0.018-0.020 (4.2 sd; worst 0.0090, 2.1 sd)
 *   Smoky Black                            2.394  whole 0.064 (4.2 sd; worst 0.014, 0.9 sd); rare 0.028 (4.2 sd; worst 0.011, 1.6 sd)
 *   Grulla                                 1.222  whole 0.046 (4.2 sd; worst 0.015, 1.4 sd); rare 0.035 (4.2 sd; worst 0.010, 1.2 sd)
 *   Red Dun                                3.109  whole 0.073 (4.2 sd; worst 0.036, 2.1 sd); rare 0.055 (4.2 sd; worst 0.016, 1.2 sd); silver 0.068 (4.2 sd; worst 0.013, 0.8 sd)
 *   Bay Dun                                1.606  whole 0.053 (4.2 sd; worst 0.016, 1.3 sd); rare 0.040 (4.2 sd; worst 0.014, 1.4 sd)
 *   Cremello                              0.8187  whole 0.038 (4.2 sd; worst 0.016, 1.7 sd); rare 0.063 (4.2 sd; worst 0.012, 0.8 sd); silver 0.077 (4.2 sd; worst 0.043, 2.3 sd)
 *   Perlino                               0.3933  whole 0.026 (4.2 sd; worst 0.0064, 1.0 sd); rare 0.032 (4.2 sd; worst 0.0093, 1.2 sd)
 *   Smoky Cream                           0.3218  whole 0.024 (4.2 sd; worst 0.0072, 1.3 sd); rare 0.040 (4.2 sd; worst 0.017, 1.8 sd)
 *   Gold Champagne                        0.5148  whole 0.030 (4.2 sd; worst 0.012, 1.7 sd); rare 0.078 (4.2 sd; worst 0.016, 0.8 sd); silver 0.095 (4.2 sd; worst 0.016, 0.7 sd)
 *   Amber Champagne                       0.2659  whole 0.022 (4.2 sd; worst 0.0066, 1.3 sd); rare 0.056 (4.2 sd; worst 0.014, 1.0 sd)
 *   Classic Champagne                     0.1881  whole 0.018 (4.2 sd; worst 0.0044, 1.0 sd); rare 0.035 (4.2 sd; worst 0.0095, 1.1 sd)
 *   Gold Cream Champagne                 0.09974  whole 0.013 (4.2 sd; worst 0.0085, 2.7 sd); rare 0.063 (4.2 sd; worst 0.031, 2.1 sd); silver 0.077 (4.2 sd; worst 0.028, 1.5 sd)
 *   Amber Cream Champagne                0.05152  whole 0.0095 (4.2 sd; worst 0.0037, 1.6 sd); rare 0.046 (4.2 sd; worst 0.0067, 0.6 sd)
 *   Classic Cream Champagne              0.03920  whole 0.0083 (4.2 sd; worst 0.0022, 1.1 sd); rare 0.040 (4.2 sd; worst 0.0081, 0.9 sd)
 *   Gold Champagne Dun                   0.05096  whole 0.0095 (4.2 sd; worst 0.0039, 1.7 sd); rare 0.089 (4.2 sd; worst 0.041, 1.9 sd); silver 0.11 (4.2 sd; worst 0.023, 0.9 sd)
 *   Amber Champagne Dun                  0.02633  whole 0.0068 (4.2 sd; worst 0.0023, 1.4 sd); rare 0.065 (4.2 sd; worst 0.021, 1.4 sd)
 *   Classic Champagne Dun                0.02003  whole 0.0059 (4.2 sd; worst 0.0025, 1.8 sd); rare 0.057 (4.2 sd; worst 0.031, 2.3 sd)
 *   Blue Roan                              1.128  whole 0.044 (4.2 sd; worst 0.021, 2.0 sd); rare 0.053 (4.2 sd; worst 0.016, 1.2 sd)
 *   Red Roan                               2.411  whole 0.064 (4.2 sd; worst 0.030, 1.9 sd); rare 0.071 (4.2 sd; worst 0.033, 1.9 sd); silver 0.087 (4.2 sd; worst 0.012, 0.6 sd)
 *   Bay Pearl                            0.01748  whole 0.0056 (4.2 sd; worst 0.0019, 1.4 sd); rare 0.033 (4.2 sd; worst 0.018, 2.3 sd)
 *   Chestnut Pearl                       0.03147  whole 0.0074 (4.2 sd; worst 0.0036, 2.0 sd); rare 0.032 (4.2 sd; worst 0.011, 1.4 sd); silver 0.039 (4.2 sd; worst 0.016, 1.7 sd)
 *   Black Pearl                          0.01237  whole 0.0047 (4.2 sd; worst 0.0019, 1.7 sd); rare 0.020 (4.2 sd; worst 0.0034, 0.7 sd)
 *   Buckskin Pearl                       0.03013  whole 0.0073 (4.2 sd; worst 0.0025, 1.5 sd); rare 0.064 (4.2 sd; worst 0.033, 2.2 sd); silver 0.078 (4.2 sd; worst 0.030, 1.6 sd)
 *   Palomino Pearl                       0.05804  whole 0.010 (4.2 sd; worst 0.0042, 1.8 sd); rare 0.088 (4.2 sd; worst 0.045, 2.1 sd); silver 0.11 (4.2 sd; worst 0.035, 1.4 sd)
 *   Smoky Black Pearl                    0.02293  whole 0.0064 (4.2 sd; worst 0.0022, 1.4 sd); rare 0.056 (4.2 sd; worst 0.026, 1.9 sd); silver 0.069 (4.2 sd; worst 0.016, 1.0 sd)
 *   Silver Bay                           0.08161  whole 0.012 (4.2 sd; worst 0.0055, 1.9 sd); silver 0.049 (4.2 sd; worst 0.028, 2.4 sd)
 *   Silver Black                         0.06209  whole 0.010 (4.2 sd; worst 0.0060, 2.4 sd); silver 0.043 (4.2 sd; worst 0.013, 1.3 sd)
 *   Silver Buckskin                      0.01581  whole 0.0053 (4.2 sd; worst 0.0029, 2.3 sd); silver 0.040 (4.2 sd; worst 0.023, 2.4 sd)
 *   Silver Seal                          0.01450  whole 0.0051 (4.2 sd; worst 0.0022, 1.8 sd); silver 0.028 (4.2 sd; worst 0.0050, 0.7 sd)
 *   Silver Smoky Black                   0.01203  whole 0.0046 (4.2 sd; worst 0.0017, 1.5 sd); silver 0.035 (4.2 sd; worst 0.011, 1.3 sd)
 *   Silver Grulla                       0.006603  silver 0.060 (4.2 sd; worst 0.029, 2.0 sd)
 *   Silver Amber Champagne              0.001338  silver 0.080 (4.2 sd; worst 0.025, 1.3 sd)
 *   Silver Classic Champagne            0.001018  silver 0.070 (4.2 sd; worst 0.021, 1.3 sd)
 *   Silver Sable Champagne             0.0002211  silver 0.033 (4.2 sd; worst 0.0058, 0.8 sd)
 *   Silver Amber Cream Champagne       0.0002589  silver 0.056 (4.2 sd; worst 0.014, 1.0 sd)
 *   Silver Classic Cream Champagne     0.0001970  silver 0.049 (4.2 sd; worst 0.029, 2.5 sd)
 *   Silver Sable Cream Champagne      0.00004279  silver 0.023 (4.2 sd; worst 0.0050, 0.9 sd)
 *   Silver Ivory Champagne            0.00006686  silver 0.13 (4.2 sd; worst 0.045, 1.4 sd)
 *   Dominant White Sabino                  1.000  whole 0.042 (4.2 sd; worst 0.021, 2.2 sd)
 *   Ivory Dun Champagne                 0.002638  rare 0.15 (4.2 sd; worst 0.074, 2.1 sd); silver 0.13 (4.2 sd; worst 0.023, 0.7 sd)
 *   Ivory Champagne                      0.02507  whole 0.0066 (4.2 sd; worst 0.0025, 1.6 sd); rare 0.12 (4.2 sd; worst 0.054, 1.9 sd); silver 0.11 (4.2 sd; worst 0.047, 1.8 sd)
 *   Silver Ivory Dun Champagne       0.000006612  silver 0.13 (4.2 sd; worst 0.058, 1.9 sd)
 *   Seal Dun                              0.2654  whole 0.022 (4.2 sd; worst 0.011, 2.1 sd); rare 0.016 (4.2 sd; worst 0.0059, 1.5 sd)
 *   Seal Pearl Dun                     0.0002871  rare 0.013 (4.2 sd; worst 0.0052, 1.6 sd); silver 0.016 (4.2 sd; worst 0.0083, 2.1 sd)
 *   Seal Brown Roan                       0.2652  whole 0.022 (4.2 sd; worst 0.0068, 1.3 sd); rare 0.030 (4.2 sd; worst 0.016, 2.3 sd); silver 0.023 (4.2 sd; worst 0.0052, 1.0 sd)
 *   Sable Champagne Dun                 0.004351  rare 0.027 (4.2 sd; worst 0.0058, 0.9 sd)
 *   Silver Seal Brown Dun               0.001434  silver 0.028 (4.2 sd; worst 0.011, 1.6 sd)
 *   Silver Sable Dun Champagne        0.00002186  silver 0.033 (4.2 sd; worst 0.014, 1.8 sd)
 *   Seal Pearl                          0.002903  rare 0.013 (4.2 sd; worst 0.0053, 1.7 sd); silver 0.016 (4.2 sd; worst 0.0053, 1.4 sd)
 *   Sable Champagne                      0.04395  whole 0.0088 (4.2 sd; worst 0.0043, 2.1 sd); rare 0.023 (4.2 sd; worst 0.012, 2.2 sd)
 *   Sable Champagne Pearl             0.00004399  rare 0.013 (4.2 sd; worst 0.0055, 1.7 sd)
 *   Seal Brown Dunskin                   0.05169  whole 0.0095 (4.2 sd; worst 0.0049, 2.1 sd); rare 0.013 (4.2 sd; worst 0.0061, 2.0 sd); silver 0.016 (4.2 sd; worst 0.0032, 0.8 sd)
 *   Seal Brown Pearl Cream              0.004980  rare 0.026 (4.2 sd; worst 0.010, 1.6 sd); silver 0.032 (4.2 sd; worst 0.0084, 1.1 sd)
 *   Sable Cream Dun Champagne          0.0008421  rare 0.019 (4.2 sd; worst 0.0090, 2.0 sd)
 *   Silver Sable Cream Dun Champagne 0.000004232  silver 0.023 (4.2 sd; worst 0.0081, 1.5 sd)
 *   Seal Buckskin                         0.5226  whole 0.030 (4.2 sd; worst 0.011, 1.6 sd); rare 0.013 (4.2 sd; worst 0.0056, 1.8 sd); silver 0.016 (4.2 sd; worst 0.0070, 1.8 sd)
 *   Sable Cream Champagne               0.008515  rare 0.019 (4.2 sd; worst 0.0090, 2.0 sd)
 *   Sable Cream Pearl Champagne       0.00006867  rare 0.019 (4.2 sd; worst 0.0075, 1.7 sd)
 *   Seal Perlino                         0.07719  whole 0.012 (4.2 sd; worst 0.0068, 2.5 sd); rare 0.026 (4.2 sd; worst 0.0065, 1.0 sd); silver 0.032 (4.2 sd; worst 0.0043, 0.6 sd)
 *   Seal Perlino Pearl                 0.0006225  rare 0.026 (4.2 sd; worst 0.0090, 1.4 sd); silver 0.032 (4.2 sd; worst 0.019, 2.4 sd)
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * Light, standard and dark (Equoria-2zivy; owner rulings Q-DESK-810 and 2026-12-22, every shade; they authorise changing
 * the shade table this test reads). Old contract: Silver Seal, Silver Smoky Black and the seven Silver champagnes had older
 * words. New contract: light, standard and dark; the colors are as common as they were.
 *
 * Sabino 1 (Equoria-izb82; owner ruling Q-DESK-1040 C; it authorises changing the shares this test reads). Old contract:
 * Sabino 1 0.07, sabino shown on 6.93 percent of founders. New contract: Sabino 1 0.005, straight down to about 1 founder in
 * 200, shown on 0.495 percent (a white founder shows no pattern). Splash White, Frame, W20 and every coat name keep theirs.
 * Measured again on the whole stream, five other seed sets, every coat, family and flag and the five white-pattern genes
 * (115 checks): none failed; largest deviation 0.0884 points (3.07 sd), largest in sampling deviations 3.14 (0.0087
 * points).
 *   gene or flag       share  tolerance (sd; worst, sd)
 *   Sabino 1 SB1/n       0.5  0.030 (4.2 sd; worst 0.0113, 1.6 sd)
 *   sabino shown       0.495  0.030 (4.2 sd; worst 0.0117, 1.7 sd)
 *   splash shown       4.455  0.087 (4.2 sd; worst 0.0518, 2.5 sd)
 *
 * Brindle (Equoria-nmnbp; owner ruling Q-DESK-1207 B; it authorises changing this test). Old contract: this
 * breed is never brindle. New contract: extremely rarely it is. Brindle replaces the coat name of a horse that is not white, so
 * on the whole stream every coat and family that is not gray or white is 0.995 of what it was, and no tolerance moves. The
 * forced streams keep Brindle off, as they keep Gray and White off, so their shares stand.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype, genericDefaults } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { isLethalCombination } from '../services/allelePairRules.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import {
  grayShare,
  wholeNames,
  rareNames,
  silverNames,
  sealShades,
  genotypeShares,
  flagShares,
} from './americanQuarterHorseCoatShares.mjs';
import { families, sealRolling, allRollingNames, shadeTable } from './americanQuarterHorseCoatNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const seedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Quarter Horse.txt');
const sigmas = 4.2;
const shadeCap = 0.15;
const familyCap = 0.3;
const sampleDeviation = (percent, count) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / count) * 100;
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

// Each stream: rolls, seeds (genotype, phenotype shade), and the loci it forces (weights normalised by the generator).
const streams = {
  whole: {
    rolls: 1000000,
    seeds: [20261911, 20261912],
    forced: {},
  },
  rare: {
    rolls: 900000,
    seeds: [20261913, 20261914],
    forced: {
      G_Gray: { 'g/g': 1 },
      W_DominantWhite: { 'w/w': 1 },
      Z_Silver: { 'n/n': 1 },
      Cr_Cream: { 'n/n': 0.34, 'n/Cr': 0.33, 'Cr/Cr': 0.33 },
      D_Dun: { 'nd2/nd2': 0.5, 'D/nd2': 0.5 },
      Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
      Ch_Champagne: { 'n/n': 0.5, 'Ch/n': 0.5 },
      Prl_Pearl: { 'n/n': 0.5, 'n/prl': 0.25, 'prl/prl': 0.25 },
      BR1_Brindle1: { 'n/n': 1 },
    },
  },
  silver: {
    rolls: 600000,
    seeds: [20261915, 20261916],
    forced: {
      G_Gray: { 'g/g': 1 },
      W_DominantWhite: { 'w/w': 1 },
      Z_Silver: { 'Z/n': 1 },
      Cr_Cream: { 'n/n': 0.34, 'n/Cr': 0.33, 'Cr/Cr': 0.33 },
      D_Dun: { 'nd2/nd2': 0.5, 'D/nd2': 0.5 },
      Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
      Ch_Champagne: { 'n/n': 0.5, 'Ch/n': 0.5 },
      Prl_Pearl: { 'n/n': 0.5, 'n/prl': 0.25, 'prl/prl': 0.25 },
      BR1_Brindle1: { 'n/n': 1 },
    },
  },
  seal: {
    // Raised from 900,000 (Equoria-j6cg4): each of the six even shades is now a sixth of the family.
    rolls: 1000000,
    seeds: [20261917, 20261918],
    forced: {
      G_Gray: { 'g/g': 1 },
      W_DominantWhite: { 'w/w': 1 },
      Z_Silver: { 'n/n': 1 },
      E_Extension: { 'E/e': 0.5, 'E/E': 0.5 },
      A_Agouti: { 'At/a': 0.5, 'At/At': 0.5 },
      Cr_Cream: { 'n/n': 1 },
      D_Dun: { 'nd2/nd2': 1 },
      Rn_Roan: { 'rn/rn': 1 },
      Ch_Champagne: { 'n/n': 1 },
      Prl_Pearl: { 'n/n': 1 },
      BR1_Brindle1: { 'n/n': 1 },
    },
  },
};

const neverFlags = ['hasTobiano', 'isAppaloosa'];
// Evenly spaced shade rolls: the split is exact to 1/4200 of the color (0.024 points), with no sampling error.
const shadeSteps = 4200;
const shadeTolerance = 0.15;

const forcedProfile = (profile, forced) => {
  const copy = JSON.parse(JSON.stringify(profile));
  for (const [locus, weights] of Object.entries(forced)) {
    copy.alleleWeights[locus] = weights;
  }
  return copy;
};
const runStream = (profile, { rolls, seeds, forced }) => {
  const use = forcedProfile(profile, forced);
  const rng = seededRng(seeds[0]);
  const shadeRng = seededRng(seeds[1]);
  const names = new Map();
  const genotypes = new Map();
  const flags = new Map();
  let offList = 0;
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(use, rng);
    const phenotype = calculateBreedPhenotype(genotype, use, shadeRng);
    for (const locus of Object.keys(genotype)) {
      const pair = genotype[locus];
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
      let pairs = genotypes.get(locus);
      if (!pairs) {
        pairs = new Map();
        genotypes.set(locus, pairs);
      }
      pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
    }
    for (const flag of ['hasFrameOvero', 'hasSabino', 'hasSplash', 'hasTobiano', 'isAppaloosa', 'isBrindle']) {
      if (phenotype[flag]) {
        flags.set(flag, (flags.get(flag) ?? 0) + 1);
      }
    }
    const name = phenotype.isGrey ? 'GREY' : phenotype.colorName;
    names.set(name, (names.get(name) ?? 0) + 1);
  }
  return { rolls, names, genotypes, flags, offList };
};
const shareOf = (stream, names) => (names.reduce((sum, n) => sum + (stream.names.get(n) ?? 0), 0) / stream.rolls) * 100;
const near = (label, share, percent, rolls, cap) =>
  expect([label, Math.abs(share - percent) < shareTolerance(percent, rolls, cap)]).toEqual([label, true]);
const unlisted = (stream, listed) => [...stream.names.keys()].filter(name => name !== 'GREY' && !listed.includes(name));
const firstNames = list => list.map(([name]) => name);

describe('American Quarter Horse coat colors (Equoria-0r2eu)', () => {
  let breedName;
  let profile;
  let defaultTrait;
  let whole;
  let rare;
  let silver;
  let seal;

  beforeAll(() => {
    ({
      name: breedName,
      profile,
      defaultTrait,
    } = parseBreedSourceFile(readFileSync(seedFile, 'utf8'), 'American Quarter Horse.txt'));
    whole = runStream(profile, streams.whole);
    rare = runStream(profile, streams.rare);
    silver = runStream(profile, streams.silver);
    seal = runStream(profile, streams.seal);
  }, 600000);

  it('reads its own seed file: the parsed breed name is exact, and only listed genotypes roll', () => {
    expect(breedName).toBe('American Quarter Horse');
    expect(defaultTrait).toBe('Barrel Racing');
    expect(whole.offList + rare.offList + silver.offList + seal.offList).toBe(0);
  });

  it('lists Silver, W10, W22, SW2, SW3 and SW6, drops W4, and adds no lethal or disallowed pair', () => {
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(profile.allowedAlleles.BR1_Brindle1).toEqual(['n/n', 'br1/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W10/w', 'W22/w', 'W20/w', 'W20/W20']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW1/n', 'SW1/SW1', 'SW2/n', 'SW3/n', 'SW6/n']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n', 'O/n']);
    expect(profile.disallowedCombinations).toEqual({ W_DominantWhite: ['W4/W4'] });
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      for (const pair of pairs) {
        expect([locus, pair, isLethalCombination(locus, pair)]).toEqual([locus, pair, false]);
      }
    }
  });

  it('rolls every genotype at its seed weight on the whole breed (cap 0.3 points)', () => {
    for (const [locus, pair, percent] of genotypeShares) {
      const share = ((whole.genotypes.get(locus).get(pair) ?? 0) / whole.rolls) * 100;
      if (percent === 0) {
        expect([locus, pair, share]).toEqual([locus, pair, 0]);
      } else {
        near(`${locus} ${pair}`, share, percent, whole.rolls, familyCap);
      }
    }
  });

  it('rolls Frame, Sabino, Splash and Brindle at their shares of founders that are not white, and never Tobiano or Appaloosa', () => {
    for (const [flag, percent] of flagShares) {
      near(flag, ((whole.flags.get(flag) ?? 0) / whole.rolls) * 100, percent, whole.rolls, familyCap);
    }
    for (const stream of [whole, rare, silver, seal]) {
      expect(neverFlags.filter(flag => stream.flags.has(flag))).toEqual([]);
    }
    for (const stream of [rare, silver, seal]) {
      expect(stream.flags.has('isBrindle')).toBe(false);
    }
  });

  it('rolls gray at its share and every family of the whole breed within 0.3 points', () => {
    near('gray', shareOf(whole, ['GREY']), grayShare, whole.rolls, familyCap);
    for (const { label, names, percent } of families) {
      near(label, shareOf(whole, names), percent, whole.rolls, familyCap);
    }
  });

  it('rolls every coat of 0.01 percent or more on the whole breed within 0.15 points', () => {
    for (const [name, percent] of wholeNames) {
      near(name, shareOf(whole, [name]), percent, whole.rolls, shadeCap);
    }
    expect(unlisted(whole, allRollingNames)).toEqual([]);
    expect(shareOf(whole, ['Dominant White'])).toBe(0);
  });

  it('rolls every coat the rare-gene stream (Cream in thirds; Dun, Roan, Champagne, Pearl each half) can name, within 0.15 points', () => {
    for (const [name, percent] of rareNames) {
      near(name, shareOf(rare, [name]), percent, rare.rolls, shadeCap);
    }
    expect(unlisted(rare, firstNames(rareNames))).toEqual([]);
  });

  it('rolls every coat the Silver stream (every founder carries Silver) can name, within 0.15 points', () => {
    for (const [name, percent] of silverNames) {
      near(name, shareOf(silver, [name]), percent, silver.rolls, shadeCap);
    }
    expect(unlisted(silver, firstNames(silverNames))).toEqual([]);
  });

  it('rolls each of the six Seal Brown shades at one sixth of the family (forced Seal Brown loci)', () => {
    expect(sealShades).toHaveLength(6);
    for (const [name, percent] of sealShades) {
      near(name, shareOf(seal, [name]), percent, seal.rolls, shadeCap);
    }
    expect(unlisted(seal, firstNames(sealShades))).toEqual([]);
  });

  it('has a shade check for every shade entry of the seed except plain Dominant White, which no founder or foal can show', () => {
    expect(shadeTable.map(([color]) => color).sort()).toEqual(
      Object.keys(profile.shadeBias)
        .filter(color => color !== 'Dominant White')
        .sort(),
    );
  });

  it.each(shadeTable)(
    'rolls the %s shades at their weights (within 0.15 points of the color)',
    (color, loci, expected) => {
      const genotype = { ...genericDefaults, ...loci };
      const counts = new Map();
      for (let i = 0; i < shadeSteps; i++) {
        const phenotype = calculateBreedPhenotype(genotype, profile, () => (i + 0.5) / shadeSteps);
        // Dark Chestnut has two owner names; where the roll lands inside that shade picks between them.
        const name = phenotype.colorName === 'Liver Chestnut' ? 'Dark Chestnut' : phenotype.colorName;
        const key = phenotype.shade === 'standard' ? name : `${name} / ${phenotype.shade}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      expect([...counts.keys()].sort()).toEqual(Object.keys(expected).sort());
      for (const [key, percent] of Object.entries(expected)) {
        const share = (counts.get(key) / shadeSteps) * 100;
        expect([color, key, Math.abs(share - percent) < shadeTolerance]).toEqual([color, key, true]);
      }
    },
  );

  it('keeps every tolerance at or under its cap and at 4 sampling deviations or more', () => {
    const checks = [
      ...genotypeShares
        .filter(([, , percent]) => percent > 0)
        .map(([locus, pair, percent]) => [`${locus} ${pair}`, percent, whole.rolls, familyCap]),
      ...flagShares.map(([flag, percent]) => [flag, percent, whole.rolls, familyCap]),
      ['gray', grayShare, whole.rolls, familyCap],
      ...families.map(({ label, percent }) => [label, percent, whole.rolls, familyCap]),
      ...wholeNames.map(([name, percent]) => [name, percent, whole.rolls, shadeCap]),
      ...rareNames.map(([name, percent]) => [`rare ${name}`, percent, rare.rolls, shadeCap]),
      ...silverNames.map(([name, percent]) => [`silver ${name}`, percent, silver.rolls, shadeCap]),
      ...sealShades.map(([name, percent]) => [`seal ${name}`, percent, seal.rolls, shadeCap]),
    ];
    expect(checks.filter(([, percent, rolls, cap]) => deviationsInTolerance(percent, rolls, cap) < 4)).toEqual([]);
  });

  it('would fail if a new gene weight were halved or doubled: each 0.5 percent weight moves its share far outside its tolerance', () => {
    for (const [locus, pair, percent] of genotypeShares.filter(([, , p]) => p === 0.5)) {
      const tolerance = shareTolerance(percent, whole.rolls, familyCap);
      expect([`${locus} ${pair}`, percent / 2 > tolerance]).toEqual([`${locus} ${pair}`, true]);
    }
    for (const [stream, list] of [
      [rare, rareNames],
      [silver, silverNames],
    ]) {
      // The Wild colors come from the A+ pairs, not from a 0.5 percent gene, and are a few dozen horses each here:
      // the whole stream's Wild Bay, checked below, is what fails when the A+ weight is halved or doubled.
      for (const [name, percent] of list.filter(([n]) => !n.startsWith('Wild '))) {
        expect([name, percent / 2 > shareTolerance(percent, stream.rolls, shadeCap)]).toEqual([name, true]);
      }
    }
    const [, wildBay] = wholeNames.find(([name]) => name === 'Wild Bay');
    expect(wildBay / 2).toBeGreaterThan(shareTolerance(wildBay, whole.rolls, shadeCap));
  });

  it('names every Seal Brown coat the real namer can produce here: a name added to the namer fails until it is listed', () => {
    const named = new Set();
    const { Cr_Cream, Prl_Pearl, D_Dun, Ch_Champagne, Z_Silver } = profile.allowedAlleles;
    const combos = [Cr_Cream, Prl_Pearl, D_Dun, Ch_Champagne, Z_Silver, ['At/a', 'At/At'], [false, true]].reduce(
      (list, choices) => list.flatMap(combo => choices.map(choice => [...combo, choice])),
      [[]],
    );
    for (const [cream, pearl, dun, champagne, silverPair, agouti, roanShows] of combos) {
      const genotype = {
        ...genericDefaults,
        E_Extension: 'E/e',
        A_Agouti: agouti,
        Cr_Cream: cream,
        Prl_Pearl: pearl,
        D_Dun: dun,
        Ch_Champagne: champagne,
        Z_Silver: silverPair,
      };
      expect(getBaseColor(genotype)).toBe('sealBrown');
      named.add(dilutedColorName(genotype, roanShows));
    }
    expect([...named].sort()).toEqual(['Seal Brown', ...sealRolling].sort());
  });

  it.each(sealRolling)('rolls the Seal Brown modifier %s at its own share', name => {
    const inRare = rareNames.find(([coat]) => coat === name);
    const [stream, found] = inRare ? [rare, inRare] : [silver, silverNames.find(([coat]) => coat === name)];
    expect(found).toBeDefined();
    near(name, shareOf(stream, [name]), found[1], stream.rolls, shadeCap);
    expect(stream.names.get(name)).toBeGreaterThan(0);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
