/**
 * Warlander coat colors (Equoria-hea6s). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): e/e 10, Cream n/Cr 4 in 100 and never two copies, no true Dun. New contract:
 * e/e 5, so chestnut takes one small step down, and n/Cr 9, one small step up (Q-DESK-682 B); double cream Cr/Cr and
 * Dun D/nd2 at 0.005 each, about 1 horse in 200 (Q-DESK-681 A), with 15 new shade tables. Rabicano stays at 4% until
 * the owner answers Q-DESK-1091. Every other gene, marking and shade table stays. One Pearl copy shows only with cream;
 * the plain pearl coats need two copies, which only a foal can have.
 * Markings, rabicano and foals are tested in breedBatchThreeMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,200,000 rolls, the seed as it is;
 *   forced 700,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *          rest, gray off; no Cream, one copy and two copies on a third each; true Dun and the Pearl gene on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in warlanderCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 138 sampled
 * checks and none failed: largest deviation 0.0977 points (Fading Black), largest in sd 3.32 (Smoky Black).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                              old %     new %  streams
 *   GREY                                  32        32  whole 0.18 (4.2 sd; worst 0.053, 1.3 sd)
 *   Bay                                   27      26.7  whole 0.044-0.13 (4.2 sd; worst 0.046, 2.0 sd); forced 0.02-0.062 (4.2 sd; worst 0.018, 2.8 sd)
 *   Black                               26.4      26.2  whole 0.13 (4.2 sd; worst 0.098, 3.2 sd); forced 0.063 (4.2 sd; worst 0.019, 1.3 sd)
 *   Seal Brown                          5.05         5  whole 0.035 (4.2 sd; worst 0.016, 1.9 sd); forced 0.036 (4.2 sd; worst 0.018, 2.0 sd); seal 0.15 (4.2 sd; worst 0.096, 2.7 sd)
 *   Chestnut                            6.53      3.06  whole 0.018-0.038 (4.2 sd; worst 0.014, 2.2 sd); forced 0.027-0.058 (4.2 sd; worst 0.019, 2.4 sd)
 *   Buckskin                            1.11      2.63  whole 0.02-0.041 (4.2 sd; worst 0.018, 2.3 sd); forced 0.02-0.042 (4.2 sd; worst 0.018, 1.8 sd)
 *   Smoky Black                         1.09      2.58  whole 0.061 (4.2 sd; worst 0.013, 0.9 sd); forced 0.062 (4.2 sd; worst 0.049, 3.3 sd)
 *   Seal Buckskin                      0.208     0.493  whole 0.013-0.023 (4.2 sd; worst 0.014, 2.5 sd); forced 0.031-0.054 (4.2 sd; worst 0.036, 2.8 sd)
 *   Palomino                           0.269     0.301  whole 0.0047-0.012 (4.2 sd; worst 0.0051, 2.4 sd); forced 0.016-0.042 (4.2 sd; worst 0.011, 2.1 sd)
 *   Wild Bay                           0.247     0.244  whole 0.019 (4.2 sd; worst 0.0064, 1.4 sd); forced 0.088 (4.2 sd; worst 0.05, 2.4 sd)
 *   Perlino                             0.00     0.146  whole 0.015 (4.2 sd; worst 0.0078, 2.2 sd); forced 0.062 (4.2 sd; worst 0.029, 2.0 sd)
 *   Smoky Cream                         0.00     0.143  whole 0.014 (4.2 sd; worst 0.0064, 1.9 sd); forced 0.062 (4.2 sd; worst 0.013, 0.9 sd)
 *   Bay Dun                             0.00     0.136  whole 0.014 (4.2 sd; worst 0.0094, 2.8 sd); forced 0.12 (4.2 sd; worst 0.025, 0.9 sd)
 *   Grulla                              0.00     0.132  whole 0.014 (4.2 sd; worst 0.0068, 2.1 sd); forced 0.088 (4.2 sd; worst 0.017, 0.8 sd)
 *   Seal Perlino                        0.00    0.0275  whole 0.0064 (4.2 sd; worst 0.0017, 1.1 sd); forced 0.087 (4.2 sd; worst 0.014, 0.7 sd)
 *   Buckskin Pearl                    0.0113    0.0267  whole 0.0063 (4.2 sd; worst 0.0024, 1.6 sd); forced 0.11 (4.2 sd; worst 0.03, 1.2 sd)
 *   Smoky Black Pearl                  0.011    0.0262  whole 0.0062 (4.2 sd; worst 0.0017, 1.1 sd); forced 0.087 (4.2 sd; worst 0.032, 1.6 sd)
 *   Seal Dun                            0.00    0.0251  whole 0.0061 (4.2 sd; worst 0.0025, 1.7 sd); forced 0.088 (4.2 sd; worst 0.039, 1.9 sd)
 *   Wild Buckskin                     0.0102    0.0241  whole 0.0059 (4.2 sd; worst 0.0018, 1.3 sd); forced 0.062 (4.2 sd; worst 0.015, 1.0 sd)
 *   Cremello                            0.00    0.0167  whole 0.005 (4.2 sd; worst 0.0018, 1.5 sd); forced 0.071 (4.2 sd; worst 0.02, 1.2 sd)
 *   Red Dun                             0.00    0.0154  whole 0.0048 (4.2 sd; worst 0.0016, 1.4 sd); forced 0.1 (4.2 sd; worst 0.032, 1.3 sd)
 *   Dunskin                             0.00    0.0134  whole 0.0044 (4.2 sd; worst 0.0019, 1.8 sd); forced 0.087 (4.2 sd; worst 0.025, 1.2 sd)
 *   Smoky Grulla                        0.00     0.013  whole 0.0044 (4.2 sd; worst 0.002, 2.0 sd); forced 0.062 (4.2 sd; worst 0.011, 0.7 sd)
 *   Seal Brown Pearl Cream           0.00211     0.005  forced 0.087 (4.2 sd; worst 0.023, 1.1 sd)
 *   Palomino Pearl                   0.00272   0.00306  forced 0.1 (4.2 sd; worst 0.023, 1.0 sd)
 *   Seal Brown Dunskin                  0.00   0.00248  forced 0.062 (4.2 sd; worst 0.021, 1.4 sd)
 *   Dunalino                            0.00   0.00151  forced 0.071 (4.2 sd; worst 0.031, 1.8 sd)
 *   Perlino Pearl                       0.00   0.00149  forced 0.11 (4.2 sd; worst 0.042, 1.7 sd)
 *   Smoky Cream Pearl                   0.00   0.00145  forced 0.087 (4.2 sd; worst 0.018, 0.9 sd)
 *   Wild Perlino                        0.00   0.00134  forced 0.062 (4.2 sd; worst 0.026, 1.8 sd)
 *   Perlino Dun                         0.00  0.000742  forced 0.087 (4.2 sd; worst 0.028, 1.4 sd)
 *   Smoky Cream Dun                     0.00  0.000719  forced 0.062 (4.2 sd; worst 0.011, 0.7 sd)
 *   Seal Perlino Pearl                  0.00  0.000278  forced 0.087 (4.2 sd; worst 0.034, 1.6 sd)
 *   Wild Buckskin Pearl             0.000103  0.000243  forced 0.062 (4.2 sd; worst 0.025, 1.7 sd)
 *   Cremello Pearl                      0.00   0.00017  forced 0.1 (4.2 sd; worst 0.035, 1.5 sd)
 *   Cremello Dun                        0.00 0.0000842  forced 0.071 (4.2 sd; worst 0.038, 2.2 sd)
 *   Wild Perlino Pearl                  0.00 0.0000135  forced 0.062 (4.2 sd; worst 0.024, 1.6 sd)
 *
 * Two Pearls are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes
 * changing this test). Old contract: a new horse has at most one Pearl, two are for foals. New contract: a new horse
 * can have two, taken from the share of one copy, so the total of Pearl carriers stays. This replaces any line above
 * that says otherwise.
 *
 * Nine rows more for the table above: the colors of two Pearls without Cream. Share of founders (old, new), then the tolerance
 * worked out from the share; the five other seed sets were not run again, so no worst deviation is given:
 *   Bay Pearl                     0.00    0.0267  whole 0.0063 (4.2 sd); forced 0.045 (4.2 sd)
 *   Black Pearl                   0.00    0.0262  whole 0.0062 (4.2 sd); forced 0.045 (4.2 sd)
 *   Seal Pearl                    0.00     0.005  forced 0.045 (4.2 sd)
 *   Chestnut Pearl                0.00   0.00306  forced 0.051 (4.2 sd)
 *   Wild Bay Pearl                0.00  0.000244  forced 0.045 (4.2 sd)
 *   Bay Pearl Dun                 0.00  0.000136  forced 0.063 (4.2 sd)
 *   Black Pearl Dun               0.00  0.000132  forced 0.045 (4.2 sd)
 *   Seal Pearl Dun                0.00  0.000025  forced 0.045 (4.2 sd)
 *   Chestnut Pearl Dun            0.00  0.000015  forced 0.051 (4.2 sd)
 * In the table above, the forced stream was measured with at most one Pearl. A quarter of its horses have two now, so each
 * color there without Cream and Pearl has three quarters of its old forced share, and its forced tolerance is about 0.87 of
 * the one printed. The checks work out their own tolerances from the shares in warlanderCoatShares.mjs.
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './warlanderCoatShares.mjs';

describeBreedCoats({
  breed: 'Warlander',
  bead: 'Equoria-hea6s',
  discipline: 'Dressage',
  expected,
  streams: {
    whole: { rolls: 1200000, seeds: [20263121, 20263122] },
    forced: {
      rolls: 700000,
      seeds: [20263123, 20263124],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        Cr_Cream: { 'n/n': 0.34, 'n/Cr': 0.33, 'Cr/Cr': 0.33 },
        D_Dun: { 'nd2/nd2': 0.5, 'D/nd2': 0.5 },
        Prl_Pearl: { 'n/n': 0.5, 'n/prl': 0.25, 'prl/prl': 0.25 },
      },
    },
    // Plain seal browns only: two Pearls would make a Seal Pearl, which the forced stream checks.
    seal: {
      rolls: 1100000,
      seeds: [20263125, 20263126],
      forced: { ...sealLoci, Prl_Pearl: { 'n/n': 0.99, 'n/prl': 0.01 } },
    },
  },
});
describeAllowedCoats('Warlander', expected);
