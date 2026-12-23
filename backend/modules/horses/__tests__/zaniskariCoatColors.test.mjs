/**
 * Zaniskari coat colors (Equoria-gxyf1). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): rabicano 4%. New contract: no rabicano (Q-DESK-760). Dun stays: the sources
 * are silent about it, which is no direction (Q-DESK-682 B). No coat name or share changes; this suite is the
 * breed's first coat test. Every other gene and shade table stays.
 * Modifiers, patterns and foals are tested in breedBatchFourMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,200,000 rolls, the seed as it is;
 *   forced 1,200,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *          rest, gray off; true Dun on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table (8), exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in zaniskariCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 74 sampled
 * checks and none failed: largest deviation 0.098 points (A_Agouti a/a),
 * largest in sd 2.96 (Mahogany Bay).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                           old %     new %  streams
 *   GREY                               35        35  whole 0.18 (4.2 sd; worst 0.038, 0.9 sd)
 *   Bay                              29.6      29.6  whole 0.046-0.13 (4.2 sd; worst 0.075, 3.0 sd); forced 0.026-0.08 (4.2 sd; worst 0.024, 2.2 sd)
 *   Black                            14.9      14.9  whole 0.1 (4.2 sd; worst 0.048, 2.0 sd); forced 0.081 (4.2 sd; worst 0.044, 2.3 sd)
 *   Chestnut                         8.78      8.78  whole 0.03-0.063 (4.2 sd; worst 0.022, 2.6 sd); forced 0.036-0.075 (4.2 sd; worst 0.02, 2.3 sd)
 *   Seal Brown                       4.97      4.97  whole 0.035 (4.2 sd; worst 0.016, 1.9 sd); forced 0.048 (4.2 sd; worst 0.024, 2.1 sd); seal 0.15 (4.2 sd; worst 0.086, 2.4 sd)
 *   Bay Dun                          3.32      3.32  whole 0.069 (4.2 sd; worst 0.018, 1.1 sd); forced 0.15 (4.2 sd; worst 0.072, 2.0 sd)
 *   Grulla                           1.66      1.66  whole 0.049 (4.2 sd; worst 0.028, 2.4 sd); forced 0.11 (4.2 sd; worst 0.065, 2.4 sd)
 *   Red Dun                         0.975     0.975  whole 0.038 (4.2 sd; worst 0.0094, 1.0 sd); forced 0.13 (4.2 sd; worst 0.048, 1.6 sd)
 *   Seal Dun                        0.553     0.553  whole 0.028 (4.2 sd; worst 0.013, 1.9 sd); forced 0.11 (4.2 sd; worst 0.021, 0.8 sd)
 *   Wild Bay                        0.259     0.259  whole 0.019 (4.2 sd; worst 0.0061, 1.3 sd); forced 0.11 (4.2 sd; worst 0.045, 1.7 sd)
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './zaniskariCoatShares.mjs';

describeBreedCoats({
  breed: 'Zaniskari',
  bead: 'Equoria-gxyf1',
  discipline: 'Polo',
  expected,
  streams: {
    whole: { rolls: 1200000, seeds: [20263481, 20263482] },
    forced: {
      rolls: 1200000,
      seeds: [20263483, 20263484],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        D_Dun: { 'nd2/nd2': 0.5, 'D/nd1': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263485, 20263486], forced: sealLoci },
  },
});
describeAllowedCoats('Zaniskari', expected);
