/**
 * Standardbred coat colors (Equoria-drutd). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): e/e 20, E/E 35 in 100, no Cream, no W20, rabicano 4%. New contract: e/e 15, E/E
 * 40, so chestnut takes one small step down (Q-DESK-682 B); Cream n/Cr and W20/w each at 0.005, about 1 horse in 200
 * (lab-typed horses of the breed carry both, Q-DESK-969 A and 681 A); no rabicano (Q-DESK-760). Every other gene,
 * marking and shade table stays.
 * Markings, rabicano and foals are tested in breedBatchTwoMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,600,000 rolls, the seed as it is;
 *   forced 700,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of
 *          the rest, gray off; Cream and Roan on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in standardbredCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for
 * a coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 108 sampled
 * checks and none failed: largest deviation 0.0911 points (E_Extension E/e), largest in sd 3.01 (Dark Palomino).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                          old %     new %  streams
 *   Bay                             54.4      57.5  whole 0.055-0.15 (4.2 sd; worst 0.049, 2.0 sd); forced 0.024-0.075 (4.2 sd; worst 0.036, 2.0 sd)
 *   Chestnut                        18.6      13.9  whole 0.033-0.068 (4.2 sd; worst 0.027, 1.9 sd); forced 0.033-0.07 (4.2 sd; worst 0.023, 1.7 sd)
 *   Black                           11.2      11.8  whole 0.078 (4.2 sd; worst 0.049, 2.6 sd); forced 0.076 (4.2 sd; worst 0.03, 1.6 sd)
 *   Seal Brown                      8.49      8.98  whole 0.04 (4.2 sd; worst 0.025, 2.6 sd); forced 0.044 (4.2 sd; worst 0.022, 2.1 sd); seal 0.15 (4.2 sd; worst 0.075, 2.1 sd)
 *   GREY                               3         3  whole 0.057 (4.2 sd; worst 0.026, 2.0 sd)
 *   Bay Roan                        2.28      2.42  whole 0.051 (4.2 sd; worst 0.0071, 0.6 sd); forced 0.15 (4.2 sd; worst 0.055, 1.6 sd)
 *   Red Roan                       0.776     0.579  whole 0.025 (4.2 sd; worst 0.01, 1.7 sd); forced 0.12 (4.2 sd; worst 0.037, 1.3 sd)
 *   Blue Roan                      0.466     0.495  whole 0.023 (4.2 sd; worst 0.013, 2.3 sd); forced 0.15 (4.2 sd; worst 0.045, 1.3 sd)
 *   Wild Bay                       0.462     0.488  whole 0.023 (4.2 sd; worst 0.01, 1.8 sd); forced 0.11 (4.2 sd; worst 0.04, 1.6 sd)
 *   Seal Brown Roan                0.354     0.376  whole 0.02 (4.2 sd; worst 0.0062, 1.3 sd); forced 0.15 (4.2 sd; worst 0.054, 1.6 sd)
 *   Buckskin                        0.00     0.289  whole 0.0056-0.012 (4.2 sd; worst 0.006, 2.3 sd); forced 0.034-0.072 (4.2 sd; worst 0.039, 2.3 sd)
 *   Palomino                        0.00    0.0698  whole 0.0025-0.0052 (4.2 sd; worst 0.0023, 3.0 sd); forced 0.028-0.073 (4.2 sd; worst 0.039, 2.6 sd)
 *   Smoky Black                     0.00    0.0594  whole 0.0081 (4.2 sd; worst 0.0034, 1.8 sd); forced 0.11 (4.2 sd; worst 0.025, 1.0 sd)
 *   Seal Buckskin                   0.00    0.0451  whole 0.0035-0.0061 (4.2 sd; worst 0.0015, 1.8 sd); forced 0.054-0.092 (4.2 sd; worst 0.037, 1.7 sd)
 *   Buckskin Roan                   0.00    0.0121  whole 0.0037 (4.2 sd; worst 0.0015, 1.7 sd); forced 0.15 (4.2 sd; worst 0.066, 1.9 sd)
 *   Palomino Roan                   0.00   0.00291  forced 0.12 (4.2 sd; worst 0.02, 0.7 sd)
 *   Wild Buckskin                   0.00   0.00245  forced 0.11 (4.2 sd; worst 0.043, 1.7 sd)
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './standardbredCoatShares.mjs';

describeBreedCoats({
  breed: 'Standardbred',
  bead: 'Equoria-drutd',
  discipline: 'Gaited',
  expected,
  streams: {
    whole: { rolls: 1600000, seeds: [20263021, 20263022] },
    forced: {
      rolls: 700000,
      seeds: [20263023, 20263024],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        Cr_Cream: { 'n/n': 0.5, 'n/Cr': 0.5 },
        Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263025, 20263026], forced: sealLoci },
  },
});
describeAllowedCoats('Standardbred', expected);
