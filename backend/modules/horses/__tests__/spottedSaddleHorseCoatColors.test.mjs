/**
 * Spotted Saddle horse coat colors (Equoria-fxaht). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): no Champagne. New contract: Champagne Ch/n at 0.005, about 1 horse in 200,
 * never two copies in a founder (one lab-typed horse, Q-DESK-681 A, Q-DESK-969 A). Rabicano stays at 6% until the
 * owner answers Q-DESK-1091. Every other gene and shade table stays.
 * Modifiers, patterns and foals are tested in breedBatchFourMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,100,000 rolls, the seed as it is;
 *   forced 1,200,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *          rest, gray off; Cream on half and Champagne on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table (25), exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in spottedSaddleHorseCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 127 sampled
 * checks and none failed: largest deviation 0.09 points (E_Extension E/e),
 * largest in sd 3.28 (Classic Champagne).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                           old %     new %  streams
 *   Bay                              34.4      34.3  whole 0.052-0.15 (4.2 sd; worst 0.044, 2.7 sd); forced 0.019-0.057 (4.2 sd; worst 0.033, 2.4 sd)
 *   Chestnut                         24.8      24.7  whole 0.052-0.11 (4.2 sd; worst 0.058, 2.5 sd); forced 0.025-0.054 (4.2 sd; worst 0.026, 2.4 sd)
 *   Black                            17.4      17.3  whole 0.11 (4.2 sd; worst 0.06, 2.2 sd); forced 0.058 (4.2 sd; worst 0.03, 2.2 sd)
 *   GREY                                6         6  whole 0.095 (4.2 sd; worst 0.028, 1.2 sd)
 *   Seal Brown                       5.79      5.76  whole 0.039 (4.2 sd; worst 0.026, 2.8 sd); forced 0.034 (4.2 sd; worst 0.018, 2.2 sd); seal 0.15 (4.2 sd; worst 0.082, 2.3 sd)
 *   Buckskin                          4.7      4.67  whole 0.027-0.057 (4.2 sd; worst 0.018, 1.5 sd); forced 0.026-0.055 (4.2 sd; worst 0.02, 1.5 sd)
 *   Palomino                         3.38      3.37  whole 0.016-0.043 (4.2 sd; worst 0.017, 2.4 sd); forced 0.021-0.056 (4.2 sd; worst 0.022, 2.5 sd)
 *   Smoky Black                      2.37      2.36  whole 0.061 (4.2 sd; worst 0.019, 1.3 sd); forced 0.081 (4.2 sd; worst 0.048, 2.5 sd)
 *   Seal Buckskin                    0.79     0.786  whole 0.018-0.031 (4.2 sd; worst 0.0082, 1.9 sd); forced 0.041-0.071 (4.2 sd; worst 0.018, 1.3 sd)
 *   Wild Bay                        0.301       0.3  whole 0.022 (4.2 sd; worst 0.013, 2.4 sd); forced 0.081 (4.2 sd; worst 0.031, 1.6 sd)
 *   Amber Champagne                  0.00     0.172  whole 0.017 (4.2 sd; worst 0.0031, 0.8 sd); forced 0.081 (4.2 sd; worst 0.022, 1.2 sd)
 *   Gold Champagne                   0.00     0.124  whole 0.014 (4.2 sd; worst 0.0025, 0.7 sd); forced 0.093 (4.2 sd; worst 0.022, 1.0 sd)
 *   Classic Champagne                0.00    0.0869  whole 0.012 (4.2 sd; worst 0.0034, 1.2 sd); forced 0.081 (4.2 sd; worst 0.063, 3.3 sd)
 *   Wild Buckskin                  0.0411    0.0409  whole 0.0081 (4.2 sd; worst 0.0026, 1.3 sd); forced 0.081 (4.2 sd; worst 0.034, 1.8 sd)
 *   Sable Champagne                  0.00     0.029  whole 0.0068 (4.2 sd; worst 0.0025, 1.5 sd); forced 0.081 (4.2 sd; worst 0.025, 1.3 sd)
 *   Amber Cream Champagne            0.00    0.0235  whole 0.0061 (4.2 sd; worst 0.0018, 1.2 sd); forced 0.081 (4.2 sd; worst 0.018, 0.9 sd)
 *   Gold Cream Champagne             0.00    0.0169  whole 0.0052 (4.2 sd; worst 0.0023, 1.8 sd); forced 0.093 (4.2 sd; worst 0.025, 1.2 sd)
 *   Classic Cream Champagne          0.00    0.0118  whole 0.0044 (4.2 sd; worst 0.0016, 1.5 sd); forced 0.081 (4.2 sd; worst 0.023, 1.2 sd)
 *   Sable Cream Champagne            0.00   0.00395  forced 0.081 (4.2 sd; worst 0.013, 0.7 sd)
 *   Wild Amber Champagne             0.00   0.00151  forced 0.081 (4.2 sd; worst 0.019, 1.0 sd)
 *   Wild Amber Cream Champagne       0.00  0.000205  forced 0.081 (4.2 sd; worst 0.025, 1.3 sd)
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays; every name of two Creams is rolled in the forced
 * stream, where one Cream is on a quarter and two are on a quarter.
 * Two splash genes are sold in the same way: the allowed list already had them, now new horses can have them.
 * The coverage table above was measured before this; the suite itself checks every tolerance against 4 sampling deviations.
 * This replaces any line above that says otherwise.
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './spottedSaddleHorseCoatShares.mjs';

describeBreedCoats({
  breed: 'Spotted Saddle horse',
  bead: 'Equoria-fxaht',
  discipline: 'Gaited',
  expected,
  streams: {
    whole: { rolls: 1100000, seeds: [20263421, 20263422] },
    forced: {
      rolls: 1200000,
      seeds: [20263423, 20263424],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        Cr_Cream: { 'n/n': 0.5, 'n/Cr': 0.25, 'Cr/Cr': 0.25 },
        Ch_Champagne: { 'n/n': 0.5, 'Ch/n': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263425, 20263426], forced: sealLoci },
  },
});
describeAllowedCoats('Spotted Saddle horse', expected);
