/**
 * Burguete horse coat colors (Equoria-o6ofc). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): a/a 0.2, rabicano 5%. New contract: a/a 0.1, so black takes one small step into
 * the bay family (Q-DESK-682 B; no color moves more than 5 points, the receiving ones included), and rabicano comes out
 * (Q-DESK-760). Every other gene and every shade table stays. The breed carries no true dun, cream, roan, champagne or
 * silver, so no modifier can fall on its seal browns.
 * Markings, rabicano and foals are tested in breedBatchSevenMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,500,000 rolls, the seed as it is;
 *   forced 1,200,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter
 *          of the rest;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in burgueteHorseCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary and
 * were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the
 * 62 sampled checks and none failed: largest deviation 0.0825 points (A_Agouti A/a), largest in sd 2.62 (Light Seal
 * Brown).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color               old %   new %  streams
 *   Bay                  34.5    38.8  whole 0.047-0.13 (4.2 sd; worst 0.051, 2.6 sd); forced 0.037-0.11 (4.2 sd; worst 0.048, 1.8 sd)
 *   Chestnut               50      50  whole 0.063-0.13 (4.2 sd; worst 0.043, 2.3 sd); forced 0.05-0.1 (4.2 sd; worst 0.028, 1.9 sd)
 *   Black                  10       5  whole 0.054 (4.2 sd; worst 0.014, 1.1 sd); forced 0.11 (4.2 sd; worst 0.042, 1.6 sd)
 *   Seal Brown            5.2    5.85  whole 0.034 (4.2 sd; worst 0.021, 2.6 sd); forced 0.067 (4.2 sd; worst 0.032, 2.0 sd); seal 0.15 (4.2 sd; worst 0.071, 2.0 sd)
 *   Wild Bay             0.29    0.33  whole 0.02 (4.2 sd; worst 0.0069, 1.5 sd); forced 0.15 (4.2 sd; worst 0.049, 1.4 sd)
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './burgueteHorseCoatShares.mjs';

describeBreedCoats({
  breed: 'Burguete horse',
  bead: 'Equoria-o6ofc',
  discipline: 'Pleasure Driving',
  expected,
  streams: {
    whole: { rolls: 1500000, seeds: [20263721, 20263722] },
    forced: {
      rolls: 1200000,
      seeds: [20263723, 20263724],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263725, 20263726], forced: sealLoci },
  },
});
describeAllowedCoats('Burguete horse', expected);
