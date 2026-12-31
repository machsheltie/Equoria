/**
 * Racking coat colors (Equoria-swxqo). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): no Champagne, Splash White 1 on 4%, rabicano 6%. New contract: Champagne Ch/n at
 * 0.005, about 1 horse in 200 (Q-DESK-681 A: in the breed's rule book, with a known registered horse); no Splash White 1 and
 * no rabicano (Q-DESK-760: no pure-breed evidence). Every other gene, marking and shade table stays.
 * Markings, rabicano and foals are tested in breedBatchOneMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,050,000 rolls, the seed as it is;
 *   forced   600,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *            rest, gray off; Cream, true Dun, Roan and Champagne on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades   4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in rackingCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary and
 * were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 165 sampled checks and none
 * failed: largest deviation 0.1230 points (A_Agouti A/a), largest in sd 2.96 (A_Agouti A+/A).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream the
 * tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                             old %     new %  streams
 *   Bay                                   34.7      34.5  whole 0.053-0.15 (4.1 sd; worst 0.037, 1.7 sd); forced 0.013-0.041 (4.2 sd; worst 0.013, 1.9 sd)
 *   Chestnut                              23.1      23.0  whole 0.052-0.11 (4.2 sd; worst 0.044, 2.6 sd); forced 0.018-0.038 (4.2 sd; worst 0.019, 2.3 sd)
 *   Black                                 13.5      13.4  whole 0.10 (4.2 sd; worst 0.029, 1.2 sd); forced 0.041 (4.2 sd; worst 0.022, 2.2 sd)
 *   Seal Brown                            5.50      5.48  whole 0.039 (4.2 sd; worst 0.022, 2.4 sd); forced 0.024 (4.2 sd; worst 0.013, 2.2 sd); seal 0.15 (4.2 sd; worst 0.077, 2.2 sd)
 *   Buckskin                              3.85      3.83  whole 0.025-0.053 (4.2 sd; worst 0.015, 2.3 sd); forced 0.019-0.039 (4.2 sd; worst 0.022, 2.4 sd)
 *   Palomino                              2.57      2.56  whole 0.015-0.039 (4.2 sd; worst 0.023, 2.9 sd); forced 0.015-0.040 (4.2 sd; worst 0.016, 2.6 sd)
 *   Bay Roan                              1.84      1.84  whole 0.055 (4.2 sd; worst 0.013, 1.0 sd); forced 0.11 (4.2 sd; worst 0.047, 1.7 sd)
 *   Smoky Black                           1.50      1.49  whole 0.050 (4.2 sd; worst 0.011, 0.9 sd); forced 0.058 (4.2 sd; worst 0.014, 1.0 sd)
 *   Red Roan                              1.22      1.21  whole 0.045 (4.2 sd; worst 0.016, 1.5 sd); forced 0.094 (4.2 sd; worst 0.030, 1.3 sd)
 *   Blue Roan                            0.791     0.787  whole 0.036 (4.2 sd; worst 0.016, 1.9 sd); forced 0.10 (4.2 sd; worst 0.027, 1.1 sd)
 *   Bay Dun                              0.714     0.710  whole 0.034 (4.2 sd; worst 0.013, 1.6 sd); forced 0.082 (4.2 sd; worst 0.029, 1.5 sd)
 *   Seal Buckskin                        0.612     0.608  whole 0.016-0.028 (4.2 sd; worst 0.0093, 1.8 sd); forced 0.029-0.051 (4.2 sd; worst 0.012, 1.0 sd)
 *   Red Dun                              0.472     0.470  whole 0.028 (4.2 sd; worst 0.010, 1.5 sd); forced 0.067 (4.2 sd; worst 0.035, 2.2 sd)
 *   Seal Brown Roan                      0.328     0.327  whole 0.023 (4.2 sd; worst 0.015, 2.7 sd); forced 0.11 (4.2 sd; worst 0.041, 1.5 sd)
 *   Wild Bay                             0.297     0.295  whole 0.022 (4.2 sd; worst 0.0086, 1.6 sd); forced 0.058 (4.2 sd; worst 0.014, 1.0 sd)
 *   Grulla                               0.275     0.274  whole 0.021 (4.2 sd; worst 0.0076, 1.5 sd); forced 0.058 (4.2 sd; worst 0.018, 1.3 sd)
 *   Buckskin Roan                        0.204     0.203  whole 0.018 (4.2 sd; worst 0.0045, 1.0 sd); forced 0.082 (4.2 sd; worst 0.022, 1.1 sd)
 *   Amber Champagne                       0.00     0.183  whole 0.017 (4.2 sd; worst 0.0064, 1.5 sd); forced 0.10 (4.2 sd; worst 0.057, 2.4 sd)
 *   Palomino Roan                        0.135     0.135  whole 0.015 (4.2 sd; worst 0.0030, 0.8 sd); forced 0.067 (4.2 sd; worst 0.029, 1.8 sd)
 *   Gold Champagne                        0.00     0.122  whole 0.014 (4.2 sd; worst 0.0087, 2.5 sd); forced 0.094 (4.2 sd; worst 0.017, 0.8 sd)
 *   Seal Dun                             0.112     0.112  whole 0.014 (4.2 sd; worst 0.0054, 1.7 sd); forced 0.058 (4.2 sd; worst 0.024, 1.7 sd)
 *   Dunskin                             0.0793    0.0789  whole 0.012 (4.2 sd; worst 0.0019, 0.7 sd); forced 0.082 (4.2 sd; worst 0.014, 0.7 sd)
 *   Classic Champagne                     0.00    0.0675  whole 0.011 (4.2 sd; worst 0.0035, 1.4 sd); forced 0.058 (4.2 sd; worst 0.018, 1.3 sd)
 *   Dunalino                            0.0524    0.0522  whole 0.0094 (4.2 sd; worst 0.0029, 1.3 sd); forced 0.067 (4.2 sd; worst 0.024, 1.5 sd)
 *   Bay Dun Roan                        0.0376    0.0374  whole 0.0079 (4.2 sd; worst 0.0027, 1.4 sd); forced 0.082 (4.2 sd; worst 0.018, 0.9 sd)
 *   Wild Buckskin                       0.0330    0.0328  whole 0.0074 (4.2 sd; worst 0.0011, 0.6 sd); forced 0.058 (4.2 sd; worst 0.0065, 0.5 sd)
 *   Smoky Grulla                        0.0306    0.0304  whole 0.0071 (4.2 sd; worst 0.0012, 0.7 sd); forced 0.058 (4.2 sd; worst 0.024, 1.8 sd)
 *   Sable Champagne                       0.00    0.0290  whole 0.0070 (4.2 sd; worst 0.0028, 1.7 sd); forced 0.082 (4.2 sd; worst 0.031, 1.6 sd)
 *   Red Dun Roan                        0.0248    0.0247  whole 0.0064 (4.2 sd; worst 0.0028, 1.8 sd); forced 0.067 (4.2 sd; worst 0.029, 1.8 sd)
 *   Amber Cream Champagne                 0.00    0.0203  whole 0.0058 (4.2 sd; worst 0.0025, 1.8 sd); forced 0.10 (4.2 sd; worst 0.026, 1.1 sd)
 *   Grulla Roan                         0.0145    0.0144  whole 0.0049 (4.2 sd; worst 0.0013, 1.1 sd); forced 0.058 (4.2 sd; worst 0.023, 1.6 sd)
 *   Gold Cream Champagne                  0.00    0.0135  whole 0.0048 (4.2 sd; worst 0.0017, 1.5 sd); forced 0.094 (4.2 sd; worst 0.019, 0.9 sd)
 *   Seal Brown Dunskin                  0.0125    0.0124  whole 0.0046 (4.2 sd; worst 0.0011, 1.0 sd); forced 0.058 (4.2 sd; worst 0.016, 1.2 sd)
 *   Classic Cream Champagne               0.00   0.00789  forced 0.082 (4.2 sd; worst 0.016, 0.8 sd)
 *   Amber Champagne Dun                   0.00   0.00376  forced 0.11 (4.2 sd; worst 0.039, 1.4 sd)
 *   Classic Champagne Roan                0.00   0.00355  forced 0.058 (4.2 sd; worst 0.026, 1.9 sd)
 *   Sable Cream Champagne                 0.00   0.00322  forced 0.082 (4.2 sd; worst 0.039, 2.0 sd)
 *   Gold Champagne Dun                    0.00   0.00248  forced 0.094 (4.2 sd; worst 0.018, 0.8 sd)
 *   Wild Amber Champagne                  0.00   0.00148  forced 0.058 (4.2 sd; worst 0.027, 2.0 sd)
 *   Classic Champagne Dun                 0.00   0.00145  forced 0.082 (4.2 sd; worst 0.037, 1.9 sd)
 *   Sable Champagne Dun                   0.00  0.000591  forced 0.082 (4.2 sd; worst 0.031, 1.6 sd)
 *   Amber Cream Dun Champagne             0.00  0.000417  forced 0.11 (4.2 sd; worst 0.016, 0.6 sd)
 *   Gold Cream Dun Champagne              0.00  0.000276  forced 0.094 (4.2 sd; worst 0.039, 1.8 sd)
 *   Wild Amber Cream Champagne            0.00  0.000165  forced 0.058 (4.2 sd; worst 0.023, 1.7 sd)
 *   Classic Cream Dun Champagne           0.00  0.000161  forced 0.082 (4.2 sd; worst 0.022, 1.1 sd)
 *   Sable Cream Dun Champagne             0.00 0.0000657  forced 0.082 (4.2 sd; worst 0.027, 1.4 sd)
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays; every name of two Creams is rolled in the forced
 * stream, where one Cream is on a quarter and two are on a quarter.
 * The coverage table above was measured before this; the suite itself checks every tolerance against 4 sampling deviations.
 * This replaces any line above that says otherwise.
 */
import { describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './rackingCoatShares.mjs';

describeBreedCoats({
  breed: 'Racking',
  bead: 'Equoria-swxqo',
  discipline: 'Gaited',
  expected,
  streams: {
    whole: { rolls: 1050000, seeds: [20262271, 20262272] },
    forced: {
      rolls: 600000,
      seeds: [20262273, 20262274],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        Cr_Cream: { 'n/n': 0.5, 'n/Cr': 0.25, 'Cr/Cr': 0.25 },
        D_Dun: { 'nd2/nd2': 0.5, 'D/nd1': 0.5 },
        Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
        Ch_Champagne: { 'n/n': 0.5, 'Ch/n': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20262275, 20262276], forced: sealLoci },
  },
});
