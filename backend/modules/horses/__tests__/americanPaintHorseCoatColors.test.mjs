/**
 * American Paint Horse coat colors (Equoria-r7v45). Targets are game estimates, never observations, never shown to
 * players.
 *
 * Old contract (seed before this bead): Extension e/e 0.45, E/e 0.40, E/E 0.15; Agouti a/a 0.45, A/a 0.28, A/A 0.128,
 * A/At 0.064, At/At 0.008, At/a 0.07; Sabino 1 0.35; no Silver; W4, W10 and W20 0.004 each; Splash White 1 0.10 and 2 0.05.
 * New contract: e/e 0.50, E/e 0.364, E/E 0.136 (Q-DESK-682 B: one 5-point step, chestnut up and black down, from 760
 * registered horses typed 2016 to 2020); a/a 0.395, A/a 0.308, A/A 0.1408, A/At 0.0704, At/At 0.0088, At/a 0.077; Sabino 1
 * 0.30 (one 5-point step down, same count); Silver Z/n, W22, SW3, SW5 and SW6 at 0.005 each, about 1 founder in 200
 * (Q-DESK-969 A: a lab count proves a gene, it never sets a rate); W4 removed (Q-DESK-612, Q-DESK-760: found only in the
 * Camarillo White family). Tobiano, Frame, cream, dun, champagne, Grey, Roan, Pearl, W10, SW1, SW2, markings and
 * modifiers do not move (Sabino 1 and W20 moved again later, see the last note). Founder shares, old -> new (percent, exact enumeration): Chestnut 29.60 -> 32.85, Black
 * 16.28 -> 12.91, Bay 17.07 -> 16.97, Seal Brown 2.82 -> 2.80, Grey 4.96 -> 4.96, white 0.80 -> 0.90, Silver 0 -> 0.23,
 * Sabino 34.72 -> 29.73, Splash 14.88 -> 16.35, Tobiano 37.70 -> 37.66, Frame 19.84 -> 19.82.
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
 * own share: coats on the whole breed (73) 0.0047-0.14, 4.2 sd; rare (94) 0.0062-0.15, 4.2 sd; silver (70) 0.016-0.13, 4.2 sd;
 * Seal Brown shades (7) 0.15, 4.1 sd; families, flags and gray (20) 0.019-0.2, 4.2 sd; genotypes (49) 0.013-0.21, 4.2 sd.
 * The rarest sampled check still expects 125 rolls. Seeds: arbitrary and fixed before any run. Five other seed sets (seed
 * + 11000 ... 55000) were run by script on these loops over 313 checks, none failed; largest deviation 0.1175 points
 * (2.40 sd), largest in sampling deviations 3.07 (0.0136 points).
 *
 * MEASURED coverage table (every shade family and seal brown modifier; share in percent of founders; per stream the
 * tolerance in points of that stream, the smallest sd multiple, and the worst deviation over the five other seed sets in
 * points and in sd). Every shade entry also has the exact shade check above. Plain Dominant White cannot be rolled:
 * with W4 gone no founder or foal shows it, and a check asserts it never rolls.
 *   family or coat                      founder %  stream tolerance (sd; worst, sd)
 *   Chestnut                               32.85  whole 0.075-0.14 (4.2 sd; worst 0.033, 1.5 sd); rare 0.018-0.035 (4.2 sd; worst 0.015, 2.0 sd); silver 0.023-0.043 (4.2 sd; worst 0.013, 2.3 sd)
 *   Bay                                    16.97  whole 0.092-0.11 (4.2 sd; worst 0.037, 1.7 sd); rare 0.022-0.025 (4.2 sd; worst 0.015, 2.4 sd)
 *   Seal Brown                             2.805  whole 0.027 (4.2 sd; worst 0.016, 2.6 sd); rare 0.0062 (4.2 sd; worst 0.0036, 2.5 sd); seal 0.15 (4.1 sd; worst 0.11, 3.0 sd)
 *   Black                                  12.91  whole 0.1 (4.2 sd; worst 0.049, 2.0 sd); rare 0.025 (4.2 sd; worst 0.008, 1.4 sd)
 *   Palomino                               6.365  whole 0.057-0.066 (4.2 sd; worst 0.035, 2.6 sd); rare 0.025-0.028 (4.2 sd; worst 0.0093, 1.4 sd); silver 0.03-0.035 (4.2 sd; worst 0.016, 2.3 sd)
 *   Buckskin                               3.288  whole 0.042-0.048 (4.2 sd; worst 0.026, 2.6 sd); rare 0.018-0.02 (4.2 sd; worst 0.0084, 2.0 sd)
 *   Smoky Black                            2.502  whole 0.066 (4.2 sd; worst 0.022, 1.4 sd); rare 0.028 (4.2 sd; worst 0.012, 1.9 sd)
 *   Grulla                                0.9718  whole 0.041 (4.2 sd; worst 0.0064, 0.7 sd); rare 0.035 (4.2 sd; worst 0.015, 1.7 sd)
 *   Red Dun                                2.473  whole 0.065 (4.2 sd; worst 0.045, 2.9 sd); rare 0.055 (4.2 sd; worst 0.0097, 0.7 sd); silver 0.068 (4.2 sd; worst 0.022, 1.3 sd)
 *   Bay Dun                                1.277  whole 0.047 (4.2 sd; worst 0.018, 1.6 sd); rare 0.04 (4.2 sd; worst 0.025, 2.7 sd)
 *   Cremello                              0.8555  whole 0.039 (4.2 sd; worst 0.02, 2.2 sd); rare 0.063 (4.2 sd; worst 0.024, 1.6 sd); silver 0.077 (4.2 sd; worst 0.038, 2.1 sd)
 *   Perlino                                0.411  whole 0.027 (4.2 sd; worst 0.0085, 1.3 sd); rare 0.032 (4.2 sd; worst 0.012, 1.5 sd)
 *   Smoky Cream                           0.3362  whole 0.024 (4.2 sd; worst 0.0067, 1.2 sd); rare 0.04 (4.2 sd; worst 0.015, 1.6 sd)
 *   Gold Champagne                        0.5379  whole 0.031 (4.2 sd; worst 0.011, 1.5 sd); rare 0.078 (4.2 sd; worst 0.02, 1.1 sd); silver 0.095 (4.2 sd; worst 0.045, 2.0 sd)
 *   Amber Champagne                       0.2779  whole 0.022 (4.2 sd; worst 0.0099, 1.9 sd); rare 0.056 (4.2 sd; worst 0.021, 1.5 sd)
 *   Classic Champagne                     0.1966  whole 0.019 (4.2 sd; worst 0.014, 3.1 sd); rare 0.035 (4.2 sd; worst 0.012, 1.4 sd)
 *   Gold Cream Champagne                  0.1042  whole 0.014 (4.2 sd; worst 0.0026, 0.8 sd); rare 0.063 (4.2 sd; worst 0.014, 1.0 sd); silver 0.077 (4.2 sd; worst 0.026, 1.4 sd)
 *   Amber Cream Champagne                0.05384  whole 0.0097 (4.2 sd; worst 0.0052, 2.3 sd); rare 0.046 (4.2 sd; worst 0.009, 0.8 sd)
 *   Classic Cream Champagne              0.04096  whole 0.0085 (4.2 sd; worst 0.0012, 0.6 sd); rare 0.04 (4.2 sd; worst 0.012, 1.3 sd)
 *   Gold Champagne Dun                   0.04053  whole 0.0085 (4.2 sd; worst 0.0033, 1.6 sd); rare 0.089 (4.2 sd; worst 0.036, 1.7 sd); silver 0.11 (4.2 sd; worst 0.06, 2.3 sd)
 *   Amber Champagne Dun                  0.02094  whole 0.0061 (4.2 sd; worst 0.00096, 0.7 sd); rare 0.065 (4.2 sd; worst 0.019, 1.2 sd)
 *   Classic Champagne Dun                0.01593  whole 0.0053 (4.2 sd; worst 0.0013, 1.0 sd); rare 0.057 (4.2 sd; worst 0.022, 1.6 sd)
 *   Blue Roan                              1.174  whole 0.045 (4.2 sd; worst 0.011, 1.0 sd); rare 0.053 (4.2 sd; worst 0.014, 1.1 sd)
 *   Red Roan                               2.509  whole 0.066 (4.2 sd; worst 0.024, 1.5 sd); rare 0.071 (4.2 sd; worst 0.0089, 0.5 sd); silver 0.087 (4.2 sd; worst 0.019, 0.9 sd)
 *   Bay Pearl                            0.01827  whole 0.0057 (4.2 sd; worst 0.004, 2.9 sd); rare 0.033 (4.2 sd; worst 0.017, 2.1 sd)
 *   Chestnut Pearl                       0.03288  whole 0.0076 (4.2 sd; worst 0.0031, 1.7 sd); rare 0.032 (4.2 sd; worst 0.012, 1.6 sd); silver 0.039 (4.2 sd; worst 0.018, 1.9 sd)
 *   Black Pearl                          0.01292  whole 0.0048 (4.2 sd; worst 0.0021, 1.8 sd); rare 0.02 (4.2 sd; worst 0.0056, 1.2 sd)
 *   Buckskin Pearl                       0.03081  whole 0.0074 (4.2 sd; worst 0.0022, 1.2 sd); rare 0.064 (4.2 sd; worst 0.015, 1.0 sd); silver 0.078 (4.2 sd; worst 0.023, 1.2 sd)
 *   Palomino Pearl                       0.05935  whole 0.01 (4.2 sd; worst 0.0047, 1.9 sd); rare 0.088 (4.2 sd; worst 0.052, 2.5 sd); silver 0.11 (4.2 sd; worst 0.059, 2.3 sd)
 *   Smoky Black Pearl                    0.02344  whole 0.0064 (4.2 sd; worst 0.00054, 0.4 sd); rare 0.056 (4.2 sd; worst 0.0089, 0.7 sd); silver 0.069 (4.2 sd; worst 0.014, 0.9 sd)
 *   Silver Bay                           0.08528  whole 0.012 (4.2 sd; worst 0.0043, 1.5 sd); silver 0.049 (4.2 sd; worst 0.022, 1.9 sd)
 *   Silver Black                         0.06488  whole 0.011 (4.2 sd; worst 0.003, 1.2 sd); silver 0.043 (4.2 sd; worst 0.026, 2.5 sd)
 *   Silver Buckskin                      0.01652  whole 0.0054 (4.2 sd; worst 0.0036, 2.8 sd); silver 0.04 (4.2 sd; worst 0.012, 1.2 sd)
 *   Silver Seal                          0.01515  whole 0.0052 (4.2 sd; worst 0.0013, 1.0 sd); silver 0.028 (4.2 sd; worst 0.0065, 1.0 sd)
 *   Silver Smoky Black                   0.01257  whole 0.0047 (4.2 sd; worst 0.0016, 1.5 sd); silver 0.035 (4.2 sd; worst 0.011, 1.3 sd)
 *   Silver Grulla                       0.005251  silver 0.06 (4.2 sd; worst 0.018, 1.2 sd)
 *   Silver Amber Champagne              0.001398  silver 0.08 (4.2 sd; worst 0.041, 2.2 sd)
 *   Silver Classic Champagne            0.001063  silver 0.07 (4.2 sd; worst 0.048, 2.9 sd)
 *   Silver Sable Champagne              0.000231  silver 0.033 (4.2 sd; worst 0.014, 1.8 sd)
 *   Silver Amber Cream Champagne       0.0002706  silver 0.056 (4.2 sd; worst 0.012, 0.9 sd)
 *   Silver Classic Cream Champagne     0.0002058  silver 0.049 (4.2 sd; worst 0.011, 0.9 sd)
 *   Silver Sable Cream Champagne      0.00004471  silver 0.023 (4.2 sd; worst 0.0055, 1.0 sd)
 *   Silver Ivory Champagne            0.00006987  silver 0.13 (4.2 sd; worst 0.04, 1.3 sd)
 *   Dominant White Sabino                    0.9  whole 0.04 (4.2 sd; worst 0.02, 2.1 sd)
 *   Ivory Champagne                       0.0262  whole 0.0068 (4.2 sd; worst 0.0031, 1.9 sd); rare 0.12 (4.2 sd; worst 0.058, 2.0 sd); silver 0.11 (4.2 sd; worst 0.047, 1.8 sd)
 *   Ivory Dun Champagne                 0.002098  rare 0.15 (4.2 sd; worst 0.051, 1.5 sd); silver 0.13 (4.2 sd; worst 0.048, 1.6 sd)
 *   Sable Champagne                      0.04592  whole 0.009 (4.2 sd; worst 0.0051, 2.4 sd); rare 0.023 (4.2 sd; worst 0.0063, 1.1 sd)
 *   Sable Champagne Dun                  0.00346  rare 0.027 (4.2 sd; worst 0.013, 2.0 sd)
 *   Sable Champagne Pearl             0.00004597  rare 0.013 (4.2 sd; worst 0.007, 2.2 sd)
 *   Sable Cream Champagne               0.008898  rare 0.019 (4.2 sd; worst 0.0059, 1.3 sd)
 *   Sable Cream Dun Champagne          0.0006697  rare 0.019 (4.2 sd; worst 0.006, 1.3 sd)
 *   Sable Cream Pearl Champagne       0.00007176  rare 0.019 (4.2 sd; worst 0.0065, 1.5 sd)
 *   Seal Brown Dunskin                   0.04111  whole 0.0085 (4.2 sd; worst 0.0027, 1.3 sd); rare 0.013 (4.2 sd; worst 0.0085, 2.7 sd); silver 0.016 (4.2 sd; worst 0.0055, 1.4 sd)
 *   Seal Brown Pearl Cream              0.005092  rare 0.026 (4.2 sd; worst 0.0077, 1.2 sd); silver 0.032 (4.2 sd; worst 0.019, 2.5 sd)
 *   Seal Brown Roan                       0.2712  whole 0.022 (4.2 sd; worst 0.009, 1.7 sd); rare 0.03 (4.2 sd; worst 0.0091, 1.3 sd); silver 0.023 (4.2 sd; worst 0.013, 2.4 sd)
 *   Seal Buckskin                         0.5461  whole 0.031 (4.2 sd; worst 0.011, 1.4 sd); rare 0.013 (4.2 sd; worst 0.004, 1.3 sd); silver 0.016 (4.2 sd; worst 0.0062, 1.6 sd)
 *   Seal Dun                              0.2111  whole 0.019 (4.2 sd; worst 0.0074, 1.6 sd); rare 0.016 (4.2 sd; worst 0.0081, 2.1 sd)
 *   Seal Pearl                          0.003034  rare 0.013 (4.2 sd; worst 0.0033, 1.0 sd); silver 0.016 (4.2 sd; worst 0.0057, 1.5 sd)
 *   Seal Pearl Dun                     0.0002284  rare 0.013 (4.2 sd; worst 0.0045, 1.4 sd); silver 0.016 (4.2 sd; worst 0.01, 2.6 sd)
 *   Seal Perlino                         0.07893  whole 0.012 (4.2 sd; worst 0.0039, 1.4 sd); rare 0.026 (4.2 sd; worst 0.01, 1.7 sd); silver 0.032 (4.2 sd; worst 0.01, 1.3 sd)
 *   Seal Perlino Pearl                 0.0006365  rare 0.026 (4.2 sd; worst 0.0052, 0.8 sd); silver 0.032 (4.2 sd; worst 0.01, 1.3 sd)
 *   Silver Ivory Dun Champagne       0.000005259  silver 0.13 (4.2 sd; worst 0.028, 0.9 sd)
 *   Silver Sable Cream Dun Champagne 0.000003365  silver 0.023 (4.2 sd; worst 0.011, 2.1 sd)
 *   Silver Sable Dun Champagne        0.00001739  silver 0.033 (4.2 sd; worst 0.018, 2.4 sd)
 *   Silver Seal Brown Dun               0.001141  silver 0.028 (4.2 sd; worst 0.015, 2.2 sd)
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * Light, standard and dark (Equoria-2zivy; owner rulings Q-DESK-810 and 2026-12-22, every shade; they authorise changing
 * the shade table this test reads). Old contract: Silver Seal, Silver Smoky Black and the seven Silver champagnes had older
 * words. New contract: light, standard and dark; the colors are as common as they were.
 *
 * Sabino 1 and W20 (Equoria-izb82, Equoria-tm7x6; owner rulings Q-DESK-1040 C and Q-DESK-1041 A; they authorise changing the
 * shares this test reads). Old contract: Sabino 1 0.30, sabino shown on 29.73 percent of founders; W20 0.004. New contract:
 * Sabino 1 0.005, straight down to about 1 founder in 200, shown on 0.4955 percent (a white founder shows no pattern); W20
 * 0.05, one small step up. Splash White, Tobiano, Frame, W10, W22 and every coat name keep their shares.
 * Measured again on the whole stream, five other seed sets, every coat, family and flag and the five white-pattern genes
 * (120 checks): none failed; largest deviation 0.0971 points (2.43 sd), largest in sampling deviations 3.18 (0.0141
 * points). The forced streams above name coats only, and neither
 * gene changes a coat name, so their figures stand.
 *   gene or flag       share  tolerance (sd; worst, sd)
 *   Sabino 1 SB1/n       0.5  0.030 (4.2 sd; worst 0.0101, 1.4 sd)
 *   sabino shown      0.4955  0.030 (4.2 sd; worst 0.0109, 1.6 sd)
 *   W20/w                  5  0.092 (4.2 sd; worst 0.0208, 1.0 sd)
 *   splash shown     16.3515  0.155 (4.2 sd; worst 0.0636, 1.7 sd)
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
} from './americanPaintHorseCoatShares.mjs';
import { families, sealRolling, allRollingNames, shadeTable } from './americanPaintHorseCoatNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const seedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Paint Horse.txt');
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
    seeds: [20261941, 20261942],
    forced: {},
  },
  rare: {
    rolls: 900000,
    seeds: [20261943, 20261944],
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
    seeds: [20261945, 20261946],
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
    seeds: [20261947, 20261948],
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

const neverFlags = ['isAppaloosa'];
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

describe('American Paint Horse coat colors (Equoria-r7v45)', () => {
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
    } = parseBreedSourceFile(readFileSync(seedFile, 'utf8'), 'American Paint Horse.txt'));
    whole = runStream(profile, streams.whole);
    rare = runStream(profile, streams.rare);
    silver = runStream(profile, streams.silver);
    seal = runStream(profile, streams.seal);
  }, 600000);

  it('reads its own seed file: the parsed breed name is exact, and only listed genotypes roll', () => {
    expect(breedName).toBe('American Paint Horse');
    expect(defaultTrait).toBe('Western Pleasure');
    expect(whole.offList + rare.offList + silver.offList + seal.offList).toBe(0);
  });

  it('lists Silver, W22, SW3, SW5 and SW6, drops W4, and adds no lethal or disallowed pair', () => {
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(profile.allowedAlleles.BR1_Brindle1).toEqual(['n/n', 'br1/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W10/w', 'W22/w', 'W20/w', 'W20/W20']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual([
      'n/n',
      'SW1/n',
      'SW1/SW1',
      'SW2/n',
      'SW2/SW2',
      'SW3/n',
      'SW5/n',
      'SW6/n',
    ]);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n', 'O/n']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to', 'TO/TO']);
    expect(profile.disallowedCombinations).toEqual({ W_DominantWhite: ['W4/W4', 'W10/W10'] });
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

  it('rolls Tobiano, Frame, Sabino, Splash and Brindle at their shares of founders that are not white, and never Appaloosa', () => {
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
// Named for one wide run, never to land (Equoria-dklvd.3).
