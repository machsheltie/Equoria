/**
 * Zangersheide coat colors (Equoria-tt8bz). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): no Cream, SB1/n 3 in 100, rabicano 4%. New contract: Cream n/Cr at 0.005, about
 * 1 horse in 200, never two copies in a founder (registered horses of the breed, Q-DESK-681 A); no sabino and no
 * rabicano (Q-DESK-760). Dun and champagne stay out, and tobiano, gray and every other gene and table stay.
 * Modifiers, patterns and foals are tested in breedBatchFourMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,200,000 rolls, the seed as it is;
 *   forced 700,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *          rest, gray off; Cream on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table (14), exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in zangersheideCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 96 sampled
 * checks and none failed: largest deviation 0.14 points (E_Extension E/e),
 * largest in sd 3.18 (Dark Chestnut).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                           old %     new %  streams
 *   Bay                              38.2        38  whole 0.052-0.15 (4.2 sd; worst 0.053, 2.4 sd); forced 0.034-0.11 (4.2 sd; worst 0.034, 2.2 sd)
 *   Chestnut                           24      23.9  whole 0.049-0.1 (4.2 sd; worst 0.068, 3.2 sd); forced 0.047-0.098 (4.2 sd; worst 0.053, 2.4 sd)
 *   GREY                               20        20  whole 0.15 (4.2 sd; worst 0.042, 1.2 sd)
 *   Black                            11.2      11.1  whole 0.088 (4.2 sd; worst 0.035, 1.7 sd); forced 0.11 (4.2 sd; worst 0.043, 1.7 sd)
 *   Seal Brown                       6.27      6.24  whole 0.039 (4.2 sd; worst 0.022, 2.4 sd); forced 0.062 (4.2 sd; worst 0.035, 2.4 sd); seal 0.15 (4.2 sd; worst 0.072, 2.0 sd)
 *   Wild Bay                         0.33     0.329  whole 0.022 (4.2 sd; worst 0.0093, 1.8 sd); forced 0.15 (4.2 sd; worst 0.06, 1.7 sd)
 *   Buckskin                         0.00     0.191  whole 0.0053-0.011 (4.2 sd; worst 0.0044, 2.1 sd); forced 0.048-0.1 (4.2 sd; worst 0.049, 2.1 sd)
 *   Palomino                         0.00      0.12  whole 0.0038-0.0079 (4.2 sd; worst 0.0038, 2.4 sd); forced 0.04-0.1 (4.2 sd; worst 0.039, 1.8 sd)
 *   Smoky Black                      0.00     0.056  whole 0.0091 (4.2 sd; worst 0.0046, 2.1 sd); forced 0.15 (4.2 sd; worst 0.064, 1.8 sd)
 *   Seal Buckskin                    0.00    0.0314  whole 0.0034-0.0059 (4.2 sd; worst 0.0023, 1.7 sd); forced 0.076-0.13 (4.2 sd; worst 0.042, 1.4 sd)
 *   Wild Buckskin                    0.00   0.00165  forced 0.15 (4.2 sd; worst 0.07, 2.0 sd)
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './zangersheideCoatShares.mjs';

describeBreedCoats({
  breed: 'Zangersheide',
  bead: 'Equoria-tt8bz',
  discipline: 'Show Jumping',
  expected,
  streams: {
    whole: { rolls: 1200000, seeds: [20263401, 20263402] },
    forced: {
      rolls: 700000,
      seeds: [20263403, 20263404],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        Cr_Cream: { 'n/n': 0.4, 'n/Cr': 0.4, 'Cr/Cr': 0.2 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263405, 20263406], forced: sealLoci },
  },
});
describeAllowedCoats('Zangersheide', expected);
