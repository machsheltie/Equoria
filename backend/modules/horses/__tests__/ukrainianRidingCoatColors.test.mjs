/**
 * Ukrainian Riding coat colors (Equoria-mf18a). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): a/a 0.20, rabicano 4%. New contract: a/a 0.1334, so black takes one small step
 * into bay (Q-DESK-682 B); no rabicano (Q-DESK-760). Every other gene, marking and shade
 * table stays.
 * Markings, rabicano and foals are tested in breedBatchTwoMarkingsCoatColors.test.mjs.
 *
 * Equoria-ncpkv (owner ruling Q-DESK-682 B, which authorises changing this test). Old contract: gray 7 in 100. New
 * contract: gray 5, one small step.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,500,000 rolls, the seed as it is;
 *   forced 1,200,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter
 *          of the rest, gray off;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in ukrainianRidingCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the
 * 65 sampled checks and none failed: largest deviation 0.0992 points (A_Agouti A/a), largest in sd 3.08 (A_Agouti A/At).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                          old %     new %  streams
 *   GREY                                   7         5  whole 0.075 (4.2 sd; worst 0.011, 0.6 sd)
 *   Bay                                 51.5      52.6  whole 0.055-0.15 (4.2 sd; worst 0.054, 1.5 sd); forced 0.037-0.11 (4.2 sd; worst 0.039, 1.5 sd)
 *   Chestnut                            23.3      23.8  whole 0.044-0.091 (4.2 sd; worst 0.044, 2.0 sd); forced 0.05-0.1 (4.2 sd; worst 0.074, 3.0 sd)
 *   Black                                9.3       9.5  whole 0.073 (4.2 sd; worst 0.04, 2.3 sd); forced 0.11 (4.2 sd; worst 0.052, 1.9 sd)
 *   Seal Brown                          8.46      8.64  whole 0.041 (4.2 sd; worst 0.02, 2.0 sd); forced 0.067 (4.2 sd; worst 0.034, 2.2 sd); seal 0.15 (4.2 sd; worst 0.068, 1.9 sd)
 *   Wild Bay                           0.446     0.456  whole 0.023 (4.2 sd; worst 0.0096, 1.7 sd); forced 0.15 (4.2 sd; worst 0.043, 1.2 sd)
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './ukrainianRidingCoatShares.mjs';

describeBreedCoats({
  breed: 'Ukrainian Riding',
  bead: 'Equoria-mf18a',
  discipline: 'Show Jumping',
  expected,
  streams: {
    whole: { rolls: 1500000, seeds: [20263031, 20263032] },
    forced: {
      rolls: 1200000,
      seeds: [20263033, 20263034],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263035, 20263036], forced: sealLoci },
  },
});
describeAllowedCoats('Ukrainian Riding', expected);
