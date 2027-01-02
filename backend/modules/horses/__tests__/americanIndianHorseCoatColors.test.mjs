/**
 * American Indian Horse coat colors (Equoria-eawdh). Targets are game estimates, never observations, never shown to
 * players.
 *
 * Old contract (seed before this bead): W4 0.005, W20 0.005, rabicano 0.06, W4/w listed.
 * New contract: w/w 0.995, W20 0.005, W4 removed (Q-DESK-612, Q-DESK-760: found only in the Camarillo White family);
 * rabicano 0 (Q-DESK-760: not named by the registry or in the breed descriptions). Nothing else changes. Founder
 * shares, old -> new (percent, exact enumeration): white 0.50 -> 0, rabicano 6 -> 0; w/w absorbs the 0.5, so Grey
 * 13.93 -> 14.00, Red Chestnut 6.78 -> 6.81, Tobiano 21.89 -> 22.00, and no share rises by more than 0.11.
 * Breeding keeps any non-lethal genotype whose genes belong to the breed, and a foal can inherit a parent's rabicano;
 * this test covers starting horses only.
 *
 * Streams, through the real generator, namer and marking roll, each on its own pair of seeds (genotype, shade):
 *   whole    1,000,000 rolls, the seed as it is;
 *   rare       600,000 rolls, Gray, White, Silver and Leopard off, Cream in thirds, True Dun, Roan and Champagne half
 *              (forced loci);
 *   silver     400,000 rolls, the rare stream with every founder carrying one Silver (forced loci);
 *   seal       900,000 rolls, forced Seal Brown loci, so the six shades roll at one sixth of the family each;
 *   leopard  1,750,000 rolls, every founder one Leopard copy, no Gray or White, PATN1 on 0.727 of them (forced loci);
 *   markings   100,000 starting horses through generateMarkings;
 *   shades     4,200 evenly spaced shade rolls of one fixed genotype per shade entry: exact to 0.024 points of the
 *              color, no sampling error, 0.15 allowed.
 * Every expected share is hard-coded in percent of its stream, by exact enumeration of the genotype weights through the
 * real namer and shade slots (never read from the seed under test). A sampled check's tolerance is the smaller of its
 * cap (0.15 points for a coat, 0.3 for a family, a gray share, a flag or a genotype) and 4.2 sampling deviations of its
 * own share. Seeds: arbitrary and fixed before any run.
 *
 * Five other seed sets (seed + 11000 ... 55000) were run by script on these loops over 286 sampled checks each,
 * 0 failed and no unlisted name rolled; largest deviation 0.0990 points (2.12 sd), largest in sampling deviations 3.33
 * (0.0734 points).
 *
 * MEASURED coverage table (every shade family and seal brown modifier; share in percent of founders; per stream the
 * tolerance in points of that stream, the smallest sd multiple, and the worst deviation over the five other seed sets in
 * points and in sd). Every shade entry also has the exact shade check above. Plain Dominant White cannot be rolled:
 * with W4 gone no founder or foal shows it, and a check asserts it never rolls.
 *   family or coat                   founder %  stream tolerance (sd; worst, sd)
 *   Chestnut                                17  whole 0.052-0.11 (4.2 sd; worst 0.073, 3.3 sd); rare 0.019-0.045 (4.2 sd; worst 0.016, 1.7 sd); silver 0.025-0.055 (4.2 sd; worst 0.036, 2.8 sd)
 *   Bay                                     14  whole 0.083-0.095 (4.2 sd; worst 0.045, 2.0 sd); rare 0.035-0.041 (4.2 sd; worst 0.016, 1.7 sd)
 *   Seal Brown                             2.2  whole 0.023 (4.2 sd; worst 0.012, 2.2 sd); rare 0.0098 (4.2 sd; worst 0.005, 2.1 sd); seal 0.15 (4.1 sd; worst 0.09, 2.4 sd)
 *   Black                                  8.5  whole 0.085 (4.2 sd; worst 0.061, 3.0 sd); rare 0.036 (4.2 sd; worst 0.014, 1.6 sd)
 *   Palomino                               3.6  whole 0.044-0.05 (4.2 sd; worst 0.02, 1.9 sd); rare 0.038-0.044 (4.2 sd; worst 0.018, 2.0 sd); silver 0.047-0.054 (4.2 sd; worst 0.014, 1.3 sd)
 *   Buckskin                               2.9  whole 0.039-0.045 (4.2 sd; worst 0.023, 2.1 sd); rare 0.035-0.04 (4.2 sd; worst 0.016, 1.9 sd)
 *   Smoky Black                            1.8  whole 0.056 (4.2 sd; worst 0.023, 1.7 sd); rare 0.05 (4.2 sd; worst 0.014, 1.2 sd)
 *   Grulla                                 1.7  whole 0.055 (4.2 sd; worst 0.03, 2.3 sd); rare 0.051 (4.2 sd; worst 0.028, 2.3 sd)
 *   Red Dun                                3.5  whole 0.077 (4.2 sd; worst 0.02, 1.1 sd); rare 0.07 (4.2 sd; worst 0.028, 1.7 sd); silver 0.086 (4.2 sd; worst 0.017, 0.8 sd)
 *   Bay Dun                                2.8  whole 0.069 (4.2 sd; worst 0.03, 1.8 sd); rare 0.064 (4.2 sd; worst 0.027, 1.8 sd)
 *   Cremello                              0.73  whole 0.036 (4.2 sd; worst 0.024, 2.8 sd); rare 0.097 (4.2 sd; worst 0.039, 1.7 sd); silver 0.12 (4.2 sd; worst 0.024, 0.9 sd)
 *   Perlino                               0.51  whole 0.03 (4.2 sd; worst 0.0073, 1.0 sd); rare 0.063 (4.2 sd; worst 0.019, 1.3 sd)
 *   Smoky Cream                           0.36  whole 0.025 (4.2 sd; worst 0.012, 1.9 sd); rare 0.071 (4.2 sd; worst 0.027, 1.6 sd)
 *   Gold Champagne                       0.058  whole 0.01 (4.2 sd; worst 0.0037, 1.6 sd); rare 0.098 (4.2 sd; worst 0.037, 1.6 sd); silver 0.12 (4.2 sd; worst 0.037, 1.3 sd)
 *   Amber Champagne                      0.046  whole 0.0091 (4.2 sd; worst 0.0032, 1.5 sd); rare 0.09 (4.2 sd; worst 0.026, 1.2 sd)
 *   Classic Champagne                    0.026  whole 0.0067 (4.2 sd; worst 0.0021, 1.3 sd); rare 0.051 (4.2 sd; worst 0.023, 1.9 sd)
 *   Gold Cream Champagne                 0.012  whole 0.0047 (4.2 sd; worst 0.0019, 1.7 sd); rare 0.097 (4.2 sd; worst 0.036, 1.6 sd); silver 0.12 (4.2 sd; worst 0.048, 1.7 sd)
 *   Amber Cream Champagne               0.0099  rare 0.089 (4.2 sd; worst 0.034, 1.6 sd)
 *   Classic Cream Champagne             0.0062  rare 0.071 (4.2 sd; worst 0.018, 1.0 sd)
 *   Gold Champagne Dun                   0.012  whole 0.0046 (4.2 sd; worst 0.002, 1.9 sd); rare 0.098 (4.2 sd; worst 0.03, 1.3 sd); silver 0.12 (4.2 sd; worst 0.044, 1.5 sd)
 *   Amber Champagne Dun                 0.0095  rare 0.09 (4.2 sd; worst 0.038, 1.8 sd)
 *   Classic Champagne Dun                0.006  rare 0.072 (4.2 sd; worst 0.039, 2.3 sd)
 *   Silver Grulla                          0.1  whole 0.014 (4.2 sd; worst 0.0065, 2.0 sd); silver 0.088 (4.2 sd; worst 0.034, 1.6 sd)
 *   Silver Buckskin                       0.15  whole 0.016 (4.2 sd; worst 0.0032, 0.8 sd); silver 0.078 (4.2 sd; worst 0.042, 2.3 sd)
 *   Silver Bay                            0.72  whole 0.035 (4.2 sd; worst 0.014, 1.6 sd); silver 0.079 (4.2 sd; worst 0.034, 1.8 sd)
 *   Silver Black                          0.45  whole 0.028 (4.2 sd; worst 0.0095, 1.4 sd); silver 0.062 (4.2 sd; worst 0.016, 1.1 sd)
 *   Blue Roan                              1.5  whole 0.05 (4.2 sd; worst 0.022, 1.9 sd); rare 0.087 (4.2 sd; worst 0.027, 1.3 sd)
 *   Red Roan                               2.4  whole 0.065 (4.2 sd; worst 0.033, 2.2 sd); rare 0.098 (4.2 sd; worst 0.07, 3.0 sd); silver 0.12 (4.2 sd; worst 0.054, 1.9 sd)
 *   Fewspot Leopard                        3.7  whole 0.079 (4.2 sd; worst 0.011, 0.6 sd); leopard 0.13 (4.2 sd; worst 0.088, 2.9 sd)
 *   Snowcap                                4.1  whole 0.084 (4.2 sd; worst 0.03, 1.5 sd); leopard 0.13 (4.2 sd; worst 0.06, 1.9 sd)
 *   Leopard                               0.19  whole 0.018 (4.2 sd; worst 0.0052, 1.2 sd); leopard 0.11 (4.2 sd; worst 0.038, 1.4 sd)
 *   Blanket                               0.25  whole 0.021 (4.2 sd; worst 0.0069, 1.4 sd); leopard 0.12 (4.2 sd; worst 0.079, 2.7 sd)
 *   Varnish Roan                           3.2  whole 0.074 (4.2 sd; worst 0.027, 1.5 sd); leopard 0.12 (4.2 sd; worst 0.06, 2.1 sd)
 *   Light Snowflake Leopard               0.19  whole 0.018 (4.2 sd; worst 0.008, 1.9 sd); leopard 0.11 (4.2 sd; worst 0.054, 2.1 sd)
 *   Moderate Snowflake Leopard            0.27  whole 0.022 (4.2 sd; worst 0.012, 2.4 sd); leopard 0.13 (4.2 sd; worst 0.058, 1.8 sd)
 *   Heavy Snowflake Leopard               0.25  whole 0.021 (4.2 sd; worst 0.0097, 1.9 sd); leopard 0.13 (4.2 sd; worst 0.04, 1.3 sd)
 *   Light Frost Roan Varnish              0.23  whole 0.02 (4.2 sd; worst 0.007, 1.5 sd); leopard 0.12 (4.2 sd; worst 0.084, 2.8 sd)
 *   Moderate Frost Roan Varnish           0.34  whole 0.025 (4.2 sd; worst 0.0065, 1.1 sd); leopard 0.15 (4.1 sd; worst 0.046, 1.2 sd)
 *   Heavy Frost Roan Varnish              0.21  whole 0.019 (4.2 sd; worst 0.01, 2.2 sd); leopard 0.12 (4.2 sd; worst 0.055, 1.9 sd)
 *   Ivory Champagne                     0.0053  rare 0.15 (4.2 sd; worst 0.034, 1.0 sd); silver 0.12 (4.2 sd; worst 0.058, 2.0 sd)
 *   Ivory Dun Champagne                 0.0011  rare 0.15 (4.2 sd; worst 0.023, 0.7 sd); silver 0.12 (4.2 sd; worst 0.042, 1.5 sd)
 *   Sable Champagne                     0.0075  rare 0.037 (4.2 sd; worst 0.0092, 1.1 sd)
 *   Sable Champagne Dun                 0.0015  rare 0.037 (4.2 sd; worst 0.014, 1.6 sd)
 *   Sable Cream Champagne               0.0016  rare 0.036 (4.2 sd; worst 0.017, 2.0 sd)
 *   Sable Cream Dun Champagne          0.00033  rare 0.036 (4.2 sd; worst 0.01, 1.2 sd)
 *   Seal Brown Dunskin                     0.1  whole 0.013 (4.2 sd; worst 0.0063, 2.0 sd); rare 0.026 (4.2 sd; worst 0.0094, 1.5 sd); silver 0.031 (4.2 sd; worst 0.0093, 1.2 sd)
 *   Seal Brown Roan                       0.44  whole 0.028 (4.2 sd; worst 0.0077, 1.2 sd); rare 0.051 (4.2 sd; worst 0.018, 1.5 sd); silver 0.044 (4.2 sd; worst 0.015, 1.4 sd)
 *   Seal Buckskin                         0.49  whole 0.029 (4.2 sd; worst 0.019, 2.7 sd); rare 0.026 (4.2 sd; worst 0.0063, 1.0 sd); silver 0.031 (4.2 sd; worst 0.0092, 1.2 sd)
 *   Seal Dun                              0.45  whole 0.028 (4.2 sd; worst 0.01, 1.6 sd); rare 0.026 (4.2 sd; worst 0.008, 1.3 sd)
 *   Seal Perlino                          0.12  whole 0.014 (4.2 sd; worst 0.0038, 1.1 sd); rare 0.051 (4.2 sd; worst 0.013, 1.0 sd); silver 0.062 (4.2 sd; worst 0.023, 1.5 sd)
 *   Silver Ivory Champagne             0.00016  silver 0.14 (4.2 sd; worst 0.098, 2.9 sd)
 *   Silver Ivory Dun Champagne        0.000034  silver 0.14 (4.2 sd; worst 0.045, 1.3 sd)
 *   Silver Sable Champagne             0.00039  silver 0.045 (4.2 sd; worst 0.017, 1.5 sd)
 *   Silver Sable Cream Champagne      0.000084  silver 0.044 (4.2 sd; worst 0.022, 2.0 sd)
 *   Silver Sable Cream Dun Champagne  0.000017  silver 0.044 (4.2 sd; worst 0.03, 2.8 sd)
 *   Silver Sable Dun Champagne        0.000081  silver 0.045 (4.2 sd; worst 0.018, 1.7 sd)
 *   Silver Seal                           0.13  whole 0.015 (4.2 sd; worst 0.0057, 1.6 sd); silver 0.045 (4.2 sd; worst 0.016, 1.5 sd)
 *   Silver Seal Brown Dun                0.027  whole 0.0069 (4.2 sd; worst 0.0036, 2.2 sd); silver 0.045 (4.2 sd; worst 0.018, 1.7 sd)
 *   W20/w gene                             0.5  whole 0.03 (4.2 sd; worst 0.014, 2.0 sd)
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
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
 * Sample size: Leopard is now 59.525% of the leopard stream, and 0.15 points at 4 sampling deviations needs
 * 1,713,262 rolls for that, so the stream has 1,750,000 (was 900,000). No tolerance changed.
 *
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract: W20 and
 * Splash White 1 in one copy only in a new horse (0.5 and 5 percent). New contract: 0.4 and 0.1 percent for W20, 4.9 and 0.1
 * for Splash White 1; no more horses carry either gene, and no share of a name, a family or a pattern moves.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype, genericDefaults } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateMarkings } from '../services/markingGenerationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { isLethalCombination } from '../services/allelePairRules.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { shadeRollsFor } from './leopardShadeRolls.mjs';
import {
  grayShare,
  genotypeShares,
  flagShares,
  families,
  wholeNames,
  wholeRareNames,
  rareNames,
  silverNames,
  sealShades,
  leopardNames,
  sealRolling,
  shadeTable,
} from './americanIndianHorseCoatShares.mjs';
import { leopardGroup } from './leopardSpellings.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const seedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Indian Horse.txt');
const sigmas = 4.2;
const shadeCap = 0.15;
const familyCap = 0.3;
const sampleDeviation = (percent, count) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / count) * 100;
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

// Each stream: rolls, seeds (genotype, phenotype shade), and the loci it forces (each locus sums to 1).
const rareForced = {
  G_Gray: { 'g/g': 1 },
  W_DominantWhite: { 'w/w': 1 },
  Z_Silver: { 'n/n': 1 },
  LP_LeopardComplex: { 'lp/lp': 1 },
  Cr_Cream: { 'n/n': 0.34, 'n/Cr': 0.33, 'Cr/Cr': 0.33 },
  D_Dun: { 'nd2/nd2': 0.5, 'D/nd2': 0.5 },
  Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
  Ch_Champagne: { 'n/n': 0.5, 'Ch/n': 0.5 },
};
const streams = {
  whole: { rolls: 1000000, seeds: [20262701, 20262702], forced: {} },
  rare: { rolls: 600000, seeds: [20262703, 20262704], forced: rareForced },
  silver: { rolls: 400000, seeds: [20262705, 20262706], forced: { ...rareForced, Z_Silver: { 'Z/n': 1 } } },
  seal: {
    // Raised from 900,000 (Equoria-j6cg4): each of the six even shades is now a sixth of the family.
    rolls: 1000000,
    seeds: [20262707, 20262708],
    forced: {
      G_Gray: { 'g/g': 1 },
      W_DominantWhite: { 'w/w': 1 },
      Z_Silver: { 'n/n': 1 },
      LP_LeopardComplex: { 'lp/lp': 1 },
      E_Extension: { 'E/e': 0.5, 'E/E': 0.5 },
      A_Agouti: { 'At/a': 0.5, 'At/At': 0.5 },
      Cr_Cream: { 'n/n': 1 },
      D_Dun: { 'nd2/nd2': 1 },
      Rn_Roan: { 'rn/rn': 1 },
      Ch_Champagne: { 'n/n': 1 },
    },
  },
  leopard: {
    rolls: 1750000,
    seeds: [20262709, 20262710],
    forced: {
      G_Gray: { 'g/g': 1 },
      W_DominantWhite: { 'w/w': 1 },
      LP_LeopardComplex: { 'LP/lp': 1 },
      PATN1_Pattern1: { 'patn1/patn1': 0.273, 'PATN1/patn1': 0.727 },
    },
  },
};
const markingRolls = 100000;
const markingSeed = 20262711;

const patternFlags = ['hasTobiano', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isAppaloosa', 'isBrindle'];
// Evenly spaced shade rolls: the split is exact to 1/4200 of the color (0.024 points), with no sampling error.
const shadeSteps = 4200;
const shadeTolerance = 0.15;

const forcedProfile = (profile, forced) => {
  const copy = JSON.parse(JSON.stringify(profile));
  for (const [locus, weights] of Object.entries(forced)) {
    copy.alleleWeights[locus] = weights;
  }
  return copy;
};
const runStream = (profile, { rolls, seeds, forced }) => {
  const use = forcedProfile(profile, forced);
  const rng = seededRng(seeds[0]);
  const shadeRng = seededRng(seeds[1]);
  const names = new Map();
  const genotypes = new Map();
  const flags = new Map();
  let offList = 0;
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(use, rng);
    const phenotype = calculateBreedPhenotype(genotype, use, shadeRng);
    for (const locus of Object.keys(genotype)) {
      const pair = genotype[locus];
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
      let pairs = genotypes.get(locus);
      if (!pairs) {
        pairs = new Map();
        genotypes.set(locus, pairs);
      }
      pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
    }
    for (const flag of patternFlags) {
      if (phenotype[flag]) {
        flags.set(flag, (flags.get(flag) ?? 0) + 1);
      }
    }
    const name = phenotype.isGrey ? 'GREY' : phenotype.colorName;
    names.set(name, (names.get(name) ?? 0) + 1);
  }
  return { rolls, names, genotypes, flags, offList };
};
const shareOf = (stream, names) => (names.reduce((sum, n) => sum + (stream.names.get(n) ?? 0), 0) / stream.rolls) * 100;
const near = (label, share, percent, rolls, cap) =>
  expect([label, Math.abs(share - percent) < shareTolerance(percent, rolls, cap)]).toEqual([label, true]);
const unlisted = (stream, listed) => [...stream.names.keys()].filter(name => name !== 'GREY' && !listed.includes(name));
const firstNames = list => list.map(([name]) => name);
const everyWholeName = [...firstNames(wholeNames), ...wholeRareNames];

describe('American Indian Horse coat colors (Equoria-eawdh)', () => {
  let breedName;
  let profile;
  let defaultTrait;
  let whole;
  let rare;
  let silver;
  let seal;
  let leopard;
  let rabicanoHorses = 0;
  let sootyHorses = 0;
  let pangareHorses = 0;

  beforeAll(() => {
    ({
      name: breedName,
      profile,
      defaultTrait,
    } = parseBreedSourceFile(readFileSync(seedFile, 'utf8'), 'American Indian Horse.txt'));
    whole = runStream(profile, streams.whole);
    rare = runStream(profile, streams.rare);
    silver = runStream(profile, streams.silver);
    seal = runStream(profile, streams.seal);
    leopard = runStream(profile, streams.leopard);
    const rng = seededRng(markingSeed);
    for (let i = 0; i < markingRolls; i++) {
      const { modifiers } = generateMarkings(profile, 'Red Chestnut', rng, genericDefaults);
      rabicanoHorses += modifiers.isRabicano ? 1 : 0;
      sootyHorses += modifiers.isSooty ? 1 : 0;
      pangareHorses += modifiers.hasPangare ? 1 : 0;
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exact, and only listed genotypes roll', () => {
    expect(breedName).toBe('American Indian Horse');
    expect(defaultTrait).toBeTruthy();
    expect(whole.offList + rare.offList + silver.offList + seal.offList + leopard.offList).toBe(0);
  });

  it('drops W4, keeps W20 and every other listed pair, and adds no lethal pair', () => {
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    expect(profile.disallowedCombinations).toEqual({ O_FrameOvero: ['O/O'], W_DominantWhite: ['W4/W4'] });
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      for (const pair of pairs) {
        expect([locus, pair, isLethalCombination(locus, pair)]).toEqual([locus, pair, false]);
      }
    }
  });

  it('gives no starting horse rabicano and leaves sooty and pangare at 25 and 10 percent', () => {
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.12, pangare: 0.1, rabicano: 0 });
    expect(rabicanoHorses).toBe(0);
    near('sooty', (sootyHorses / markingRolls) * 100, 25, markingRolls, 1);
    near('pangare', (pangareHorses / markingRolls) * 100, 10, markingRolls, 1);
  });

  it('rolls every genotype at its seed weight on the whole breed (cap 0.3 points)', () => {
    for (const [locus, pair, percent] of genotypeShares) {
      const share = ((whole.genotypes.get(locus).get(pair) ?? 0) / whole.rolls) * 100;
      if (percent === 0) {
        expect([locus, pair, share]).toEqual([locus, pair, 0]);
      } else {
        near(`${locus} ${pair}`, share, percent, whole.rolls, familyCap);
      }
    }
  });

  it('rolls Tobiano, Frame, Sabino, Splash and Appaloosa at their gene shares, and never Brindle', () => {
    for (const [flag, percent] of flagShares) {
      near(flag, ((whole.flags.get(flag) ?? 0) / whole.rolls) * 100, percent, whole.rolls, familyCap);
    }
    expect([whole, rare, silver, seal, leopard].filter(stream => stream.flags.has('isBrindle'))).toEqual([]);
  });

  it('rolls gray at its share and every family of the whole breed within 0.3 points', () => {
    near('gray', shareOf(whole, ['GREY']), grayShare, whole.rolls, familyCap);
    for (const { label, names, percent } of families) {
      near(label, shareOf(whole, names), percent, whole.rolls, familyCap);
    }
  });

  it('rolls every coat of 0.01 percent or more on the whole breed within 0.15 points, and never a white horse', () => {
    for (const [name, percent] of wholeNames) {
      near(name, shareOf(whole, [name]), percent, whole.rolls, shadeCap);
    }
    expect(unlisted(whole, everyWholeName)).toEqual([]);
    expect(shareOf(whole, ['Dominant White', 'Dominant White Sabino'])).toBe(0);
  });

  it('rolls every coat the rare-gene stream (Cream in thirds; Dun, Roan, Champagne each half) can name, within 0.15 points', () => {
    for (const [name, percent] of rareNames) {
      near(name, shareOf(rare, [name]), percent, rare.rolls, shadeCap);
    }
    expect(unlisted(rare, firstNames(rareNames))).toEqual([]);
  });

  it('rolls every coat the Silver stream (every founder carries Silver) can name, within 0.15 points', () => {
    for (const [name, percent] of silverNames) {
      near(name, shareOf(silver, [name]), percent, silver.rolls, shadeCap);
    }
    expect(unlisted(silver, firstNames(silverNames))).toEqual([]);
  });

  it('rolls each of the six Seal Brown shades at one sixth of the family (forced Seal Brown loci)', () => {
    expect(sealShades).toHaveLength(6);
    for (const [name, percent] of sealShades) {
      near(name, shareOf(seal, [name]), percent, seal.rolls, shadeCap);
    }
    expect(unlisted(seal, firstNames(sealShades))).toEqual([]);
  });

  it('rolls all eleven coats one Leopard copy can give at their shares, and no other', () => {
    // Together they still have the whole share Leopard had (Q-DESK-1284 A).
    expect(leopardNames).toHaveLength(11);
    near('Leopard group', shareOf(leopard, leopardGroup), 59.525, leopard.rolls, shadeCap);
    near('Leopard group', shareOf(whole, leopardGroup), 1.81675, whole.rolls, shadeCap);
    for (const [name, percent] of leopardNames) {
      near(name, shareOf(leopard, [name]), percent, leopard.rolls, shadeCap);
    }
    expect(unlisted(leopard, firstNames(leopardNames))).toEqual([]);
  });

  it('has a shade check for every shade entry of the seed except plain Dominant White, which no founder or foal can show', () => {
    expect(shadeTable.map(([color]) => color).sort()).toEqual(
      Object.keys(profile.shadeBias)
        .filter(color => color !== 'Dominant White')
        .sort(),
    );
  });

  it.each(shadeTable)(
    'rolls the %s shades at their weights (within 0.15 points of the color)',
    (color, loci, expected) => {
      const genotype = { ...genericDefaults, ...loci };
      const counts = new Map();
      const rollsAt = shadeRollsFor(color, genotype, profile);
      for (let i = 0; i < shadeSteps; i++) {
        const phenotype = calculateBreedPhenotype(genotype, profile, rollsAt((i + 0.5) / shadeSteps));
        // Dark Chestnut has two owner names; where the roll lands inside that shade picks between them.
        const name = phenotype.colorName === 'Liver Chestnut' ? 'Dark Chestnut' : phenotype.colorName;
        const key = phenotype.shade === 'standard' ? name : `${name} / ${phenotype.shade}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      expect([...counts.keys()].sort()).toEqual(Object.keys(expected).sort());
      for (const [key, percent] of Object.entries(expected)) {
        const share = (counts.get(key) / shadeSteps) * 100;
        expect([color, key, Math.abs(share - percent) < shadeTolerance]).toEqual([color, key, true]);
      }
    },
  );

  it('keeps every tolerance at or under its cap and at 4 sampling deviations or more', () => {
    const checks = [
      ...genotypeShares
        .filter(([, , percent]) => percent > 0)
        .map(([locus, pair, percent]) => [`${locus} ${pair}`, percent, whole.rolls, familyCap]),
      ...flagShares.map(([flag, percent]) => [flag, percent, whole.rolls, familyCap]),
      ['gray', grayShare, whole.rolls, familyCap],
      ...families.map(({ label, percent }) => [label, percent, whole.rolls, familyCap]),
      ...wholeNames.map(([name, percent]) => [name, percent, whole.rolls, shadeCap]),
      ...rareNames.map(([name, percent]) => [`rare ${name}`, percent, rare.rolls, shadeCap]),
      ...silverNames.map(([name, percent]) => [`silver ${name}`, percent, silver.rolls, shadeCap]),
      ...sealShades.map(([name, percent]) => [`seal ${name}`, percent, seal.rolls, shadeCap]),
      ...leopardNames.map(([name, percent]) => [`leopard ${name}`, percent, leopard.rolls, shadeCap]),
    ];
    expect(checks.filter(([, percent, rolls, cap]) => deviationsInTolerance(percent, rolls, cap) < 4)).toEqual([]);
  });

  it('would fail if the W20 weight were halved or doubled', () => {
    const [, , percent] = genotypeShares.find(([locus, pair]) => locus === 'W_DominantWhite' && pair === 'W20/w');
    expect(percent / 2).toBeGreaterThan(shareTolerance(percent, whole.rolls, familyCap));
  });

  it('names every Seal Brown coat the real namer can produce here: a name added to the namer fails until it is listed', () => {
    const named = new Set();
    const { Cr_Cream, D_Dun, Ch_Champagne, Z_Silver } = profile.allowedAlleles;
    const combos = [Cr_Cream, D_Dun, Ch_Champagne, Z_Silver, ['At/a', 'At/At'], [false, true]].reduce(
      (list, choices) => list.flatMap(combo => choices.map(choice => [...combo, choice])),
      [[]],
    );
    for (const [cream, dun, champagne, silverPair, agouti, roanShows] of combos) {
      const genotype = {
        ...genericDefaults,
        E_Extension: 'E/e',
        A_Agouti: agouti,
        Cr_Cream: cream,
        D_Dun: dun,
        Ch_Champagne: champagne,
        Z_Silver: silverPair,
      };
      expect(getBaseColor(genotype)).toBe('sealBrown');
      named.add(dilutedColorName(genotype, roanShows));
    }
    expect([...named].sort()).toEqual(['Seal Brown', ...sealRolling].sort());
  });

  it.each(sealRolling)('rolls the Seal Brown modifier %s at its own share', name => {
    const inRare = rareNames.find(([coat]) => coat === name);
    const [stream, found] = inRare ? [rare, inRare] : [silver, silverNames.find(([coat]) => coat === name)];
    expect(found).toBeDefined();
    near(name, shareOf(stream, [name]), found[1], stream.rolls, shadeCap);
    expect(stream.names.get(name)).toBeGreaterThan(0);
  });
});
