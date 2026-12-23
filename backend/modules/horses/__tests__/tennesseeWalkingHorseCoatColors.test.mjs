/**
 * Tennessee Walking Horse coat colors (Equoria-a44iv). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): no Silver, W20 or frame, Splash White 1 on 5%, rabicano 6%. New contract: Silver Z/n,
 * W20/w and frame O/n at 0.005 each, about 1 horse in 200 (Q-DESK-681 A, Q-DESK-969 A); no Splash White 1
 * (Q-DESK-760: no pure-breed evidence). Rabicano stays at 6% until the owner answers Q-DESK-1091. Every other gene,
 * marking and shade table stays; the leopard complex stays out (Q-DESK-1014 C).
 * Markings, rabicano and foals are tested in breedBatchOneMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,050,000 rolls, the seed as it is;
 *   forced   600,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *            rest, gray off; Cream in thirds; true Dun, Roan, Champagne and Silver on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades   4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in tennesseeWalkingHorseCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary and
 * were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 229 sampled checks and none
 * failed: largest deviation 0.0812 points (A_Agouti A/a), largest in sd 3.14 (Classic Champagne).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream the
 * tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                             old %     new %  streams
 *   Bay                                   29.3      29.2  whole 0.049-0.14 (4.2 sd; worst 0.042, 2.7 sd); forced 0.0077-0.024 (4.2 sd; worst 0.0084, 2.2 sd)
 *   Chestnut                              21.0      21.0  whole 0.049-0.10 (4.2 sd; worst 0.033, 2.2 sd); forced 0.015-0.032 (4.2 sd; worst 0.0092, 2.1 sd)
 *   Black                                 14.7      14.6  whole 0.11 (4.2 sd; worst 0.031, 1.2 sd); forced 0.024 (4.2 sd; worst 0.0098, 1.7 sd)
 *   Seal Brown                            4.66      4.63  whole 0.036 (4.2 sd; worst 0.022, 2.6 sd); forced 0.014 (4.2 sd; worst 0.0072, 2.2 sd); seal 0.15 (4.2 sd; worst 0.054, 1.5 sd)
 *   Buckskin                              4.49      4.46  whole 0.027-0.058 (4.2 sd; worst 0.023, 2.6 sd); forced 0.011-0.023 (4.2 sd; worst 0.012, 3.0 sd)
 *   Palomino                              3.21      3.21  whole 0.016-0.043 (4.2 sd; worst 0.014, 2.1 sd); forced 0.012-0.033 (4.2 sd; worst 0.016, 2.2 sd)
 *   Bay Roan                              2.58      2.57  whole 0.065 (4.2 sd; worst 0.021, 1.4 sd); forced 0.094 (4.2 sd; worst 0.027, 1.2 sd)
 *   Smoky Black                           2.24      2.23  whole 0.061 (4.2 sd; worst 0.020, 1.4 sd); forced 0.034 (4.2 sd; worst 0.012, 1.5 sd)
 *   Red Roan                              1.83      1.83  whole 0.055 (4.2 sd; worst 0.038, 2.9 sd); forced 0.078 (4.2 sd; worst 0.031, 1.7 sd)
 *   Blue Roan                             1.48      1.47  whole 0.049 (4.2 sd; worst 0.027, 2.3 sd); forced 0.058 (4.2 sd; worst 0.027, 1.9 sd)
 *   Amber Champagne                      0.987     0.982  whole 0.040 (4.2 sd; worst 0.014, 1.4 sd); forced 0.059 (4.2 sd; worst 0.013, 0.9 sd)
 *   Seal Buckskin                        0.712     0.712  whole 0.017-0.030 (4.2 sd; worst 0.014, 2.0 sd); forced 0.024-0.041 (4.2 sd; worst 0.015, 1.5 sd)
 *   Gold Champagne                       0.705     0.705  whole 0.034 (4.2 sd; worst 0.015, 1.8 sd); forced 0.078 (4.2 sd; worst 0.042, 2.3 sd)
 *   Perlino                              0.690     0.687  whole 0.034 (4.2 sd; worst 0.017, 2.2 sd); forced 0.034 (4.2 sd; worst 0.018, 2.3 sd)
 *   Bay Dun                              0.604     0.601  whole 0.032 (4.2 sd; worst 0.018, 2.4 sd); forced 0.048 (4.2 sd; worst 0.030, 2.6 sd)
 *   Cremello                             0.536     0.536  whole 0.030 (4.2 sd; worst 0.021, 2.9 sd); forced 0.077 (4.2 sd; worst 0.021, 1.1 sd)
 *   Seal Brown Roan                      0.476     0.474  whole 0.028 (4.2 sd; worst 0.0085, 1.3 sd); forced 0.082 (4.2 sd; worst 0.028, 1.4 sd)
 *   Classic Champagne                    0.454     0.452  whole 0.027 (4.2 sd; worst 0.021, 3.1 sd); forced 0.034 (4.2 sd; worst 0.021, 2.6 sd)
 *   Red Dun                              0.428     0.428  whole 0.027 (4.2 sd; worst 0.011, 1.7 sd); forced 0.056 (4.2 sd; worst 0.010, 0.8 sd)
 *   Buckskin Roan                        0.393     0.391  whole 0.026 (4.2 sd; worst 0.014, 2.3 sd); forced 0.048 (4.2 sd; worst 0.027, 2.4 sd)
 *   Smoky Cream                          0.375     0.373  whole 0.025 (4.2 sd; worst 0.0097, 1.6 sd); forced 0.048 (4.2 sd; worst 0.016, 1.4 sd)
 *   Grulla                               0.299     0.298  whole 0.022 (4.2 sd; worst 0.0051, 1.0 sd); forced 0.034 (4.2 sd; worst 0.011, 1.3 sd)
 *   Palomino Roan                        0.279     0.279  whole 0.022 (4.2 sd; worst 0.0073, 1.4 sd); forced 0.055 (4.2 sd; worst 0.028, 2.1 sd)
 *   Wild Bay                             0.254     0.253  whole 0.021 (4.2 sd; worst 0.0057, 1.2 sd); forced 0.034 (4.2 sd; worst 0.0096, 1.2 sd)
 *   Sable Champagne                      0.157     0.156  whole 0.016 (4.2 sd; worst 0.0094, 2.4 sd); forced 0.048 (4.2 sd; worst 0.016, 1.4 sd)
 *   Amber Cream Champagne                0.151     0.150  whole 0.016 (4.2 sd; worst 0.0047, 1.2 sd); forced 0.058 (4.2 sd; worst 0.024, 1.8 sd)
 *   Silver Bay                            0.00     0.148  whole 0.016 (4.2 sd; worst 0.0095, 2.5 sd); forced 0.048 (4.2 sd; worst 0.013, 1.2 sd)
 *   Seal Perlino                         0.122     0.122  whole 0.014 (4.2 sd; worst 0.0050, 1.5 sd); forced 0.094 (4.2 sd; worst 0.025, 1.1 sd)
 *   Gold Cream Champagne                 0.108     0.108  whole 0.013 (4.2 sd; worst 0.0028, 0.9 sd); forced 0.077 (4.2 sd; worst 0.028, 1.5 sd)
 *   Seal Dun                            0.0950    0.0946  whole 0.013 (4.2 sd; worst 0.0037, 1.2 sd); forced 0.034 (4.2 sd; worst 0.018, 2.2 sd)
 *   Dunskin                             0.0923    0.0919  whole 0.012 (4.2 sd; worst 0.0049, 1.7 sd); forced 0.048 (4.2 sd; worst 0.030, 2.7 sd)
 *   Classic Cream Champagne             0.0754    0.0751  whole 0.011 (4.2 sd; worst 0.0042, 1.6 sd); forced 0.048 (4.2 sd; worst 0.012, 1.0 sd)
 *   Silver Black                          0.00    0.0734  whole 0.011 (4.2 sd; worst 0.0048, 1.8 sd); forced 0.034 (4.2 sd; worst 0.017, 2.1 sd)
 *   Dunalino                            0.0654    0.0654  whole 0.010 (4.2 sd; worst 0.0040, 1.6 sd); forced 0.055 (4.2 sd; worst 0.0096, 0.7 sd)
 *   Perlino Roan                        0.0605    0.0602  whole 0.010 (4.2 sd; worst 0.0025, 1.0 sd); forced 0.048 (4.2 sd; worst 0.018, 1.6 sd)
 *   Ivory Champagne                     0.0553    0.0551  whole 0.0096 (4.2 sd; worst 0.0063, 2.7 sd); forced 0.12 (4.2 sd; worst 0.024, 0.9 sd)
 *   Bay Dun Roan                        0.0525    0.0522  whole 0.0094 (4.2 sd; worst 0.0044, 2.0 sd); forced 0.048 (4.2 sd; worst 0.021, 1.8 sd)
 *   Smoky Grulla                        0.0458    0.0456  whole 0.0087 (4.2 sd; worst 0.0021, 1.0 sd); forced 0.034 (4.2 sd; worst 0.015, 1.9 sd)
 *   Classic Champagne Roan              0.0395    0.0393  whole 0.0081 (4.2 sd; worst 0.0020, 1.0 sd); forced 0.034 (4.2 sd; worst 0.011, 1.4 sd)
 *   Wild Buckskin                       0.0389    0.0387  whole 0.0081 (4.2 sd; worst 0.0038, 2.0 sd); forced 0.034 (4.2 sd; worst 0.0099, 1.2 sd)
 *   Red Dun Roan                        0.0372    0.0372  whole 0.0079 (4.2 sd; worst 0.0024, 1.3 sd); forced 0.056 (4.2 sd; worst 0.015, 1.2 sd)
 *   Grulla Roan                         0.0260    0.0259  whole 0.0066 (4.2 sd; worst 0.0024, 1.5 sd); forced 0.034 (4.2 sd; worst 0.010, 1.2 sd)
 *   Silver Seal                           0.00    0.0253  whole 0.0065 (4.2 sd; worst 0.0036, 2.3 sd); forced 0.048 (4.2 sd; worst 0.018, 1.6 sd)
 *   Sable Cream Champagne               0.0239    0.0238  whole 0.0063 (4.2 sd; worst 0.0038, 2.5 sd); forced 0.048 (4.2 sd; worst 0.017, 1.5 sd)
 *   Silver Buckskin                       0.00    0.0226  whole 0.0062 (4.2 sd; worst 0.0017, 1.1 sd); forced 0.048 (4.2 sd; worst 0.011, 1.0 sd)
 *   Amber Champagne Dun                 0.0203    0.0202  whole 0.0058 (4.2 sd; worst 0.0023, 1.6 sd); forced 0.068 (4.2 sd; worst 0.020, 1.3 sd)
 *   Perlino Dun                         0.0154    0.0154  whole 0.0051 (4.2 sd; worst 0.0014, 1.2 sd); forced 0.067 (4.2 sd; worst 0.024, 1.5 sd)
 *   Seal Brown Dunskin                  0.0145    0.0145  whole 0.0049 (4.2 sd; worst 0.0022, 1.9 sd); forced 0.048 (4.2 sd; worst 0.011, 1.0 sd)
 *   Gold Champagne Dun                  0.0144    0.0144  whole 0.0049 (4.2 sd; worst 0.0035, 3.0 sd); forced 0.078 (4.2 sd; worst 0.023, 1.2 sd)
 *   Silver Bay Roan                       0.00    0.0129  whole 0.0046 (4.2 sd; worst 0.0018, 1.6 sd); forced 0.048 (4.2 sd; worst 0.014, 1.3 sd)
 *   Silver Smoky Black                    0.00    0.0112  forced 0.034 (4.2 sd; worst 0.014, 1.8 sd)
 *   Cremello Dun                        0.0109    0.0109  forced 0.077 (4.2 sd; worst 0.020, 1.1 sd)
 *   Classic Champagne Dun               0.0101    0.0100  forced 0.048 (4.2 sd; worst 0.012, 1.0 sd)
 *   Wild Amber Champagne               0.00787   0.00783  forced 0.034 (4.2 sd; worst 0.0094, 1.2 sd)
 *   Smoky Cream Dun                    0.00766   0.00762  forced 0.048 (4.2 sd; worst 0.018, 1.6 sd)
 *   Silver Blue Roan                      0.00   0.00736  forced 0.048 (4.2 sd; worst 0.029, 2.6 sd)
 *   Wild Perlino                       0.00598   0.00595  forced 0.034 (4.2 sd; worst 0.0046, 0.6 sd)
 *   Silver Amber Champagne                0.00   0.00497  forced 0.068 (4.2 sd; worst 0.023, 1.4 sd)
 *   Silver Perlino                        0.00   0.00386  forced 0.094 (4.2 sd; worst 0.033, 1.5 sd)
 *   Silver Bay Dun                        0.00   0.00328  forced 0.068 (4.2 sd; worst 0.013, 0.8 sd)
 *   Sable Champagne Dun                0.00319   0.00318  forced 0.048 (4.2 sd; worst 0.013, 1.1 sd)
 *   Amber Cream Dun Champagne          0.00310   0.00309  forced 0.067 (4.2 sd; worst 0.012, 0.8 sd)
 *   Silver Classic Champagne              0.00   0.00247  forced 0.048 (4.2 sd; worst 0.031, 2.7 sd)
 *   Gold Cream Dun Champagne           0.00220   0.00220  forced 0.077 (4.2 sd; worst 0.057, 3.1 sd)
 *   Silver Smoky Cream                    0.00   0.00191  forced 0.067 (4.2 sd; worst 0.025, 1.6 sd)
 *   Silver Grulla                         0.00   0.00163  forced 0.048 (4.2 sd; worst 0.015, 1.3 sd)
 *   Classic Cream Dun Champagne        0.00154   0.00153  forced 0.048 (4.2 sd; worst 0.014, 1.2 sd)
 *   Wild Amber Cream Champagne         0.00120   0.00120  forced 0.034 (4.2 sd; worst 0.0061, 0.8 sd)
 *   Ivory Dun Champagne                0.00113   0.00112  forced 0.12 (4.2 sd; worst 0.078, 2.7 sd)
 *   Silver Sable Champagne                0.00  0.000783  forced 0.048 (4.2 sd; worst 0.018, 1.6 sd)
 *   Silver Amber Cream Champagne          0.00  0.000760  forced 0.067 (4.2 sd; worst 0.021, 1.3 sd)
 *   Silver Seal Brown Dun                 0.00  0.000516  forced 0.048 (4.2 sd; worst 0.021, 1.8 sd)
 *   Sable Cream Dun Champagne         0.000489  0.000486  forced 0.048 (4.2 sd; worst 0.016, 1.4 sd)
 *   Silver Dunskin                        0.00  0.000462  forced 0.048 (4.2 sd; worst 0.022, 1.9 sd)
 *   Silver Classic Cream Champagne        0.00  0.000377  forced 0.048 (4.2 sd; worst 0.013, 1.1 sd)
 *   Silver Dapple Grulla                  0.00  0.000249  forced 0.048 (4.2 sd; worst 0.024, 2.1 sd)
 *   Silver Ivory Champagne                0.00  0.000193  forced 0.094 (4.2 sd; worst 0.046, 2.0 sd)
 *   Silver Sable Cream Champagne          0.00  0.000120  forced 0.048 (4.2 sd; worst 0.026, 2.3 sd)
 *   Silver Amber Dun Champagne            0.00  0.000101  forced 0.068 (4.2 sd; worst 0.031, 1.9 sd)
 *   Silver Classic Dun Champagne          0.00 0.0000503  forced 0.048 (4.2 sd; worst 0.0052, 0.5 sd)
 *   Silver Sable Dun Champagne            0.00 0.0000160  forced 0.048 (4.2 sd; worst 0.027, 2.4 sd)
 *   Silver Amber Cream Dun Champagne      0.00 0.0000155  forced 0.067 (4.2 sd; worst 0.026, 1.6 sd)
 *   Silver Classic Cream Dun Champagne     0.00 0.00000770  forced 0.048 (4.2 sd; worst 0.012, 1.1 sd)
 *   Silver Ivory Dun Champagne            0.00 0.00000395  forced 0.094 (4.2 sd; worst 0.024, 1.1 sd)
 *   Silver Sable Cream Dun Champagne      0.00 0.00000244  forced 0.048 (4.2 sd; worst 0.014, 1.3 sd)
 */
import { describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './tennesseeWalkingHorseCoatShares.mjs';

describeBreedCoats({
  breed: 'Tennessee Walking Horse',
  bead: 'Equoria-a44iv',
  discipline: 'Gaited',
  expected,
  streams: {
    whole: { rolls: 1050000, seeds: [20262281, 20262282] },
    forced: {
      rolls: 600000,
      seeds: [20262283, 20262284],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        Cr_Cream: { 'n/n': 0.34, 'n/Cr': 0.33, 'Cr/Cr': 0.33 },
        D_Dun: { 'nd2/nd2': 0.5, 'D/nd1': 0.5 },
        Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
        Ch_Champagne: { 'n/n': 0.5, 'Ch/n': 0.5 },
        Z_Silver: { 'n/n': 0.5, 'Z/n': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20262285, 20262286], forced: sealLoci },
  },
});
