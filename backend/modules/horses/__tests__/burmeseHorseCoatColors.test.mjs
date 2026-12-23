/**
 * Burmese Horse coat colors (Equoria-dt6j5). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): cream n/Cr 0.06, roan Rn/rn 0.06, rabicano 5%, and 21 shade tables. New
 * contract: no cream, roan or rabicano (Q-DESK-760: no pure-breed evidence), so the 17 cream and roan shade tables go;
 * their horses fall back to the plain colors, none of which moves more than 5 points (Q-DESK-682 B). Gray, the Agouti
 * and Extension weights and the four plain shade tables stay. The breed carries no true dun, champagne or silver, so no
 * modifier can fall on its seal browns.
 * Markings, rabicano and foals are tested in breedBatchSevenMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,500,000 rolls, the seed as it is;
 *   forced 1,200,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter
 *          of the rest, gray off;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in burmeseHorseCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary and
 * were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the
 * 66 sampled checks and none failed: largest deviation 0.0958 points (D_Dun nd2/nd2), largest in sd 2.93 (Light Seal
 * Brown).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color               old %   new %  streams
 *   GREY                   18      18  whole 0.13 (4.2 sd; worst 0.043, 1.4 sd)
 *   Bay                  28.6    32.4  whole 0.043-0.13 (4.2 sd; worst 0.042, 2.0 sd); forced 0.037-0.11 (4.2 sd; worst 0.042, 2.9 sd)
 *   Chestnut             23.2    26.2  whole 0.046-0.095 (4.2 sd; worst 0.043, 2.8 sd); forced 0.05-0.1 (4.2 sd; worst 0.049, 2.0 sd)
 *   Black                15.8    17.8  whole 0.098 (4.2 sd; worst 0.045, 1.9 sd); forced 0.11 (4.2 sd; worst 0.04, 1.5 sd)
 *   Seal Brown           4.65    5.26  whole 0.032 (4.2 sd; worst 0.019, 2.5 sd); forced 0.067 (4.2 sd; worst 0.047, 2.9 sd); seal 0.15 (4.2 sd; worst 0.063, 1.8 sd)
 *   Wild Bay             0.25    0.28  whole 0.018 (4.2 sd; worst 0.0096, 2.2 sd); forced 0.15 (4.2 sd; worst 0.09, 2.5 sd)
 *   Cream and roan coats 9.54       0  none may roll: every stream names no unlisted coat
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './burmeseHorseCoatShares.mjs';

describeBreedCoats({
  breed: 'Burmese Horse',
  bead: 'Equoria-dt6j5',
  discipline: 'Pleasure Driving',
  expected,
  streams: {
    whole: { rolls: 1500000, seeds: [20263731, 20263732] },
    forced: {
      rolls: 1200000,
      seeds: [20263733, 20263734],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263735, 20263736], forced: sealLoci },
  },
});
describeAllowedCoats('Burmese Horse', expected);
