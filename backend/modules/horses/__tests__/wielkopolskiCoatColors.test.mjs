/**
 * Wielkopolski coat colors (Equoria-60j2b). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): e/e 30 in 100, no Cream, rabicano 4%. New contract: e/e 25, so chestnut takes
 * one small step into bay (Q-DESK-682 B); Cream n/Cr at 0.005, about 1 horse in 200, never two copies in a founder
 * (named registered palomino stallions, Q-DESK-681 A); no rabicano (Q-DESK-760). Tobiano waits for gene proof
 * (Q-DESK-684). Every other gene, marking and shade table stays.
 * Markings, rabicano and foals are tested in breedBatchTwoMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,400,000 rolls, the seed as it is;
 *   forced 700,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of
 *          the rest, gray off; Cream on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in wielkopolskiCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for
 * a coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 94 sampled
 * checks and none failed: largest deviation 0.0871 points (Smoky Black), largest in sd 2.96 (Chocolate Seal Brown).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                          old %     new %  streams
 *   Bay                               42      45.5  whole 0.053-0.15 (4.2 sd; worst 0.06, 2.5 sd); forced 0.034-0.11 (4.2 sd; worst 0.036, 2.5 sd)
 *   Chestnut                        26.4      21.9  whole 0.044-0.091 (4.2 sd; worst 0.056, 2.7 sd); forced 0.047-0.098 (4.2 sd; worst 0.058, 2.6 sd)
 *   Black                           12.3      12.3  whole 0.085 (4.2 sd; worst 0.038, 1.9 sd); forced 0.11 (4.2 sd; worst 0.048, 1.9 sd)
 *   GREY                              12        12  whole 0.12 (4.2 sd; worst 0.05, 1.8 sd)
 *   Seal Brown                       6.9      7.48  whole 0.039 (4.2 sd; worst 0.028, 3.0 sd); forced 0.062 (4.2 sd; worst 0.038, 2.6 sd); seal 0.15 (4.2 sd; worst 0.083, 2.3 sd)
 *   Wild Bay                       0.363     0.401  whole 0.022 (4.2 sd; worst 0.0093, 1.7 sd); forced 0.15 (4.2 sd; worst 0.037, 1.1 sd)
 *   Buckskin                        0.00     0.229  whole 0.0054-0.011 (4.2 sd; worst 0.0049, 2.3 sd); forced 0.048-0.1 (4.2 sd; worst 0.045, 2.3 sd)
 *   Palomino                        0.00      0.11  whole 0.0026-0.007 (4.2 sd; worst 0.0034, 2.4 sd); forced 0.04-0.1 (4.2 sd; worst 0.05, 2.5 sd)
 *   Smoky Black                     0.00    0.0616  whole 0.0088 (4.2 sd; worst 0.0049, 2.3 sd); forced 0.15 (4.2 sd; worst 0.087, 2.5 sd)
 *   Seal Buckskin                   0.00    0.0376  whole 0.0034-0.006 (4.2 sd; worst 0.0015, 1.9 sd); forced 0.076-0.13 (4.2 sd; worst 0.071, 2.3 sd)
 *   Wild Buckskin                   0.00   0.00201  forced 0.15 (4.2 sd; worst 0.04, 1.1 sd)
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './wielkopolskiCoatShares.mjs';

describeBreedCoats({
  breed: 'Wielkopolski',
  bead: 'Equoria-60j2b',
  discipline: 'Eventing',
  expected,
  streams: {
    whole: { rolls: 1400000, seeds: [20263041, 20263042] },
    forced: {
      rolls: 700000,
      seeds: [20263043, 20263044],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        Cr_Cream: { 'n/n': 0.4, 'n/Cr': 0.4, 'Cr/Cr': 0.2 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263045, 20263046], forced: sealLoci },
  },
});
describeAllowedCoats('Wielkopolski', expected);
