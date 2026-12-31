/**
 * Tuva horse coat colors (Equoria-tk0zq). Targets are game estimates, never observations, never shown to players.
 *
 * Old contract (seed before this bead): e/e 25, a/a 30 in 100, no Cream, rabicano 4%. New contract: e/e 30, a/a 25, so
 * chestnut takes one small step up and black one down (Q-DESK-682 B); Cream n/Cr at 0.005, about 1 horse in 200, with
 * every cream and cream dun shade table (precedent Q-DESK-781 A and 785 A); face and leg white one small step down
 * (Q-DESK-783 A); no rabicano (Q-DESK-760). Pinto and leopard wait for gene proof (Q-DESK-684).
 * Markings, rabicano and foals are tested in breedBatchTwoMarkingsCoatColors.test.mjs.
 *
 * Streams (coatStreamSuite.mjs), through the real generator and namer:
 *   whole  1,200,000 rolls, the seed as it is;
 *   forced 700,000 rolls, forced loci: chestnut a quarter, black, bay, seal brown and wild bay each a quarter of
 *          the rest, gray off; Cream and true Dun on half;
 *   seal   1,100,000 rolls of plain seal browns, 0.15 allowed for each of the six shades;
 *   shades 4,200 evenly spaced rolls of one genotype per shade table, exact to 0.024 points, 0.15 allowed.
 * Expected shares are hard-coded in tuvaHorseCoatShares.mjs. A tolerance is the smaller of its cap (0.15 points for a
 * coat, 0.3 for a genotype, flag or gray) and 4.2 sampling deviations (sd) of its own share. The seeds are arbitrary
 * and were fixed before any run. Five other seed sets (seed + 11000 ... 55000) were run by script over the 109 sampled
 * checks and none failed: largest deviation 0.0972 points (D_Dun nd2/nd2), largest in sd 3.75 (Black Seal Brown).
 *
 * MEASURED coverage table: each color a founder can be, its share of founders in percent (old, new), then per stream
 * the tolerance in points, the smallest sd multiple, and the worst deviation over the five other seed sets.
 *   color                          old %     new %  streams
 *   Bay                             36.9      36.6  whole 0.051-0.15 (4.2 sd; worst 0.064, 1.8 sd); forced 0.024-0.075 (4.2 sd; worst 0.025, 1.7 sd)
 *   Chestnut                        20.7      24.7  whole 0.05-0.1 (4.2 sd; worst 0.036, 2.3 sd); forced 0.033-0.07 (4.2 sd; worst 0.032, 2.0 sd)
 *   Black                           18.6      14.4  whole 0.099 (4.2 sd; worst 0.055, 2.3 sd); forced 0.076 (4.2 sd; worst 0.035, 1.9 sd)
 *   GREY                              12        12  whole 0.12 (4.2 sd; worst 0.021, 0.7 sd)
 *   Seal Brown                       6.2      6.34  whole 0.039 (4.2 sd; worst 0.02, 2.1 sd); forced 0.044 (4.2 sd; worst 0.039, 3.7 sd); seal 0.15 (4.2 sd; worst 0.087, 2.5 sd)
 *   Bay Dun                         2.38      2.35  whole 0.058 (4.2 sd; worst 0.029, 2.1 sd); forced 0.15 (4.2 sd; worst 0.049, 1.4 sd)
 *   Red Dun                         1.32      1.58  whole 0.048 (4.2 sd; worst 0.022, 1.9 sd); forced 0.12 (4.2 sd; worst 0.033, 1.1 sd)
 *   Grulla                          1.19     0.919  whole 0.037 (4.2 sd; worst 0.019, 2.2 sd); forced 0.11 (4.2 sd; worst 0.029, 1.2 sd)
 *   Seal Dun                       0.396     0.405  whole 0.024 (4.2 sd; worst 0.013, 2.3 sd); forced 0.11 (4.2 sd; worst 0.031, 1.2 sd)
 *   Wild Bay                       0.323     0.323  whole 0.022 (4.2 sd; worst 0.012, 2.4 sd); forced 0.11 (4.2 sd; worst 0.078, 3.1 sd)
 *   Buckskin                        0.00     0.184  whole 0.0052-0.011 (4.2 sd; worst 0.0026, 1.6 sd); forced 0.034-0.072 (4.2 sd; worst 0.044, 2.5 sd)
 *   Palomino                        0.00     0.124  whole 0.003-0.008 (4.2 sd; worst 0.003, 2.3 sd); forced 0.028-0.073 (4.2 sd; worst 0.034, 2.9 sd)
 *   Smoky Black                     0.00    0.0724  whole 0.01 (4.2 sd; worst 0.0035, 1.4 sd); forced 0.11 (4.2 sd; worst 0.049, 1.9 sd)
 *   Seal Buckskin                   0.00    0.0318  whole 0.0034-0.0059 (4.2 sd; worst 0.002, 2.5 sd); forced 0.054-0.092 (4.2 sd; worst 0.046, 2.1 sd)
 *   Dunskin                         0.00    0.0118  whole 0.0042 (4.2 sd; worst 0.0013, 1.3 sd); forced 0.15 (4.2 sd; worst 0.061, 1.8 sd)
 *   Dunalino                        0.00   0.00792  whole 0.0034 (4.2 sd; worst 0.0015, 1.9 sd); forced 0.12 (4.2 sd; worst 0.033, 1.1 sd)
 *   Smoky Grulla                    0.00   0.00462  forced 0.11 (4.2 sd; worst 0.042, 1.7 sd)
 *   Seal Brown Dunskin              0.00   0.00203  forced 0.11 (4.2 sd; worst 0.049, 1.9 sd)
 *   Wild Buckskin                   0.00   0.00162  forced 0.11 (4.2 sd; worst 0.066, 2.6 sd)
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describeAllowedCoats, describeBreedCoats, sealLoci } from './coatStreamSuite.mjs';
import { expected } from './tuvaHorseCoatShares.mjs';

describeBreedCoats({
  breed: 'Tuva horse',
  bead: 'Equoria-tk0zq',
  discipline: 'Team Penning',
  expected,
  streams: {
    whole: { rolls: 1200000, seeds: [20263061, 20263062] },
    forced: {
      rolls: 700000,
      seeds: [20263063, 20263064],
      forced: {
        E_Extension: { 'e/e': 0.25, 'E/e': 0.75 },
        A_Agouti: { 'a/a': 0.25, 'A/a': 0.25, 'At/a': 0.25, 'A+/a': 0.25 },
        G_Gray: { 'g/g': 1 },
        Cr_Cream: { 'n/n': 0.4, 'n/Cr': 0.4, 'Cr/Cr': 0.2 },
        D_Dun: { 'nd2/nd2': 0.5, 'D/nd1': 0.5 },
      },
    },
    seal: { rolls: 1100000, seeds: [20263065, 20263066], forced: sealLoci },
  },
});
describeAllowedCoats('Tuva horse', expected);
