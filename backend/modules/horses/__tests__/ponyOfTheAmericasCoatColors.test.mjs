/**
 * Pony Of The Americas coat colors (Equoria-xs9v1). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): no Silver, no W20, rabicano 5%. New contract: Silver Z/n and W20/w at 0.005 each,
 * about 1 pony in 200 (Q-DESK-969 A: a lab study typed both in the breed; a count proves a gene, never its rate); rabicano
 * 0 (Q-DESK-760: the breed's rule book names no such pattern). Every other gene, marking and shade table stays. The leopard
 * complex hides Silver on most of its carriers. Sabino 1 and Splash White 1 are left out until the owner answers.
 * Markings, rabicano and foals are tested in breedBatchOneMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,400,000 rolls, the seed as it is;
 *   forced   600,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *            rest, gray and the leopard complex off; Cream, true Dun and Silver on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades   4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in ponyOfTheAmericasCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary and
 * were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 142 sampled checks and none
 * failed: largest deviation 0.1093 points (PATN1_Pattern1 patn1/patn1), largest in sd 3.26 (Smoky Grulla).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream the
 * tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                             old %     new %  streams
 *   Snowcap                               14.7      14.6  whole 0.14 (4.2 sd; worst 0.048, 1.4 sd)
 *   Fewspot Leopard                       10.1      10.1  whole 0.12 (4.2 sd; worst 0.030, 1.0 sd)
 *   Varnish Roan                          9.09      9.10  whole 0.12 (4.2 sd; worst 0.036, 1.3 sd)
 *   Moderate Frost Roan Varnish           9.03      9.02  whole 0.12 (4.2 sd; worst 0.049, 1.8 sd)
 *   Blanket                               8.57      8.53  whole 0.11 (4.2 sd; worst 0.034, 1.3 sd)
 *   Moderate Snowflake Leopard            8.25      8.23  whole 0.11 (4.2 sd; worst 0.038, 1.4 sd)
 *   Light Frost Roan Varnish              5.75      5.78  whole 0.096 (4.2 sd; worst 0.048, 2.1 sd)
 *   Heavy Snowflake Leopard               5.37      5.37  whole 0.092 (4.2 sd; worst 0.028, 1.3 sd)
 *   Leopard                               5.00      4.99  whole 0.089 (4.2 sd; worst 0.043, 2.0 sd)
 *   Light Snowflake Leopard               4.65      4.66  whole 0.086 (4.2 sd; worst 0.031, 1.5 sd)
 *   Heavy Frost Roan Varnish              4.15      4.18  whole 0.082 (4.2 sd; worst 0.029, 1.5 sd)
 *   Bay                                   3.27      3.26  whole 0.017-0.051 (4.2 sd; worst 0.015, 1.9 sd); forced 0.019-0.058 (4.2 sd; worst 0.037, 2.7 sd)
 *   Chestnut                              2.36      2.36  whole 0.017-0.035 (4.2 sd; worst 0.011, 2.1 sd); forced 0.036-0.076 (4.2 sd; worst 0.028, 2.6 sd)
 *   Black                                 1.65      1.64  whole 0.037 (4.2 sd; worst 0.011, 1.2 sd); forced 0.058 (4.2 sd; worst 0.029, 2.1 sd)
 *   Seal Brown                           0.550     0.547  whole 0.012 (4.2 sd; worst 0.0072, 2.4 sd); forced 0.034 (4.2 sd; worst 0.017, 2.1 sd); seal 0.15 (4.2 sd; worst 0.073, 2.0 sd)
 *   Buckskin                             0.446     0.444  whole 0.0086-0.018 (4.2 sd; worst 0.0056, 1.9 sd); forced 0.026-0.055 (4.2 sd; worst 0.025, 2.1 sd)
 *   Palomino                             0.321     0.321  whole 0.0052-0.014 (4.2 sd; worst 0.0049, 2.5 sd); forced 0.030-0.079 (4.2 sd; worst 0.034, 2.1 sd)
 *   Smoky Black                          0.225     0.224  whole 0.019 (4.2 sd; worst 0.0048, 1.0 sd); forced 0.082 (4.2 sd; worst 0.041, 2.1 sd)
 *   Bay Dun                              0.174     0.173  whole 0.017 (4.2 sd; worst 0.0085, 2.1 sd); forced 0.11 (4.2 sd; worst 0.034, 1.2 sd)
 *   Red Dun                              0.124     0.124  whole 0.014 (4.2 sd; worst 0.0034, 1.0 sd); forced 0.13 (4.2 sd; worst 0.041, 1.3 sd)
 *   Grulla                              0.0869    0.0864  whole 0.012 (4.2 sd; worst 0.0067, 2.3 sd); forced 0.082 (4.2 sd; worst 0.034, 1.8 sd)
 *   Seal Buckskin                       0.0750    0.0750  whole 0.0056-0.0097 (4.2 sd; worst 0.0036, 2.7 sd); forced 0.058-0.10 (4.2 sd; worst 0.033, 1.9 sd)
 *   Seal Dun                            0.0290    0.0288  whole 0.0070 (4.2 sd; worst 0.0034, 2.0 sd); forced 0.082 (4.2 sd; worst 0.023, 1.2 sd)
 *   Wild Bay                            0.0286    0.0285  whole 0.0069 (4.2 sd; worst 0.0022, 1.3 sd); forced 0.082 (4.2 sd; worst 0.035, 1.8 sd)
 *   Dunskin                             0.0237    0.0236  whole 0.0063 (4.2 sd; worst 0.0034, 2.3 sd); forced 0.11 (4.2 sd; worst 0.037, 1.3 sd)
 *   Dunalino                            0.0169    0.0169  whole 0.0053 (4.2 sd; worst 0.0027, 2.2 sd); forced 0.13 (4.2 sd; worst 0.036, 1.1 sd)
 *   Silver Bay                            0.00    0.0165  whole 0.0053 (4.2 sd; worst 0.0015, 1.2 sd); forced 0.11 (4.2 sd; worst 0.046, 1.7 sd)
 *   Smoky Grulla                        0.0118    0.0118  forced 0.082 (4.2 sd; worst 0.064, 3.3 sd)
 *   Silver Black                          0.00   0.00825  forced 0.082 (4.2 sd; worst 0.016, 0.8 sd)
 *   Seal Brown Dunskin                 0.00395   0.00395  forced 0.11 (4.2 sd; worst 0.047, 1.7 sd)
 *   Wild Buckskin                      0.00390   0.00388  forced 0.082 (4.2 sd; worst 0.040, 2.1 sd)
 *   Silver Seal                           0.00   0.00275  forced 0.082 (4.2 sd; worst 0.020, 1.0 sd)
 *   Silver Buckskin                       0.00   0.00225  forced 0.11 (4.2 sd; worst 0.032, 1.2 sd)
 *   Silver Smoky Black                    0.00   0.00113  forced 0.082 (4.2 sd; worst 0.033, 1.7 sd)
 *   Silver Bay Dun                        0.00  0.000869  forced 0.11 (4.2 sd; worst 0.026, 1.0 sd)
 *   Silver Grulla                         0.00  0.000434  forced 0.082 (4.2 sd; worst 0.012, 0.6 sd)
 *   Silver Seal Brown Dun                 0.00  0.000145  forced 0.082 (4.2 sd; worst 0.029, 1.5 sd)
 *   Silver Dunskin                        0.00  0.000118  forced 0.11 (4.2 sd; worst 0.021, 0.8 sd)
 *   Silver Dapple Grulla                  0.00 0.0000592  forced 0.082 (4.2 sd; worst 0.022, 1.1 sd)
 *
 * Varnish Roan, Light and Dark Varnish Roan (Equoria-2x8b5; owner rulings Q-DESK-1080 and Q-DESK-1105 B; they authorise
 * changing the shade shares this test reads). Old contract: roan wash, faded and peppered. New contract: standard, light
 * and dark, each as common as the word it replaced.
 *
 * Leopard patterns (Equoria-2shnm; owner ruling Q-DESK-1252, which authorises changing this test). Old contract: a hash
 * of all the genes picked the pattern name. New contract: a new horse draws it by its LP copies and PATN1, so a horse
 * with one copy is never a Snowcap or a Fewspot Leopard. The shares are worked out from the breed's gene shares and the
 * approved pattern shares, not from a run; the share of all leopard horses together is unchanged. This replaces any
 * line above that says otherwise.
 * Sample size: Leopard is now 25.85% of the whole stream, and 0.15 points at 4 sampling deviations needs
 * 1,363,042 rolls for that, so the stream has 1,400,000 (was 1,050,000). No tolerance changed.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './ponyOfTheAmericasCoatShares.mjs';

describeBreedCoats({
  breed: 'Pony Of The Americas',
  bead: 'Equoria-xs9v1',
  discipline: 'Western Pleasure',
  expected,
  streams: {
    whole: { rolls: 1400000, seeds: [20262261, 20262262] },
    forced: {
      rolls: 600000,
      seeds: [20262263, 20262264],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        LP_LeopardComplex: { 'lp/lp': 1 },
        Cr_Cream: { 'n/n': 0.4, 'n/Cr': 0.4, 'Cr/Cr': 0.2 },
        D_Dun: { 'nd2/nd2': 0.5, 'D/nd1': 0.5 },
        Z_Silver: { 'n/n': 0.5, 'Z/n': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20262265, 20262266], forced: sealLoci },
  },
});
