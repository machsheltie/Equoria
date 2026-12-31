/**
 * Westphalian horse coat colors (Equoria-gkjln). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): no tobiano. New contract: TO/to at 0.005, about 1 horse in 200, never two
 * copies in a founder (an approved main studbook stallion and a registered foal, Q-DESK-681 A). Tobiano changes no
 * coat name. Rabicano stays at 4% until the owner answers Q-DESK-1091. Every other gene and shade table stays.
 * Modifiers, patterns and foals are tested in breedBatchFourMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,200,000 rolls, the seed as it is;
 *   forced 700,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *          rest, gray off; Cream on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table (14), exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in westphalianHorseCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 97 sampled
 * checks and none failed: largest deviation 0.078 points (Dark Seal Brown),
 * largest in sd 3.11 (Blood Bay).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                           old %     new %  streams
 *   Bay                                40        40  whole 0.054-0.15 (4.1 sd; worst 0.043, 2.7 sd); forced 0.034-0.11 (4.2 sd; worst 0.039, 3.1 sd)
 *   Chestnut                           25        25  whole 0.05-0.1 (4.2 sd; worst 0.051, 2.1 sd); forced 0.047-0.098 (4.2 sd; worst 0.037, 2.2 sd)
 *   GREY                               15        15  whole 0.14 (4.2 sd; worst 0.072, 2.2 sd)
 *   Black                            11.7      11.7  whole 0.09 (4.2 sd; worst 0.037, 1.7 sd); forced 0.11 (4.2 sd; worst 0.056, 2.2 sd)
 *   Seal Brown                       6.34      6.34  whole 0.039 (4.2 sd; worst 0.025, 2.7 sd); forced 0.062 (4.2 sd; worst 0.043, 2.9 sd); seal 0.15 (4.2 sd; worst 0.078, 2.2 sd)
 *   Buckskin                        0.816     0.816  whole 0.011-0.023 (4.2 sd; worst 0.0071, 1.7 sd); forced 0.048-0.1 (4.2 sd; worst 0.047, 1.9 sd)
 *   Palomino                         0.51      0.51  whole 0.0061-0.016 (4.2 sd; worst 0.0039, 1.3 sd); forced 0.04-0.1 (4.2 sd; worst 0.058, 2.6 sd)
 *   Wild Bay                        0.338     0.338  whole 0.022 (4.2 sd; worst 0.016, 3.0 sd); forced 0.15 (4.2 sd; worst 0.041, 1.2 sd)
 *   Smoky Black                     0.238     0.238  whole 0.019 (4.2 sd; worst 0.0058, 1.3 sd); forced 0.15 (4.2 sd; worst 0.043, 1.2 sd)
 *   Seal Buckskin                   0.129     0.129  whole 0.0069-0.012 (4.2 sd; worst 0.0039, 1.4 sd); forced 0.076-0.13 (4.2 sd; worst 0.035, 1.9 sd)
 *   Wild Buckskin                  0.0069    0.0069  forced 0.15 (4.2 sd; worst 0.023, 0.7 sd)
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './westphalianHorseCoatShares.mjs';

describeBreedCoats({
  breed: 'Westphalian horse',
  bead: 'Equoria-gkjln',
  discipline: 'Dressage',
  expected,
  streams: {
    whole: { rolls: 1200000, seeds: [20263461, 20263462] },
    forced: {
      rolls: 700000,
      seeds: [20263463, 20263464],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        Cr_Cream: { 'n/n': 0.4, 'n/Cr': 0.4, 'Cr/Cr': 0.2 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263465, 20263466], forced: sealLoci },
  },
});
describeAllowedCoats('Westphalian horse', expected);
