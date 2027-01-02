/**
 * Standardbred coat colors (Equoria-drutd). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): e/e 20, E/E 35 in 100, no Cream, no W20, rabicano 4%. New contract: e/e 15, E/E
 * 40, so chestnut takes one small step down (Q-DESK-682 B); Cream n/Cr and W20/w each at 0.005, about 1 horse in 200
 * (lab-typed horses of the breed carry both, Q-DESK-969 A and 681 A); no rabicano (Q-DESK-760). Every other gene,
 * marking and shade table stays.
 * Markings, rabicano and foals are tested in breedBatchTwoMarkingsCoatColors.test.mjs.
 *
 * Equoria-wk6vq (owner ruling Q-DESK-682 B, which authorises changing this test). Old contract: e/e 15, E/E 40 in 100.
 * New contract: e/e 10, E/E 45, so chestnut takes one more small step down. The whole stream rolls 2,000,000 horses, not
 * 1,600,000: the rarest palomino is rarer now, and the sizing check needs more rolls for it. No tolerance changes.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  2,000,000 rolls, the seed as it is;
 *   forced 700,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of
 *          the rest, gray off; Cream and Roan on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in standardbredCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the
 * 106 sampled checks and none failed: largest deviation 0.0861 points (E_Extension E/e), largest in sd 2.87 (Golden Palomino).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                          old %     new %  streams
 *   GREY                                   3         3  whole 0.051 (4.2 sd; worst 0.022, 1.8 sd)
 *   Bay                                 57.5      60.9  whole 0.051-0.14 (4.2 sd; worst 0.045, 2.8 sd); forced 0.024-0.075 (4.2 sd; worst 0.036, 2.0 sd)
 *   Black                               11.8      12.5  whole 0.072 (4.2 sd; worst 0.029, 1.7 sd); forced 0.076 (4.2 sd; worst 0.03, 1.6 sd)
 *   Chestnut                            13.9      9.27  whole 0.024-0.05 (4.2 sd; worst 0.02, 1.8 sd); forced 0.033-0.07 (4.2 sd; worst 0.023, 1.4 sd)
 *   Bay Roan                            2.42      2.56  whole 0.047 (4.2 sd; worst 0.011, 1.0 sd); forced 0.15 (4.2 sd; worst 0.055, 1.6 sd)
 *   Seal Brown                          8.98      9.51  whole 0.037 (4.2 sd; worst 0.022, 2.5 sd); forced 0.044 (4.2 sd; worst 0.022, 2.1 sd); seal 0.15 (4.2 sd; worst 0.075, 2.1 sd)
 *   Red Roan                           0.579     0.386  whole 0.018 (4.2 sd; worst 0.0068, 1.6 sd); forced 0.12 (4.2 sd; worst 0.037, 1.3 sd)
 *   Blue Roan                          0.495     0.524  whole 0.021 (4.2 sd; worst 0.0094, 1.8 sd); forced 0.15 (4.2 sd; worst 0.045, 1.3 sd)
 *   Wild Bay                           0.488     0.517  whole 0.021 (4.2 sd; worst 0.008, 1.6 sd); forced 0.11 (4.2 sd; worst 0.04, 1.6 sd)
 *   Seal Brown Roan                    0.376     0.398  whole 0.019 (4.2 sd; worst 0.007, 1.6 sd); forced 0.15 (4.2 sd; worst 0.054, 1.6 sd)
 *   Buckskin                           0.289     0.306  whole 0.0052-0.011 (4.2 sd; worst 0.0028, 2.2 sd); forced 0.034-0.072 (4.2 sd; worst 0.039, 2.3 sd)
 *   Smoky Black                       0.0594    0.0629  whole 0.0074 (4.2 sd; worst 0.0018, 1.0 sd); forced 0.11 (4.2 sd; worst 0.025, 1.0 sd)
 *   Seal Buckskin                     0.0451    0.0478  whole 0.0065 (4.2 sd; worst 0.0016, 1.1 sd); forced 0.11 (4.2 sd; worst 0.047, 1.9 sd)
 *   Palomino                          0.0698    0.0466  whole 0.0018-0.0038 (4.2 sd; worst 0.0022, 2.9 sd); forced 0.028-0.073 (4.2 sd; worst 0.039, 2.3 sd)
 *   Buckskin Roan                     0.0121    0.0129  whole 0.0034 (4.2 sd; worst 0.0009, 1.1 sd); forced 0.15 (4.2 sd; worst 0.066, 1.9 sd)
 *   Palomino Roan                    0.00291   0.00194  forced 0.12 (4.2 sd; worst 0.02, 0.7 sd)
 *   Wild Buckskin                    0.00245    0.0026  forced 0.11 (4.2 sd; worst 0.043, 1.7 sd)
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './standardbredCoatShares.mjs';

describeBreedCoats({
  breed: 'Standardbred',
  bead: 'Equoria-drutd',
  discipline: 'Gaited',
  expected,
  streams: {
    whole: { rolls: 2000000, seeds: [20263021, 20263022] },
    forced: {
      rolls: 700000,
      seeds: [20263023, 20263024],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        Cr_Cream: { 'n/n': 0.4, 'n/Cr': 0.4, 'Cr/Cr': 0.2 },
        Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263025, 20263026], forced: sealLoci },
  },
});
describeAllowedCoats('Standardbred', expected);
