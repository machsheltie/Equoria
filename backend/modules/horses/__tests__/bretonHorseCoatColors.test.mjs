/**
 * Breton horse coat colors (Equoria-r4itc). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): e/e 55 in 100, roan 30, rabicano 10. New contract: e/e 58 and roan 25, so plain
 * chestnut takes one small step up and roan one small step down (Q-DESK-682 B; no color moves more than 5 points, the
 * receiving ones included), and rabicano comes out (Q-DESK-760). Every other gene and every shade table stays.
 * Equoria-2b6fq (Q-DESK-682 B, which authorises changing this test). Old contract: e/e 0.58, roan 0.25. New contract: e/e
 * 0.625 and roan 0.225: the bay family and roan both go down, and chestnut, which gains from both, goes up one small step.
 * Rabicano and foals are tested in breedBatchSevenMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,000,000 rolls, the seed as it is;
 *   forced 1,200,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter
 *          of the rest; Roan on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in bretonHorseCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary and were fixed
 * before any run. Five other seed sets (seed + 11000 ... 55000) were run by script and none failed. For the whole stream
 * (Equoria-2b6fq): largest deviation 0.111 points (E_Extension e/e), largest in sd 2.65 (Honey Bay). The other streams did
 * not change.
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color               old %   new %  streams
 *   Red Roan            14.5    14.1  whole 0.15 (4.2 sd; worst 0.041, 1.2 sd); forced 0.13 (4.2 sd; worst 0.03, 1.0 sd)
 *   Chestnut            43.5    48.4  whole 0.076-0.15 (4.1 sd; worst 0.057, 1.9 sd); forced 0.036-0.075 (4.2 sd; worst 0.029, 1.7 sd)
 *   Bay                 23.2    21.4  whole 0.043-0.13 (4.2 sd; worst 0.028, 2.6 sd); forced 0.026-0.08 (4.2 sd; worst 0.025, 1.3 sd)
 *   Bay Roan            7.81    6.28  whole 0.1 (4.2 sd; worst 0.045, 1.8 sd); forced 0.15 (4.2 sd; worst 0.055, 1.5 sd)
 *   Black               4.72    4.36  whole 0.061 (4.2 sd; worst 0.024, 1.6 sd); forced 0.081 (4.2 sd; worst 0.027, 1.4 sd)
 *   Blue Roan           1.57    1.27  whole 0.047 (4.2 sd; worst 0.015, 1.3 sd); forced 0.11 (4.2 sd; worst 0.027, 1.0 sd)
 *   Seal Brown Roan     1.11   0.894  whole 0.04 (4.2 sd; worst 0.015, 1.5 sd); forced 0.11 (4.2 sd; worst 0.046, 1.7 sd)
 *   Seal Brown          3.34    3.08  whole 0.03 (4.2 sd; worst 0.013, 1.8 sd); forced 0.048 (4.2 sd; worst 0.02, 1.8 sd); seal 0.15 (4.2 sd; worst 0.083, 2.3 sd)
 *   Wild Bay           0.195    0.18  whole 0.018 (4.2 sd; worst 0.011, 2.6 sd); forced 0.11 (4.2 sd; worst 0.045, 1.7 sd)
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './bretonHorseCoatShares.mjs';

describeBreedCoats({
  breed: 'Breton horse',
  bead: 'Equoria-r4itc',
  discipline: 'Pleasure Driving',
  expected,
  streams: {
    whole: { rolls: 1000000, seeds: [20263701, 20263702] },
    forced: {
      rolls: 1200000,
      seeds: [20263703, 20263704],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263705, 20263706], forced: sealLoci },
  },
});
describeAllowedCoats('Breton horse', expected);
