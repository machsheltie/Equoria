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
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,200,000 rolls, the seed as it is;
 *   forced 1,200,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *          rest, gray off;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in sennerCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the
 * 65 sampled checks and none failed: largest deviation 0.112 points (G_Gray g/g), largest in sd 2.67 (G_Gray g/g).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                              old %     new %  streams
 *   GREY                                  35        30  whole 0.18 (4.2 sd; worst 0.11, 2.7 sd)
 *   Bay                                 34.8      37.5  whole 0.052-0.15 (4.2 sd; worst 0.067, 1.9 sd); forced 0.037-0.11 (4.2 sd; worst 0.037, 1.4 sd)
 *   Black                               14.3      15.4  whole 0.1 (4.2 sd; worst 0.051, 2.1 sd); forced 0.11 (4.2 sd; worst 0.028, 1.1 sd)
 *   Chestnut                            9.75      10.5  whole 0.033-0.069 (4.2 sd; worst 0.023, 1.4 sd); forced 0.05-0.1 (4.2 sd; worst 0.041, 1.7 sd)
 *   Seal Brown                          5.85       6.3  whole 0.039 (4.2 sd; worst 0.024, 2.5 sd); forced 0.067 (4.2 sd; worst 0.032, 2.0 sd); seal 0.15 (4.2 sd; worst 0.094, 2.6 sd)
 *   Wild Bay                           0.304     0.327  whole 0.022 (4.2 sd; worst 0.0052, 1.0 sd); forced 0.15 (4.2 sd; worst 0.056, 1.6 sd)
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
