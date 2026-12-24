/**
 * Senner coat colors (Equoria-s10kg). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): e/e 10, a/a 30 in 100, Dun D/nd1 5, rabicano 4%. New contract: e/e 15, a/a
 * 25.89, so chestnut takes one small step up and black one down (Q-DESK-682 B); no Dun and no rabicano, and the four
 * dun shade tables are gone (Q-DESK-760: no pure-breed evidence). Every other gene,
 * marking and shade table stays.
 * Markings, rabicano and foals are tested in breedBatchThreeMarkingsCoatColors.test.mjs.
 *
 * Equoria-m2q36 (owner ruling Q-DESK-682 B, which authorises changing this test). Old contract: gray 35 in 100. New
 * contract: gray 30, one small step.
 *
 * Equoria-wk6vq (owner ruling Q-DESK-682 B, which authorises changing this test). Old contract: gray 30 in 100. New
 * contract: gray 25, one more small step.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,200,000 rolls, the seed as it is;
 *   forced 1,200,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *          rest, gray off;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in sennerCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the
 * 65 sampled checks and none failed: largest deviation 0.116 points (Standard Bay), largest in sd 3.20 (Standard Bay).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                              old %     new %  streams
 *   GREY                                  30        25  whole 0.17 (4.2 sd; worst 0.079, 2.0 sd)
 *   Bay                                 37.5      40.1  whole 0.054-0.15 (4.1 sd; worst 0.12, 3.2 sd); forced 0.037-0.11 (4.2 sd; worst 0.037, 1.4 sd)
 *   Black                               15.4      16.5  whole 0.11 (4.2 sd; worst 0.051, 2.0 sd); forced 0.11 (4.2 sd; worst 0.028, 1.1 sd)
 *   Chestnut                            10.5      11.3  whole 0.034-0.071 (4.2 sd; worst 0.028, 1.6 sd); forced 0.05-0.1 (4.2 sd; worst 0.041, 1.7 sd)
 *   Seal Brown                           6.3      6.75  whole 0.04 (4.2 sd; worst 0.021, 2.1 sd); forced 0.067 (4.2 sd; worst 0.032, 2.0 sd); seal 0.15 (4.2 sd; worst 0.094, 2.6 sd)
 *   Wild Bay                           0.327     0.351  whole 0.023 (4.2 sd; worst 0.008, 1.5 sd); forced 0.15 (4.2 sd; worst 0.056, 1.6 sd)
 *   Red Dun                             0.00      0.00  whole, forced: never named
 *   Grulla                              0.00      0.00  whole, forced: never named
 *   Bay Dun                             0.00      0.00  whole, forced: never named
 *   Seal Dun                            0.00      0.00  whole, forced: never named
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './sennerCoatShares.mjs';

describeBreedCoats({
  breed: 'Senner',
  bead: 'Equoria-s10kg',
  discipline: 'Eventing',
  expected,
  streams: {
    whole: { rolls: 1200000, seeds: [20263111, 20263112] },
    forced: {
      rolls: 1200000,
      seeds: [20263113, 20263114],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263115, 20263116], forced: sealLoci },
  },
});
describeAllowedCoats('Senner', expected);
