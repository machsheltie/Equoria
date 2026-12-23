/**
 * Rocky Mountain coat colors (Equoria-tdkbo). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): Silver 45 in 100, Cream n/Cr only, no true Dun, no Champagne, no W20, rabicano
 * 5%. New contract: Silver 50, one small step up (Q-DESK-682 B); double cream Cr/Cr, Dun D/nd2, Champagne Ch/n and
 * W20/w each at 0.005, about 1 horse in 200 (Q-DESK-681 A, 969 A: lab-typed horses of the breed carry them), with 54
 * new shade tables; no rabicano (Q-DESK-760). Every other gene, marking and shade table stays.
 * Markings, rabicano and foals are tested in breedBatchThreeMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,300,000 rolls, the seed as it is;
 *   forced 700,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *          rest, gray off; no Cream, one copy and two copies on a third each; true Dun, Silver, Champagne and Roan on
 *          half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in rockyMountainCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for
 * a coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 219 sampled
 * checks and none failed: largest deviation 0.0807 points (Silver Black), largest in sd 3.85 (Golden Chestnut).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                              old %     new %  streams
 *   Silver Bay                          18.7      20.5  whole 0.15 (4.2 sd; worst 0.033, 0.9 sd); forced 0.045 (4.2 sd; worst 0.021, 2.0 sd)
 *   Bay                                 22.7      20.3  whole 0.037-0.11 (4.2 sd; worst 0.038, 1.7 sd); forced 0.0071-0.022 (4.2 sd; worst 0.0064, 1.6 sd)
 *   Chestnut                            17.3        17  whole 0.04-0.084 (4.2 sd; worst 0.066, 3.8 sd); forced 0.014-0.029 (4.2 sd; worst 0.013, 1.9 sd)
 *   Black                               11.4      10.2  whole 0.081 (4.2 sd; worst 0.032, 1.7 sd); forced 0.022 (4.2 sd; worst 0.01, 1.9 sd)
 *   Silver Black                        9.35      10.2  whole 0.11 (4.2 sd; worst 0.081, 3.0 sd); forced 0.032 (4.2 sd; worst 0.017, 2.3 sd)
 *   Silver Seal                         3.21      3.51  whole 0.068 (4.2 sd; worst 0.026, 1.6 sd); forced 0.045 (4.2 sd; worst 0.024, 2.2 sd)
 *   Seal Brown                          3.81      3.41  whole 0.028 (4.2 sd; worst 0.018, 2.8 sd); forced 0.013 (4.2 sd; worst 0.0061, 2.0 sd); seal 0.15 (4.2 sd; worst 0.054, 1.5 sd)
 *   GREY                                   3         3  whole 0.063 (4.2 sd; worst 0.025, 1.7 sd)
 *   Silver Buckskin                     1.63      1.79  whole 0.049 (4.2 sd; worst 0.017, 1.5 sd); forced 0.044 (4.2 sd; worst 0.017, 1.6 sd)
 *   Buckskin                            1.97      1.77  whole 0.015-0.033 (4.2 sd; worst 0.015, 2.4 sd); forced 0.0099-0.021 (4.2 sd; worst 0.0079, 2.0 sd)
 *   Palomino                            1.51      1.49  whole 0.01-0.027 (4.2 sd; worst 0.016, 2.5 sd); forced 0.011-0.03 (4.2 sd; worst 0.012, 2.0 sd)
 *   Silver Smoky Black                 0.813     0.894  whole 0.035 (4.2 sd; worst 0.0086, 1.0 sd); forced 0.031 (4.2 sd; worst 0.0059, 0.8 sd)
 *   Smoky Black                        0.994     0.894  whole 0.035 (4.2 sd; worst 0.013, 1.5 sd); forced 0.031 (4.2 sd; worst 0.0086, 1.2 sd)
 *   Bay Roan                           0.757     0.689  whole 0.03 (4.2 sd; worst 0.0092, 1.3 sd); forced 0.087 (4.2 sd; worst 0.043, 2.1 sd)
 *   Silver Bay Roan                    0.578     0.633  whole 0.029 (4.2 sd; worst 0.0086, 1.2 sd); forced 0.045 (4.2 sd; worst 0.012, 1.1 sd)
 *   Seal Buckskin                      0.602     0.596  whole 0.014-0.025 (4.2 sd; worst 0.0087, 1.5 sd); forced 0.022-0.038 (4.2 sd; worst 0.017, 2.3 sd)
 *   Red Roan                           0.535     0.527  whole 0.027 (4.2 sd; worst 0.015, 2.4 sd); forced 0.072 (4.2 sd; worst 0.016, 0.9 sd)
 *   Blue Roan                          0.384     0.344  whole 0.022 (4.2 sd; worst 0.0059, 1.1 sd); forced 0.054 (4.2 sd; worst 0.04, 3.1 sd)
 *   Silver Blue Roan                   0.314     0.344  whole 0.022 (4.2 sd; worst 0.0052, 1.0 sd); forced 0.044 (4.2 sd; worst 0.013, 1.2 sd)
 *   Wild Bay                           0.198     0.177  whole 0.015 (4.2 sd; worst 0.0041, 1.1 sd); forced 0.032 (4.2 sd; worst 0.011, 1.5 sd)
 *   Seal Brown Roan                    0.136     0.125  whole 0.013 (4.2 sd; worst 0.0055, 1.8 sd); forced 0.076 (4.2 sd; worst 0.049, 2.7 sd)
 *   Silver Perlino                      0.00     0.116  whole 0.013 (4.2 sd; worst 0.0047, 1.6 sd); forced 0.087 (4.2 sd; worst 0.035, 1.7 sd)
 *   Perlino                             0.00     0.111  whole 0.012 (4.2 sd; worst 0.007, 2.4 sd); forced 0.031 (4.2 sd; worst 0.0084, 1.1 sd)
 *   Silver Amber Champagne              0.00     0.106  whole 0.012 (4.2 sd; worst 0.0043, 1.5 sd); forced 0.063 (4.2 sd; worst 0.015, 1.0 sd)
 *   Silver Bay Dun                      0.00     0.106  whole 0.012 (4.2 sd; worst 0.0068, 2.4 sd); forced 0.063 (4.2 sd; worst 0.034, 2.3 sd)
 *   Amber Champagne                     0.00     0.105  whole 0.012 (4.2 sd; worst 0.0033, 1.2 sd); forced 0.055 (4.2 sd; worst 0.013, 1.0 sd)
 *   Bay Dun                             0.00     0.103  whole 0.012 (4.2 sd; worst 0.0051, 1.8 sd); forced 0.045 (4.2 sd; worst 0.018, 1.7 sd)
 *   Cremello                            0.00     0.096  whole 0.011 (4.2 sd; worst 0.0036, 1.3 sd); forced 0.071 (4.2 sd; worst 0.029, 1.7 sd)
 *   Gold Champagne                      0.00    0.0883  whole 0.011 (4.2 sd; worst 0.0042, 1.6 sd); forced 0.072 (4.2 sd; worst 0.043, 2.5 sd)
 *   Red Dun                             0.00    0.0857  whole 0.011 (4.2 sd; worst 0.0023, 0.9 sd); forced 0.051 (4.2 sd; worst 0.02, 1.6 sd)
 *   Silver Smoky Cream                  0.00    0.0579  whole 0.0089 (4.2 sd; worst 0.006, 2.9 sd); forced 0.062 (4.2 sd; worst 0.023, 1.5 sd)
 *   Smoky Cream                         0.00    0.0576  whole 0.0088 (4.2 sd; worst 0.0022, 1.0 sd); forced 0.044 (4.2 sd; worst 0.01, 1.0 sd)
 *   Buckskin Roan                     0.0615    0.0553  whole 0.0087 (4.2 sd; worst 0.0024, 1.2 sd); forced 0.044 (4.2 sd; worst 0.033, 3.1 sd)
 *   Silver Classic Champagne            0.00     0.053  whole 0.0085 (4.2 sd; worst 0.0035, 1.7 sd); forced 0.045 (4.2 sd; worst 0.0087, 0.8 sd)
 *   Silver Grulla                       0.00     0.053  whole 0.0085 (4.2 sd; worst 0.0026, 1.3 sd); forced 0.045 (4.2 sd; worst 0.014, 1.3 sd)
 *   Classic Champagne                   0.00    0.0514  whole 0.0083 (4.2 sd; worst 0.0023, 1.2 sd); forced 0.032 (4.2 sd; worst 0.013, 1.7 sd)
 *   Grulla                              0.00    0.0514  whole 0.0083 (4.2 sd; worst 0.0032, 1.6 sd); forced 0.032 (4.2 sd; worst 0.014, 1.9 sd)
 *   Palomino Roan                     0.0466    0.0461  whole 0.0079 (4.2 sd; worst 0.004, 2.1 sd); forced 0.051 (4.2 sd; worst 0.033, 2.8 sd)
 *   Seal Perlino                        0.00    0.0386  whole 0.0072 (4.2 sd; worst 0.0033, 1.9 sd); forced 0.087 (4.2 sd; worst 0.038, 1.8 sd)
 *   Sable Champagne                     0.00    0.0177  whole 0.0049 (4.2 sd; worst 0.0029, 2.5 sd); forced 0.045 (4.2 sd; worst 0.011, 1.1 sd)
 *   Silver Sable Champagne              0.00    0.0177  whole 0.0049 (4.2 sd; worst 0.0017, 1.5 sd); forced 0.045 (4.2 sd; worst 0.011, 1.0 sd)
 *   Silver Seal Brown Dun               0.00    0.0177  whole 0.0049 (4.2 sd; worst 0.0026, 2.2 sd); forced 0.045 (4.2 sd; worst 0.018, 1.7 sd)
 *   Seal Dun                            0.00    0.0171  whole 0.0048 (4.2 sd; worst 0.0016, 1.4 sd); forced 0.032 (4.2 sd; worst 0.0086, 1.1 sd)
 *   Wild Buckskin                     0.0172    0.0155  whole 0.0046 (4.2 sd; worst 0.0012, 1.1 sd); forced 0.031 (4.2 sd; worst 0.01, 1.4 sd)
 *   Silver Amber Cream Champagne        0.00   0.00927  whole 0.0035 (4.2 sd; worst 0.001, 1.2 sd); forced 0.062 (4.2 sd; worst 0.033, 2.2 sd)
 *   Amber Cream Champagne               0.00   0.00919  whole 0.0035 (4.2 sd; worst 0.0018, 2.1 sd); forced 0.054 (4.2 sd; worst 0.013, 1.0 sd)
 *   Dunskin                             0.00   0.00899  whole 0.0035 (4.2 sd; worst 0.0013, 1.6 sd); forced 0.044 (4.2 sd; worst 0.011, 1.1 sd)
 *   Silver Dunskin                      0.00   0.00899  whole 0.0035 (4.2 sd; worst 0.0014, 1.7 sd); forced 0.044 (4.2 sd; worst 0.023, 2.2 sd)
 *   Gold Cream Champagne                0.00   0.00772  whole 0.0032 (4.2 sd; worst 0.0011, 1.4 sd); forced 0.071 (4.2 sd; worst 0.012, 0.7 sd)
 *   Dunalino                            0.00   0.00749  whole 0.0032 (4.2 sd; worst 0.00097, 1.3 sd); forced 0.051 (4.2 sd; worst 0.015, 1.2 sd)
 *   Silver Dapple Grulla                0.00   0.00463  forced 0.044 (4.2 sd; worst 0.018, 1.7 sd)
 *   Classic Cream Champagne             0.00   0.00463  forced 0.044 (4.2 sd; worst 0.019, 1.8 sd)
 *   Silver Classic Cream Champagne      0.00   0.00463  forced 0.044 (4.2 sd; worst 0.009, 0.9 sd)
 *   Smoky Grulla                        0.00   0.00449  forced 0.031 (4.2 sd; worst 0.012, 1.6 sd)
 *   Perlino Roan                        0.00   0.00346  forced 0.044 (4.2 sd; worst 0.031, 2.9 sd)
 *   Bay Dun Roan                        0.00   0.00318  forced 0.045 (4.2 sd; worst 0.019, 1.8 sd)
 *   Seal Brown Dunskin                  0.00     0.003  forced 0.044 (4.2 sd; worst 0.021, 2.0 sd)
 *   Red Dun Roan                        0.00   0.00265  forced 0.051 (4.2 sd; worst 0.032, 2.7 sd)
 *   Classic Champagne Roan              0.00   0.00159  forced 0.032 (4.2 sd; worst 0.014, 1.8 sd)
 *   Grulla Roan                         0.00   0.00159  forced 0.032 (4.2 sd; worst 0.012, 1.6 sd)
 *   Sable Cream Champagne               0.00   0.00154  forced 0.044 (4.2 sd; worst 0.011, 1.0 sd)
 *   Silver Sable Cream Champagne        0.00   0.00154  forced 0.044 (4.2 sd; worst 0.016, 1.6 sd)
 *   Ivory Champagne                     0.00   0.00145  forced 0.11 (4.2 sd; worst 0.026, 1.0 sd)
 *   Wild Perlino                        0.00  0.000969  forced 0.031 (4.2 sd; worst 0.011, 1.4 sd)
 *   Silver Ivory Champagne              0.00  0.000965  forced 0.087 (4.2 sd; worst 0.019, 0.9 sd)
 *   Wild Amber Champagne                0.00  0.000891  forced 0.032 (4.2 sd; worst 0.01, 1.3 sd)
 *   Perlino Dun                         0.00  0.000579  forced 0.062 (4.2 sd; worst 0.021, 1.4 sd)
 *   Amber Champagne Dun                 0.00  0.000533  forced 0.063 (4.2 sd; worst 0.019, 1.3 sd)
 *   Silver Amber Dun Champagne          0.00  0.000533  forced 0.063 (4.2 sd; worst 0.026, 1.8 sd)
 *   Cremello Dun                        0.00  0.000483  forced 0.071 (4.2 sd; worst 0.028, 1.7 sd)
 *   Gold Champagne Dun                  0.00  0.000444  forced 0.072 (4.2 sd; worst 0.02, 1.2 sd)
 *   Smoky Cream Dun                     0.00   0.00029  forced 0.044 (4.2 sd; worst 0.022, 2.1 sd)
 *   Classic Champagne Dun               0.00  0.000266  forced 0.045 (4.2 sd; worst 0.009, 0.8 sd)
 *   Silver Classic Dun Champagne        0.00  0.000266  forced 0.045 (4.2 sd; worst 0.017, 1.6 sd)
 *   Sable Champagne Dun                 0.00 0.0000888  forced 0.045 (4.2 sd; worst 0.013, 1.2 sd)
 *   Silver Sable Dun Champagne          0.00 0.0000888  forced 0.045 (4.2 sd; worst 0.008, 0.8 sd)
 *   Wild Amber Cream Champagne          0.00 0.0000779  forced 0.031 (4.2 sd; worst 0.014, 1.8 sd)
 *   Amber Cream Dun Champagne           0.00 0.0000466  forced 0.062 (4.2 sd; worst 0.026, 1.8 sd)
 *   Silver Amber Cream Dun Champagne     0.00 0.0000466  forced 0.062 (4.2 sd; worst 0.022, 1.5 sd)
 *   Gold Cream Dun Champagne            0.00 0.0000388  forced 0.071 (4.2 sd; worst 0.027, 1.6 sd)
 *   Classic Cream Dun Champagne         0.00 0.0000233  forced 0.044 (4.2 sd; worst 0.016, 1.6 sd)
 *   Silver Classic Cream Dun Champagne     0.00 0.0000233  forced 0.044 (4.2 sd; worst 0.0081, 0.8 sd)
 *   Sable Cream Dun Champagne           0.00 0.00000776  forced 0.044 (4.2 sd; worst 0.0057, 0.5 sd)
 *   Silver Sable Cream Dun Champagne     0.00 0.00000776  forced 0.044 (4.2 sd; worst 0.03, 2.9 sd)
 *   Ivory Dun Champagne                 0.00 0.00000727  forced 0.11 (4.2 sd; worst 0.023, 0.9 sd)
 *   Silver Ivory Dun Champagne          0.00 0.00000485  forced 0.087 (4.2 sd; worst 0.02, 1.0 sd)
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './rockyMountainCoatShares.mjs';

describeBreedCoats({
  breed: 'Rocky Mountain',
  bead: 'Equoria-tdkbo',
  discipline: 'Gaited',
  expected,
  streams: {
    whole: { rolls: 1300000, seeds: [20263101, 20263102] },
    forced: {
      rolls: 700000,
      seeds: [20263103, 20263104],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        Cr_Cream: { 'n/n': 0.34, 'n/Cr': 0.33, 'Cr/Cr': 0.33 },
        D_Dun: { 'nd2/nd2': 0.5, 'D/nd2': 0.5 },
        Z_Silver: { 'n/n': 0.5, 'Z/n': 0.5 },
        Ch_Champagne: { 'n/n': 0.5, 'Ch/n': 0.5 },
        Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263105, 20263106], forced: sealLoci },
  },
});
describeAllowedCoats('Rocky Mountain', expected);
