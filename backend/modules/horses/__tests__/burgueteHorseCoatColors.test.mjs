/**
 * Burguete horse coat colors (Equoria-o6ofc). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): a/a 0.2, rabicano 5%. New contract: a/a 0.1, so black takes one small step into
 * the bay family (Q-DESK-682 B; no color moves more than 5 points, the receiving ones included), and rabicano comes out
 * (Q-DESK-760). Every other gene and every shade table stays. The breed carries no true dun, cream, roan, champagne or
 * silver, so no modifier can fall on its seal browns.
 * Equoria-2b6fq (Q-DESK-760 and 682 B, which authorise changing this test). Old contract: a/a 0.1. New contract: no
 * a/a, listed or rolled, so no new horse is black; the bay family takes the share, one small step. The breed's studbook
 * rule names chestnut and bay only. The hidden a stays, so two carriers can still have a black foal, and the Black shade
 * table stays for it.
 * Equoria-dklvd.2 (owner ruling Q-DESK-1327, which authorises changing this test). Old contract: no new horse is
 * black, only the foal of two carriers. New contract: no color comes in foals only, so a/a rolls at 0.005.
 * Markings, rabicano and foals are tested in breedBatchSevenMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,200,000 rolls, the seed as it is;
 *   forced 1,000,000 rolls, forced loci: chestnut a quarter; of the rest, bay 45, seal brown 35 and wild bay 20 in 100;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table (Black among them), exact to 0.024
 *          points, 0.15 allowed.
 * Expected shares are hard-coded in burgueteHorseCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary and were fixed
 * before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the whole and forced streams and
 * none failed: largest deviation 0.113 points, 3.37 sd (Red Chestnut). The seal stream did not change.
 *
 * MEASURED before Equoria-dklvd.2 (since then black is 0.25, bay 42.915, seal brown 6.465, and each black shade is checked
 * on the whole stream within 4.2 sd); coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color               old %   new %  streams
 *   Bay                  38.8    43.1  whole 0.056-0.15 (4.0 sd; worst 0.077, 2.1 sd); forced 0.054-0.15 (4.0 sd; worst 0.063, 1.7 sd)
 *   Chestnut               50      50  whole 0.07-0.14 (4.2 sd; worst 0.11, 3.4 sd); forced 0.055-0.11 (4.2 sd; worst 0.058, 2.1 sd)
 *   Black                   5       0  never rolls: no unlisted name is allowed on any stream
 *   Seal Brown           5.85     6.5  whole 0.04 (4.2 sd; worst 0.02, 2.2 sd); forced 0.086 (4.2 sd; worst 0.045, 2.2 sd); seal 0.15 (4.2 sd; worst 0.071, 2.0 sd)
 *   Wild Bay             0.33    0.37  whole 0.023 (4.2 sd; worst 0.0055, 1.0 sd); forced 0.15 (4.2 sd; worst 0.038, 1.1 sd)
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './burgueteHorseCoatShares.mjs';

describeBreedCoats({
  breed: 'Burguete horse',
  bead: 'Equoria-o6ofc',
  discipline: 'Pleasure Driving',
  expected,
  streams: {
    whole: { rolls: 1200000, seeds: [20263721, 20263722] },
    forced: {
      rolls: 1000000,
      seeds: [20263723, 20263724],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'A/a': 0.45, 'At/a': 0.35, 'A+/a': 0.2 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263725, 20263726], forced: sealLoci },
  },
});
describeAllowedCoats('Burguete horse', expected);
