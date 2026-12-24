/**
 * Spanish Trotter coat colors (Equoria-dd3o3). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): e/e 50 in 100, face and leg white at the common odds. New contract: e/e 45, so
 * chestnut takes one small step into bay (Q-DESK-682 B), and face and leg white go one small step down (Q-DESK-783 A).
 * Rabicano stays at 4% (Q-DESK-1091 A). Every
 * other gene and shade table stays.
 * Markings, rabicano and foals are tested in breedBatchTwoMarkingsCoatColors.test.mjs.
 *
 * Equoria-ncpkv (owner rulings Q-DESK-681 A and 682 B, which authorise changing this test). Old contract: gray 4 in 100,
 * roan 10. New contract: gray 0.5, roan 5 (both Roan tables stay, and so does rabicano: Q-DESK-1091 A).
 *
 * Equoria-wk6vq (owner ruling Q-DESK-681 A, which authorises changing this test). Old contract: roan 5 in 100. New
 * contract: roan 0.5, very rare (all four Roan tables stay).
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,000,000 rolls, the seed as it is;
 *   forced 1,200,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter
 *          of the rest, gray off; Roan on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in spanishTrotterCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the
 * 75 sampled checks and none failed: largest deviation 0.120 points (A_Agouti A/a), largest in sd 3.56 (Wild Bay).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                          old %     new %  streams
 *   GREY                                 0.5       0.5  whole 0.03 (4.2 sd; worst 0.012, 1.6 sd)
 *   Bay                                 32.1      33.6  whole 0.054-0.15 (4.0 sd; worst 0.077, 2.1 sd); forced 0.026-0.08 (4.2 sd; worst 0.017, 1.5 sd)
 *   Chestnut                            42.5      44.6  whole 0.073-0.15 (4.2 sd; worst 0.058, 1.7 sd); forced 0.036-0.075 (4.2 sd; worst 0.034, 2.0 sd)
 *   Black                               14.2      14.9  whole 0.11 (4.2 sd; worst 0.071, 2.7 sd); forced 0.081 (4.2 sd; worst 0.026, 1.4 sd)
 *   Red Roan                            2.24     0.224  whole 0.02 (4.2 sd; worst 0.013, 2.8 sd); forced 0.13 (4.2 sd; worst 0.055, 1.8 sd)
 *   Bay Roan                            1.71     0.171  whole 0.017 (4.2 sd; worst 0.0076, 1.9 sd); forced 0.15 (4.2 sd; worst 0.058, 1.6 sd)
 *   Blue Roan                          0.746    0.0746  whole 0.011 (4.2 sd; worst 0.0041, 1.5 sd); forced 0.11 (4.2 sd; worst 0.022, 0.8 sd)
 *   Seal Brown                           5.4      5.66  whole 0.041 (4.2 sd; worst 0.022, 2.2 sd); forced 0.048 (4.2 sd; worst 0.021, 1.8 sd); seal 0.15 (4.2 sd; worst 0.073, 2.1 sd)
 *   Seal Brown Roan                    0.284    0.0284  whole 0.0071 (4.2 sd; worst 0.0018, 1.1 sd); forced 0.11 (4.2 sd; worst 0.035, 1.3 sd)
 *   Wild Bay                           0.281     0.294  whole 0.023 (4.2 sd; worst 0.019, 3.6 sd); forced 0.11 (4.2 sd; worst 0.045, 1.7 sd)
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './spanishTrotterCoatShares.mjs';

describeBreedCoats({
  breed: 'Spanish Trotter',
  bead: 'Equoria-dd3o3',
  discipline: 'Harness Racing',
  expected,
  streams: {
    whole: { rolls: 1000000, seeds: [20263051, 20263052] },
    forced: {
      rolls: 1200000,
      seeds: [20263053, 20263054],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263055, 20263056], forced: sealLoci },
  },
});
describeAllowedCoats('Spanish Trotter', expected);
