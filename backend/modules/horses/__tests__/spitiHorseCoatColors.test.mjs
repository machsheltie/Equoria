/**
 * Spiti Horse coat colors (Equoria-718a9). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): e/e 20, E/e 45 in 100, more face white, rabicano 4%. New contract: e/e 15, E/e
 * 50, so chestnut takes one small step down (Q-DESK-682 B); face white one small step down (Q-DESK-783 A); no rabicano
 * (Q-DESK-760). Dun stays: the research gives no direction. Piebald waits for gene proof (Q-DESK-684). Every other
 * gene, marking and shade table stays.
 * Markings, rabicano and foals are tested in breedBatchThreeMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,200,000 rolls, the seed as it is;
 *   forced 1,200,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *          rest, gray off; true Dun on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in spitiHorseCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 74 sampled
 * checks and none failed: largest deviation 0.0879 points (D_Dun nd2/nd2), largest in sd 3.59 (Chocolate Seal Brown).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                              old %     new %  streams
 *   GREY                                  35        35  whole 0.18 (4.2 sd; worst 0.071, 1.6 sd)
 *   Bay                                 25.4      26.9  whole 0.044-0.13 (4.2 sd; worst 0.077, 2.5 sd); forced 0.026-0.08 (4.2 sd; worst 0.026, 1.6 sd)
 *   Black                               12.8      13.6  whole 0.096 (4.2 sd; worst 0.047, 2.1 sd); forced 0.081 (4.2 sd; worst 0.048, 2.5 sd)
 *   Chestnut                            10.7         8  whole 0.029-0.061 (4.2 sd; worst 0.03, 2.4 sd); forced 0.036-0.075 (4.2 sd; worst 0.054, 3.0 sd)
 *   Bay Dun                             5.62      5.97  whole 0.091 (4.2 sd; worst 0.028, 1.3 sd); forced 0.15 (4.2 sd; worst 0.061, 1.7 sd)
 *   Seal Brown                          4.26      4.53  whole 0.033 (4.2 sd; worst 0.017, 2.1 sd); forced 0.048 (4.2 sd; worst 0.041, 3.6 sd); seal 0.15 (4.2 sd; worst 0.073, 2.1 sd)
 *   Grulla                              2.81      2.98  whole 0.065 (4.2 sd; worst 0.026, 1.6 sd); forced 0.11 (4.2 sd; worst 0.024, 0.9 sd)
 *   Red Dun                             2.34      1.75  whole 0.05 (4.2 sd; worst 0.03, 2.5 sd); forced 0.13 (4.2 sd; worst 0.037, 1.2 sd)
 *   Seal Dun                           0.936     0.994  whole 0.038 (4.2 sd; worst 0.0074, 0.8 sd); forced 0.11 (4.2 sd; worst 0.057, 2.2 sd)
 *   Wild Bay                           0.222     0.236  whole 0.019 (4.2 sd; worst 0.0097, 2.2 sd); forced 0.11 (4.2 sd; worst 0.029, 1.1 sd)
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './spitiHorseCoatShares.mjs';

describeBreedCoats({
  breed: 'Spiti Horse',
  bead: 'Equoria-718a9',
  discipline: 'Gaited',
  expected,
  streams: {
    whole: { rolls: 1200000, seeds: [20263131, 20263132] },
    forced: {
      rolls: 1200000,
      seeds: [20263133, 20263134],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        D_Dun: { 'nd2/nd2': 0.5, 'D/nd1': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263135, 20263136], forced: sealLoci },
  },
});
describeAllowedCoats('Spiti Horse', expected);
