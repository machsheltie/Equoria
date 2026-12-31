/**
 * Spanish Jennet coat colors (Equoria-r1hmx). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): no true Dun, Frame O/n 12 and Sabino SB1/n 15 in 100. New contract: Dun D/nd2
 * at 0.005, about 1 horse in 200 (Q-DESK-681 A), with 11 new shade tables; Frame 7 and Sabino 10, one small step down
 * each (Q-DESK-684, 760, 682 B). Rabicano stays at 5% (Q-DESK-1091 A). Every other gene, marking
 * and shade table stays. The leopard complex hides the base color.
 * Markings, rabicano and foals are tested in breedBatchThreeMarkingsCoatColors.test.mjs.
 *
 * Equoria-m2q36 (owner rulings Q-DESK-684 and 682 B, which authorise changing this test). Old contract: Sabino SB1/n 10
 * in 100. New contract: 5. Frame and rabicano stay (Q-DESK-1091 A). The genotype picks a leopard pattern name, so the
 * shares of the eleven leopard complex coats move a little; together they stay 35 in 100.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,200,000 rolls, the seed as it is;
 *   forced 700,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of the
 *          rest, the leopard complex off; Cream and true Dun on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in spanishJennetCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the
 * 134 sampled checks and none failed: largest deviation 0.114 points (E_Extension E/e), largest in sd 3.19 (Blood Bay).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   patterns, whole stream: hasTobiano 35, hasFrameOvero 7, hasSabino 5, isAppaloosa 35 in 100, 4.2 sd each.
 *   color                              old %     new %  streams
 *   Bay                                 27.4      27.4  whole 0.045-0.13 (4.2 sd; worst 0.043, 2.3 sd); forced 0.024-0.075 (4.2 sd; worst 0.028, 3.2 sd)
 *   Snowcap                             7.54      7.53  whole 0.1 (4.2 sd; worst 0.035, 1.5 sd)
 *   Fewspot Leopard                     6.65      6.66  whole 0.096 (4.2 sd; worst 0.047, 2.1 sd)
 *   Black                               10.7      10.7  whole 0.086 (4.2 sd; worst 0.056, 2.8 sd); forced 0.076 (4.2 sd; worst 0.04, 2.2 sd)
 *   Varnish Roan                        5.06      5.05  whole 0.084 (4.2 sd; worst 0.031, 1.6 sd)
 *   Chestnut                            14.2      14.2  whole 0.038-0.08 (4.2 sd; worst 0.032, 2.9 sd); forced 0.033-0.07 (4.2 sd; worst 0.032, 2.0 sd)
 *   Moderate Snowflake Leopard          2.81      2.89  whole 0.064 (4.2 sd; worst 0.043, 2.8 sd)
 *   Moderate Frost Roan Varnish          2.7      2.77  whole 0.063 (4.2 sd; worst 0.014, 0.9 sd)
 *   Blanket                             2.07      2.06  whole 0.054 (4.2 sd; worst 0.033, 2.6 sd)
 *   Heavy Snowflake Leopard             1.91       1.9  whole 0.052 (4.2 sd; worst 0.027, 2.2 sd)
 *   Light Frost Roan Varnish            1.85       1.8  whole 0.051 (4.2 sd; worst 0.027, 2.3 sd)
 *   Buckskin                            3.74      3.74  whole 0.023-0.049 (4.2 sd; worst 0.021, 1.8 sd); forced 0.034-0.072 (4.2 sd; worst 0.037, 2.7 sd)
 *   Light Snowflake Leopard             1.53      1.54  whole 0.047 (4.2 sd; worst 0.017, 1.5 sd)
 *   Heavy Frost Roan Varnish            1.51      1.48  whole 0.046 (4.2 sd; worst 0.024, 2.2 sd)
 *   Smoky Black                         1.46      1.46  whole 0.046 (4.2 sd; worst 0.023, 2.1 sd); forced 0.11 (4.2 sd; worst 0.041, 1.6 sd)
 *   Leopard                             1.36      1.32  whole 0.044 (4.2 sd; worst 0.022, 2.1 sd)
 *   Seal Brown                          4.35      4.35  whole 0.033 (4.2 sd; worst 0.019, 2.5 sd); forced 0.044 (4.2 sd; worst 0.018, 1.7 sd); seal 0.15 (4.2 sd; worst 0.091, 2.6 sd)
 *   Palomino                            1.94      1.94  whole 0.012-0.031 (4.2 sd; worst 0.013, 2.1 sd); forced 0.028-0.073 (4.2 sd; worst 0.022, 1.5 sd)
 *   Seal Buckskin                      0.594     0.594  whole 0.029 (4.2 sd; worst 0.0084, 1.2 sd); forced 0.11 (4.2 sd; worst 0.053, 2.1 sd)
 *   Wild Bay                           0.235     0.235  whole 0.019 (4.2 sd; worst 0.0029, 0.7 sd); forced 0.11 (4.2 sd; worst 0.039, 1.6 sd)
 *   Bay Dun                            0.139     0.139  whole 0.014 (4.2 sd; worst 0.0053, 1.6 sd); forced 0.15 (4.2 sd; worst 0.034, 1.0 sd)
 *   Red Dun                           0.0715    0.0715  whole 0.01 (4.2 sd; worst 0.0042, 1.7 sd); forced 0.12 (4.2 sd; worst 0.055, 1.9 sd)
 *   Grulla                            0.0536    0.0536  whole 0.0089 (4.2 sd; worst 0.0019, 0.9 sd); forced 0.11 (4.2 sd; worst 0.023, 0.9 sd)
 *   Wild Buckskin                      0.032     0.032  whole 0.0069 (4.2 sd; worst 0.0033, 2.0 sd); forced 0.11 (4.2 sd; worst 0.046, 1.8 sd)
 *   Seal Dun                          0.0219    0.0219  whole 0.0057 (4.2 sd; worst 0.0014, 1.0 sd); forced 0.11 (4.2 sd; worst 0.041, 1.6 sd)
 *   Dunskin                            0.019     0.019  whole 0.0053 (4.2 sd; worst 0.0011, 0.9 sd); forced 0.15 (4.2 sd; worst 0.06, 1.7 sd)
 *   Dunalino                         0.00975   0.00975  whole 0.0038 (4.2 sd; worst 0.0013, 1.5 sd); forced 0.12 (4.2 sd; worst 0.066, 2.3 sd)
 *   Smoky Grulla                     0.00731   0.00731  whole 0.0033 (4.2 sd; worst 0.0011, 1.4 sd); forced 0.11 (4.2 sd; worst 0.04, 1.6 sd)
 *   Seal Brown Dunskin               0.00298        0.00298  forced 0.11 (4.2 sd; worst 0.018, 0.7 sd)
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
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays; every name of two Creams is rolled in the forced
 * stream, where one Cream is on a quarter and two are on a quarter.
 * The coverage table above was measured before this; the suite itself checks every tolerance against 4 sampling deviations.
 * This replaces any line above that says otherwise.
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './spanishJennetCoatShares.mjs';

describeBreedCoats({
  breed: 'Spanish Jennet',
  bead: 'Equoria-r1hmx',
  discipline: 'Gaited',
  expected,
  streams: {
    whole: { rolls: 1200000, seeds: [20263141, 20263142] },
    forced: {
      rolls: 700000,
      seeds: [20263143, 20263144],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        LP_LeopardComplex: { 'lp/lp': 1 },
        Cr_Cream: { 'n/n': 0.5, 'n/Cr': 0.25, 'Cr/Cr': 0.25 },
        D_Dun: { 'nd2/nd2': 0.5, 'D/nd2': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263145, 20263146], forced: sealLoci },
  },
});
describeAllowedCoats('Spanish Jennet', expected);
