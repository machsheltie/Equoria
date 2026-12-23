/**
 * Selale coat colors (Equoria-mkas3). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): TO/to 4 in 100, SB1/n 8 in 100, rabicano 5%. New contract: no tobiano and no
 * rabicano (Q-DESK-760, Q-DESK-684); SB1/n 3 in 100, one small step (Q-DESK-682 B). No coat name changes, so every
 * coat share is what it was. Every other gene and shade table stays.
 * Modifiers, patterns and foals are tested in breedBatchFourMarkingsCoatColors.test.mjs.
 *
 * Equoria-983tc (owner rulings Q-DESK-682 B and 760, which authorise changing this test). Old contract: Sabino SB1/n 3
 * in 100. New contract: no sabino. No coat name or coat share changes.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,200,000 rolls, the seed as it is;
 *   forced 1,200,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *          rest, gray off; no rare gene to force;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table (4), exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in selaleCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the
 * 65 sampled checks and none failed: largest deviation 0.106 points (Black Seal Brown), largest in sd 3.53 (Mahogany Seal Brown).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                           old %     new %  streams
 *   GREY                                  20        20  whole 0.15 (4.2 sd; worst 0.046, 1.2 sd)
 *   Bay                                   36        36  whole 0.051-0.15 (4.2 sd; worst 0.058, 1.7 sd); forced 0.037-0.11 (4.2 sd; worst 0.028, 1.1 sd)
 *   Chestnut                              24        24  whole 0.049-0.1 (4.2 sd; worst 0.04, 1.7 sd); forced 0.05-0.1 (4.2 sd; worst 0.056, 2.4 sd)
 *   Black                                 14        14  whole 0.098 (4.2 sd; worst 0.036, 1.6 sd); forced 0.11 (4.2 sd; worst 0.045, 1.7 sd)
 *   Seal Brown                          5.71      5.71  whole 0.037 (4.2 sd; worst 0.031, 3.5 sd); forced 0.067 (4.2 sd; worst 0.041, 2.6 sd); seal 0.15 (4.2 sd; worst 0.11, 3.0 sd)
 *   Wild Bay                           0.308     0.308  whole 0.021 (4.2 sd; worst 0.012, 2.3 sd); forced 0.15 (4.2 sd; worst 0.058, 1.6 sd)
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './selaleCoatShares.mjs';

describeBreedCoats({
  breed: 'Selale',
  bead: 'Equoria-mkas3',
  discipline: 'Gymkhana',
  expected,
  streams: {
    whole: { rolls: 1200000, seeds: [20263441, 20263442] },
    forced: {
      rolls: 1200000,
      seeds: [20263443, 20263444],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263445, 20263446], forced: sealLoci },
  },
});
describeAllowedCoats('Selale', expected);
