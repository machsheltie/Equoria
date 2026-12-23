/**
 * Senner coat colors (Equoria-s10kg). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): e/e 10, a/a 30 in 100, Dun D/nd1 5, rabicano 4%. New contract: e/e 15, a/a
 * 25.89, so chestnut takes one small step up and black one down (Q-DESK-682 B); no Dun and no rabicano, and the four
 * dun shade tables are gone (Q-DESK-760: no pure-breed evidence). Gray waits for a later round. Every other gene,
 * marking and shade table stays.
 * Markings, rabicano and foals are tested in breedBatchThreeMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,200,000 rolls, the seed as it is;
 *   forced 1,200,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *          rest, gray off;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in sennerCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 65 sampled
 * checks: of the 325 results 1 was outside its tolerance (Black Seal Brown, whole stream, seed + 55000). That is
 * chance, not a bias: over 24 more seed pairs the mean of each seal brown shade was within 0.27 sd of its share.
 * Largest deviation 0.0989 points (A_Agouti a/a), largest in sd 4.23 (Black Seal Brown).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                              old %     new %  streams
 *   GREY                                  35        35  whole 0.18 (4.2 sd; worst 0.098, 2.2 sd)
 *   Bay                                 33.1      34.8  whole 0.05-0.14 (4.2 sd; worst 0.075, 2.2 sd); forced 0.037-0.11 (4.2 sd; worst 0.037, 2.2 sd)
 *   Black                               16.7      14.3  whole 0.099 (4.2 sd; worst 0.038, 1.6 sd); forced 0.11 (4.2 sd; worst 0.028, 1.1 sd)
 *   Chestnut                            6.17      9.75  whole 0.032-0.067 (4.2 sd; worst 0.029, 2.4 sd); forced 0.05-0.1 (4.2 sd; worst 0.041, 1.7 sd)
 *   Seal Brown                          5.56      5.85  whole 0.038 (4.2 sd; worst 0.038, 4.2 sd); forced 0.067 (4.2 sd; worst 0.032, 2.0 sd); seal 0.15 (4.2 sd; worst 0.094, 2.6 sd)
 *   Wild Bay                           0.289     0.304  whole 0.021 (4.2 sd; worst 0.0068, 1.4 sd); forced 0.15 (4.2 sd; worst 0.056, 1.6 sd)
 *   Red Dun                            0.325      0.00  whole, forced: never named
 *   Grulla                             0.878      0.00  whole, forced: never named
 *   Bay Dun                             1.76      0.00  whole, forced: never named
 *   Seal Dun                           0.292      0.00  whole, forced: never named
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
