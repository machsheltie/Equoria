/**
 * South German Coldblood coat colors (Equoria-5npvh). Targets are game estimates, never observations, never shown to
 * players.
 *
 * Old contract (seed before this bead): classic roan Rn/rn on 3 in 100, leopard LP/lp 5 and LP/LP 1 in 100, a/a 0.30,
 * flaxen 40%, rabicano 5%. New contract: no classic roan and no rabicano (Q-DESK-760: the breeding programme names
 * neither and none was counted); leopard stays because the programme lists it, at LP/lp 1 in 100 with no two-copy
 * founder (the last paragraph changes this); a/a 0.22, so black takes one small step into bay; flaxen 44% (Q-DESK-682 B). Every other gene, marking and
 * shade table stays.
 * Markings, rabicano and foals are tested in breedBatchTwoMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,300,000 rolls, the seed as it is;
 *   forced 950,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of
 *          the rest, gray off; each leopard complex and pattern pair at 30 in 100 (one and two copies) and none at 40;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in southGermanColdbloodCoatShares.mjs. A tolerance is the smaller of its cap (0.15
 * points for a coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are
 * arbitrary and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 92
 * sampled checks and none failed: largest deviation 0.1011 points (Snowcap), largest in sd 2.99 (Varnish Roan).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                          old %     new %  streams
 *   Chestnut                        56.9      61.8  whole 0.075-0.15 (4.2 sd; worst 0.035, 1.6 sd); forced 0.039-0.083 (4.2 sd; worst 0.046, 2.4 sd)
 *   Bay                             18.2      21.9  whole 0.038-0.11 (4.2 sd; worst 0.047, 2.9 sd); forced 0.029-0.088 (4.2 sd; worst 0.035, 2.0 sd)
 *   Black                           9.19      7.32  whole 0.069 (4.2 sd; worst 0.025, 1.5 sd); forced 0.089 (4.2 sd; worst 0.045, 2.1 sd)
 *   GREY                               4         4  whole 0.072 (4.2 sd; worst 0.023, 1.3 sd)
 *   Seal Brown                      3.06      3.86  whole 0.029 (4.2 sd; worst 0.012, 1.7 sd); forced 0.052 (4.2 sd; worst 0.028, 2.3 sd); seal 0.15 (4.2 sd; worst 0.082, 2.3 sd)
 *   Snowcap                         2.62     0.453  whole 0.025 (4.2 sd; worst 0.012, 2.1 sd); forced 0.15 (4.2 sd; worst 0.1, 2.9 sd)
 *   Wild Bay                       0.159     0.193  whole 0.016 (4.2 sd; worst 0.0052, 1.4 sd); forced 0.12 (4.2 sd; worst 0.084, 2.8 sd)
 *   Varnish Roan                    1.06     0.185  whole 0.016 (4.2 sd; worst 0.0031, 0.8 sd); forced 0.11 (4.2 sd; worst 0.076, 3.0 sd)
 *   Fewspot Leopard                 1.22     0.178  whole 0.016 (4.2 sd; worst 0.0068, 1.8 sd); forced 0.12 (4.2 sd; worst 0.051, 1.7 sd)
 *   Moderate Frost Roan Varnish    0.223    0.0381  whole 0.0072 (4.2 sd; worst 0.0028, 1.6 sd); forced 0.1 (4.2 sd; worst 0.017, 0.7 sd)
 *   Blanket                        0.191    0.0361  whole 0.007 (4.2 sd; worst 0.0042, 2.5 sd); forced 0.095 (4.2 sd; worst 0.04, 1.8 sd)
 *   Light Frost Roan Varnish       0.106    0.0199  whole 0.0052 (4.2 sd; worst 0.00086, 0.7 sd); forced 0.082 (4.2 sd; worst 0.033, 1.7 sd)
 *   Leopard                       0.0966    0.0167  whole 0.0048 (4.2 sd; worst 0.0016, 1.4 sd); forced 0.092 (4.2 sd; worst 0.027, 1.2 sd)
 *   Moderate Snowflake Leopard    0.0842    0.0108  whole 0.0038 (4.2 sd; worst 0.0019, 2.1 sd); forced 0.069 (4.2 sd; worst 0.0095, 0.6 sd)
 *   Heavy Snowflake Leopard       0.0599   0.00944  whole 0.0036 (4.2 sd; worst 0.002, 2.3 sd); forced 0.089 (4.2 sd; worst 0.037, 1.8 sd)
 *   Heavy Frost Roan Varnish      0.0568   0.00923  whole 0.0035 (4.2 sd; worst 0.002, 2.4 sd); forced 0.1 (4.2 sd; worst 0.035, 1.4 sd)
 *   Light Snowflake Leopard       0.0459   0.00371  forced 0.13 (4.2 sd; worst 0.044, 1.4 sd)
 *   Red Roan                        1.76      0.00  gone
 *   Blue Roan                      0.284      0.00  gone
 *   Bay Roan                       0.569      0.00  gone
 *   Seal Brown Roan               0.0948      0.00  gone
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
 * Sample size: Leopard and Fewspot Leopard is now 15% of the forced stream, and 0.15 points at 4 sampling deviations needs
 * 906,667 rolls for that, so the stream has 950,000 (was 800,000). No tolerance changed.
 *
 * Two leopard copies are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes
 * changing this test). Old contract: a new horse has at most one leopard copy, two are for foals. New contract: a new
 * horse can have two, taken from the share of one copy, so the total of leopard horses stays; only two copies make a
 * Snowcap or a Fewspot Leopard. This replaces any line above that says otherwise.
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './southGermanColdbloodCoatShares.mjs';

describeBreedCoats({
  breed: 'South German Coldblood',
  bead: 'Equoria-5npvh',
  discipline: 'Pleasure Driving',
  expected,
  streams: {
    whole: { rolls: 1300000, seeds: [20263011, 20263012] },
    forced: {
      rolls: 950000,
      seeds: [20263013, 20263014],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        LP_LeopardComplex: { 'lp/lp': 0.4, 'LP/lp': 0.3, 'LP/LP': 0.3 },
        PATN1_Pattern1: { 'patn1/patn1': 0.4, 'PATN1/patn1': 0.3, 'PATN1/PATN1': 0.3 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263015, 20263016], forced: sealLoci },
  },
});
describeAllowedCoats('South German Coldblood', expected);
