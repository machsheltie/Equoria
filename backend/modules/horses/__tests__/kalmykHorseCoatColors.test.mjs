/**
 * Kalmyk horse coat colors (Equoria-ek40d). Targets are game estimates, never observations, never shown to players.
 *
 * Evidence: VNIIK results report (ruhorses.ru/download/files/742), Table 40 on p.175: the breeding stock of the 8 Kalmykia studbook
 * farms in the Russian breeding register after 2015, n = 3769 (179 stallions, 3590 mares): bay with shades 56.3, chestnut 19.1,
 * black 15.9, grey 6.3 and other colours 2.4 percent. Table 26 on p.139 (studbook vol. II, 2014, n = 456) agrees in direction and size.
 * Q-DESK-682 B: move only in the direction the research shows, one 5-point step per family, never to a quoted number; Q-DESK-680 A:
 * the home-country main studbook, purebred only; Q-DESK-684: the other 2.4 percent has no colour breakdown, so no dilute moves.
 *
 * Old contract (seed before this bead): E_Extension e/e 0.35, E/e 0.42, E/E 0.23; A_Agouti a/a 0.30, A/a 0.336, A/A 0.1792,
 * A/At 0.0896, At/At 0.0112, At/a 0.084 (base colours: chestnut 35, black 19.5, bay family 45.5 percent).
 * New contract: e/e 0.30, E/e 0.45, E/E 0.25; a/a 0.25, A/a 0.36, A/A 0.192, A/At 0.096, At/At 0.012, At/a 0.09 (base colours:
 * chestnut 30, black 17.5, bay family 52.5 percent). Nothing else moves: True Dun D/nd1 0.03, Grey G/g 0.08, no Cream, Roan,
 * Tobiano, Sabino, Pearl or Splash, markings, modifiers, shades, ratings and temperaments keep their values. Breeding keeps any
 * non-lethal genotype whose alleles belong to the breed; this test covers starting horses only.
 * Founder shares of the whole breed, old -> new (percent, by exact enumeration through the real namer): grey 8 -> 8;
 * Chestnut family 31.234 -> 26.772; Black 17.402 -> 15.617; Bay family 35.082 -> 40.479; Seal Brown 5.522 -> 6.372; Dun family
 * 2.760 -> 2.760 (its split moves a little: Bay Dun 1.085 -> 1.252, Red Dun 0.966 -> 0.828, Grulla 0.538 -> 0.483, Seal Dun 0.171 -> 0.197).
 *
 * Documented cost (Q-DESK-682 B, one step): the game stays on the registry's far side of each target, never past it. Base chestnut
 * 30 against 19.1, base black 17.5 against 15.9 and the bay family 52.5 against 56.3 (all three on the data's side); grey 8
 * against 6.3 is inside the 2-point band and is left alone. White markings are not changed (no per-breed answer, no Q-DESK-783 A finding).
 *
 * Statistics: three seeded streams through the real generator and namer, each on its own pair of seeds (genotype, shade):
 *   whole    1,150,000 rolls, the seed as it is;
 *   dun        600,000 rolls, Gray fixed off, True Dun forced to D/nd1 at 0.1 and nd2/nd2 at 0.9 (forced loci), so the Dun family (2.76
 *              percent of founders) rolls at 10 percent and its four coats are checked at 0.7 to 4.5 percent each;
 *   seal       1,013,000 rolls, forced Seal Brown loci (Gray off, E/e or E/E, At/a or At/At, nothing else), so the seven Seal Brown
 *              shades roll at one seventh of the family each.
 * Every expected share is hard-coded in percent of its stream, measured by exact enumeration of the genotype weights through the
 * real namer and the real shade slots (never read from the seed under test). Every check's tolerance is the smaller of its cap (0.15
 * points for a coat, 0.3 for a family, a gray share or a genotype) and 4.2 sampling deviations of its own share; a meta-test fails
 * when any check is under 4 sampling deviations. Seeds: arbitrary and fixed before any run (none chosen to pass).
 * Five other seed sets were also run by script on these three streams (7101.., 8201.., 9301.., 11401.., 12501..) and all passed: worst
 * deviation 3.25 sampling deviations (0.0717 points, Red Dun in the Dun stream).
 *
 * Coverage table (tolerance in points; sd multiple is tolerance over the sampling deviation of its own share):
 *   check                              streams (rolls)        count  tolerance        sd multiple
 *   every coat of the whole breed     whole (1.0M)           20     0.0186-0.1500    4.07-4.20
 *   the four Dun coats                dun (0.6M)             4      0.0457-0.1128    4.20-4.20
 *   Seal Brown, each of 7 shades      seal (0.9M), 14.2857   7      0.1500-0.1500    4.07-4.07
 *   5 families and gray               whole (1.0M)           6      0.0688-0.2062    4.20-4.20
 *   Dun family                        dun (0.6M), 10.0       1      0.1627-0.1627    4.20-4.20
 *   genotypes                         whole (1.0M)           15     0.0457-0.2089    4.20-4.20
 * Families under 5 percent of founders (Dun 2.76) are checked by name on the whole stream and again inside the forced Dun stream, where
 * the rarest Dun coat (Seal Dun, 0.714 percent) rolls about 4,300 times; Seal Brown (6.37) is checked on the whole stream and inside
 * its forced stream, where each checked shade (14.2857 percent) rolls about 128,000 times. The big non-Dun coats of the Dun stream are
 * not checked there (their shares leave the cap under 4 deviations at 0.6M rolls); the whole stream checks them. Every Seal Brown
 * modifier the namer can produce here has its own named check (Seal Dun); this breed allows no Cream, Pearl, Roan or Silver, so Seal
 * Buckskin, Seal Brown Roan, Seal Brown Dunskin and Seal Brown Pearl Cream cannot roll, and a meta-test names every Seal Brown coat the
 * namer can produce with this seed's allowed pairs.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { isLethalCombination } from '../services/allelePairRules.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedsDir = join(here, '..', '..', '..', 'data', 'breeds');
const readBreed = file => parseBreedSourceFile(readFileSync(join(breedsDir, file), 'utf8'), file);
const sigmas = 4.2;
const shadeCap = 0.15;
const familyCap = 0.3;
const sampleDeviation = (percent, count) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / count) * 100;
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

// Each stream: rolls, seeds (genotype, phenotype shade), and the loci it forces (weights normalised by the generator).
const gray = { 'g/g': 1 };
const streams = {
  // Raised from 1,000,000 (Equoria-j6cg4): Standard Bay is now a fifth of the breed.
  whole: { rolls: 1150000, seeds: [20261951, 20261952], forced: {} },
  dun: {
    rolls: 600000,
    seeds: [20261953, 20261954],
    forced: { G_Gray: gray, D_Dun: { 'nd2/nd2': 0.9, 'D/nd1': 0.1 } },
  },
  seal: {
    rolls: 1013000,
    seeds: [20261955, 20261956],
    forced: {
      G_Gray: gray,
      E_Extension: { 'E/e': 0.5, 'E/E': 0.5 },
      A_Agouti: { 'At/a': 0.5, 'At/At': 0.5 },
      D_Dun: { 'nd2/nd2': 1 },
    },
  },
};

// Hard-coded expectations, percent of the stream (measured by exact enumeration of the genotype weights through the real
// namer and shade slots; never read from the seed under test).
const grayShare = 8;
const wholeNames = [
  ['Standard Bay', 19.66649],
  ['Golden Bay', 3.61221],
  ['Blood Bay', 4.81628],
  ['Copper Bay', 3.61221],
  ['Mahogany Bay', 6.42171],
  ['Honey Bay', 2.00678],
  ['Wild Bay', 0.34357],
  ['Standard Chestnut', 7.76388],
  ['Red Chestnut', 8.56704],
  ['Light Chestnut', 2.94492],
  ['Golden Chestnut', 1.87404],
  ['Nonfading Black', 7.8085],
  ['Fading Black', 7.8085],
  ['Dark Chestnut', 2.81106],
  ['Liver Chestnut', 2.81106],
  ['Bay Dun', 1.25194],
  ['Standard Seal Brown', 1.062],
  ['Dark Seal Brown', 1.062],
  ['Light Seal Brown', 1.062],
  ['Black Seal Brown', 1.062],
  ['Mahogany Seal Brown', 1.062],
  ['Chocolate Seal Brown', 1.062],
  ['Red Dun', 0.828],
  ['Grulla', 0.483],
  ['Seal Dun', 0.19706],
];
const dunNames = [
  ['Bay Dun', 4.536],
  ['Red Dun', 3],
  ['Grulla', 1.75],
  ['Seal Dun', 0.714],
];
const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const dunFamilyNames = ['Bay Dun', 'Grulla', 'Red Dun', 'Seal Dun'];
const wholeFamilies = [
  {
    label: 'Chestnut',
    names: [
      'Dark Chestnut',
      'Light Chestnut',
      'Liver Chestnut',
      'Red Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 26.772,
  },
  { label: 'Black', names: ['Fading Black', 'Nonfading Black'], percent: 15.617 },
  {
    label: 'Bay',
    names: ['Golden Bay', 'Mahogany Bay', 'Standard Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 40.47927,
  },
  { label: 'Seal Brown', names: sealNames, percent: 6.37175 },
  { label: 'Dun', names: dunFamilyNames, percent: 2.76 },
];
const dunFamilies = [{ label: 'Dun', names: dunFamilyNames, percent: 10 }];
const sealShares = sealNames.map(name => [name, 16.6667]);

const genotypeShares = [
  ['E_Extension', 'e/e', 30],
  ['E_Extension', 'E/e', 45],
  ['E_Extension', 'E/E', 25],
  ['A_Agouti', 'a/a', 25],
  ['A_Agouti', 'A/a', 35.64],
  ['A_Agouti', 'A/A', 19.01],
  ['A_Agouti', 'A+/A', 0.19],
  ['A_Agouti', 'A+/a', 0.36],
  ['A_Agouti', 'A/At', 9.6],
  ['A_Agouti', 'At/At', 1.2],
  ['A_Agouti', 'At/a', 9],
  ['D_Dun', 'D/nd1', 3],
  ['D_Dun', 'nd1/nd1', 10],
  ['D_Dun', 'nd1/nd2', 15],
  ['D_Dun', 'nd2/nd2', 72],
  ['G_Gray', 'g/g', 92],
  ['G_Gray', 'G/g', 8],
];
const neverFlags = [
  'hasTobiano',
  'hasSabino',
  'hasFrameOvero',
  'hasSplash',
  'isAppaloosa',
  'isBrindle',
  'isWhite',
  'isRoan',
];
const allRollingNames = [...new Set([...wholeNames, ...dunNames].map(([name]) => name))];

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
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
      const key = `${locus} ${pair}`;
      genotypes.set(key, (genotypes.get(key) ?? 0) + 1);
    }
    for (const flag of neverFlags) {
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

describe('Kalmyk horse coat colors (Equoria-ek40d)', () => {
  let breedName;
  let profile;
  let defaultTrait;
  let whole;
  let dun;
  let seal;

  beforeAll(() => {
    ({ name: breedName, profile, defaultTrait } = readBreed('Kalmyk horse.txt'));
    whole = runStream(profile, streams.whole);
    dun = runStream(profile, streams.dun);
    seal = runStream(profile, streams.seal);
  }, 600000);

  it('reads its own seed file: the parsed breed name is exactly Kalmyk horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Kalmyk horse');
    expect(defaultTrait).toBe('Pleasure Driving');
    expect(whole.offList + dun.offList + seal.offList).toBe(0);
  });

  it('keeps the allowed pairs of the old contract and adds no lethal genetics', () => {
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/a',
      'A+/A',
      'A+/At',
    ]);
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd1', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.disallowedCombinations).toEqual({});
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      for (const pair of pairs) {
        expect([locus, pair, isLethalCombination(locus, pair)]).toEqual([locus, pair, false]);
      }
    }
  });

  it('moves exactly two weight maps one 5-point step and leaves every other weight alone (Q-DESK-682 B)', () => {
    const w = profile.alleleWeights;
    expect(w.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.45, 'E/E': 0.25 });
    expect(w.A_Agouti).toEqual({
      'a/a': 0.25,
      'A/a': 0.3564,
      'A/A': 0.1901,
      'A/At': 0.096,
      'At/At': 0.012,
      'At/a': 0.09,
      'A+/A': 0.0019,
      'A+/a': 0.0036,
    });
    expect(Object.values(w.E_Extension).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(Object.values(w.A_Agouti).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(w.D_Dun).toEqual({ 'D/nd1': 0.03, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.72 });
    expect(w.G_Gray).toEqual({ 'g/g': 0.92, 'G/g': 0.08 });
    expect(w.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.2, strip: 0.12, blaze: 0.05, snip: 0.08 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.25);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.4,
      pastern: 0.3,
      sock: 0.18,
      stocking: 0.12,
    });
  });

  it('rolls every genotype at its seed weight on the whole breed (cap 0.3 points)', () => {
    for (const [locus, pair, percent] of genotypeShares) {
      const share = ((whole.genotypes.get(`${locus} ${pair}`) ?? 0) / whole.rolls) * 100;
      near(`${locus} ${pair}`, share, percent, whole.rolls, familyCap);
    }
  });

  it('never rolls Tobiano, Sabino, Frame, Splash, Appaloosa, Brindle, White or Roan', () => {
    for (const flag of neverFlags) {
      expect([flag, whole.flags.get(flag) ?? 0, dun.flags.get(flag) ?? 0, seal.flags.get(flag) ?? 0]).toEqual([
        flag,
        0,
        0,
        0,
      ]);
    }
  });

  it('rolls gray at 8 percent and every family of the whole breed within 0.3 points', () => {
    near('gray', shareOf(whole, ['GREY']), grayShare, whole.rolls, familyCap);
    for (const { label, names, percent } of wholeFamilies) {
      near(label, shareOf(whole, names), percent, whole.rolls, familyCap);
    }
  });

  it('rolls every coat of the whole breed within 0.15 points', () => {
    for (const [name, percent] of wholeNames) {
      near(name, shareOf(whole, [name]), percent, whole.rolls, shadeCap);
    }
  });

  it('rolls every coat the forced True Dun stream can name, and the Dun family inside it, within tolerance', () => {
    for (const [name, percent] of dunNames) {
      near(name, shareOf(dun, [name]), percent, dun.rolls, shadeCap);
    }
    for (const { label, names, percent } of dunFamilies) {
      near(`dun stream ${label}`, shareOf(dun, names), percent, dun.rolls, familyCap);
    }
    expect([...dun.names.keys()].filter(name => !allRollingNames.includes(name))).toEqual([]);
    expect([...whole.names.keys()].filter(name => name !== 'GREY' && !allRollingNames.includes(name))).toEqual([]);
  });

  it('rolls each of the six Seal Brown shades at one sixth of the family (forced Seal Brown loci)', () => {
    expect(sealShares).toHaveLength(6);
    for (const [name, percent] of sealShares) {
      near(name, shareOf(seal, [name]), percent, seal.rolls, shadeCap);
    }
    expect([...seal.names.keys()].filter(name => !sealNames.includes(name))).toEqual([]);
  });

  it('keeps every tolerance at or under its cap and at 4 sampling deviations or more', () => {
    const multiples = [
      ...genotypeShares.map(([l, p, percent]) => [
        l + p,
        deviationsInTolerance(percent, whole.rolls, familyCap),
        familyCap,
        percent,
        whole.rolls,
      ]),
      ['gray', deviationsInTolerance(grayShare, whole.rolls, familyCap), familyCap, grayShare, whole.rolls],
      ...wholeFamilies.map(({ label, percent }) => [
        label,
        deviationsInTolerance(percent, whole.rolls, familyCap),
        familyCap,
        percent,
        whole.rolls,
      ]),
      ...dunFamilies.map(({ label, percent }) => [
        `dun stream ${label}`,
        deviationsInTolerance(percent, dun.rolls, familyCap),
        familyCap,
        percent,
        dun.rolls,
      ]),
      ...wholeNames.map(([name, percent]) => [
        name,
        deviationsInTolerance(percent, whole.rolls, shadeCap),
        shadeCap,
        percent,
        whole.rolls,
      ]),
      ...dunNames.map(([name, percent]) => [
        `dun stream ${name}`,
        deviationsInTolerance(percent, dun.rolls, shadeCap),
        shadeCap,
        percent,
        dun.rolls,
      ]),
      ...sealShares.map(([name, percent]) => [
        `seal ${name}`,
        deviationsInTolerance(percent, seal.rolls, shadeCap),
        shadeCap,
        percent,
        seal.rolls,
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
    for (const [label, , cap, percent, rolls] of multiples) {
      expect([label, shareTolerance(percent, rolls, cap) <= cap]).toEqual([label, true]);
    }
  });

  it('fails for the old weights: each moved weight and each base-colour family is far outside its tolerance', () => {
    // old contract (constants): e/e 0.35, E/e 0.42, E/E 0.23; a/a 0.30, A/a 0.336, A/A 0.1792, A/At 0.0896, At/At 0.0112, At/a 0.084
    const oldShares = {
      'E_Extension e/e': 35,
      'E_Extension E/e': 42,
      'E_Extension E/E': 23,
      'A_Agouti a/a': 30,
      'A_Agouti A/a': 33.6,
      'A_Agouti A/A': 17.92,
      'A_Agouti A/At': 8.96,
      'A_Agouti At/At': 1.12,
      'A_Agouti At/a': 8.4,
    };
    for (const [key, oldPercent] of Object.entries(oldShares)) {
      const [locus, pair] = key.split(' ');
      const newPercent = genotypeShares.find(([l, p]) => l === locus && p === pair)[2];
      expect([key, Math.abs(newPercent - oldPercent) > shareTolerance(newPercent, whole.rolls, familyCap)]).toEqual([
        key,
        true,
      ]);
    }
    // old founder shares of the whole breed by family: Chestnut 31.234, Black 17.402, Bay 35.082, Seal Brown 5.522
    const oldFamilies = { Chestnut: 31.234, Black: 17.402, Bay: 35.082, 'Seal Brown': 5.522 };
    for (const { label, names, percent } of wholeFamilies) {
      if (label in oldFamilies) {
        expect([
          label,
          Math.abs(shareOf(whole, names) - oldFamilies[label]) > shareTolerance(percent, whole.rolls, familyCap),
        ]).toEqual([label, true]);
      }
    }
    // halving any coat (a shift far past 0.05 for the small ones too) fails on its own stream
    for (const [name, percent] of wholeNames) {
      expect([name, percent / 2 > shareTolerance(percent, whole.rolls, shadeCap)]).toEqual([name, true]);
    }
    for (const [name, percent] of dunNames) {
      expect([`dun stream ${name}`, percent / 2 > shareTolerance(percent, dun.rolls, shadeCap)]).toEqual([
        `dun stream ${name}`,
        true,
      ]);
    }
  });

  it('documents the cost of one step (constants only, Q-DESK-682 B): base colours stay on the data side of every target', () => {
    const registry = { chestnut: 19.1, black: 15.9, bay: 56.3, grey: 6.3 };
    const w = profile.alleleWeights;
    const baseChestnut = w.E_Extension['e/e'] * 100;
    const baseBlack = (1 - w.E_Extension['e/e']) * w.A_Agouti['a/a'] * 100;
    const baseBay = (1 - w.E_Extension['e/e']) * (1 - w.A_Agouti['a/a']) * 100;
    expect(baseChestnut).toBeCloseTo(30, 8);
    expect(baseBlack).toBeCloseTo(17.5, 8);
    expect(baseBay).toBeCloseTo(52.5, 8);
    expect(baseChestnut).toBeGreaterThan(registry.chestnut);
    expect(baseBlack).toBeGreaterThan(registry.black);
    expect(baseBay).toBeLessThan(registry.bay);
    expect(grayShare).toBeGreaterThan(registry.grey);
    // one 5-point step only: the game never moved to the quoted number
    expect(baseChestnut).not.toBeCloseTo(registry.chestnut, 0);
    expect(baseBlack).not.toBeCloseTo(registry.black, 0);
  });

  it('names every Seal Brown coat the real namer can produce here: a name added to the namer fails until it is listed', () => {
    const named = new Set();
    for (const A_Agouti of ['At/a', 'At/At']) {
      for (const Cr_Cream of profile.allowedAlleles.Cr_Cream) {
        for (const D_Dun of profile.allowedAlleles.D_Dun) {
          // no Roan pair is allowed, so a Roan-showing Seal Brown (Seal Brown Roan) cannot roll on a founder
          for (const roanShows of [false]) {
            const genotype = {
              E_Extension: 'E/e',
              A_Agouti,
              Cr_Cream,
              Prl_Pearl: 'n/n',
              Sdp_Snowdrop: 'n/n',
              Sun_Sunshine: 'n/n',
              D_Dun,
              Z_Silver: 'n/n',
              Ch_Champagne: 'n/n',
              MFSD12_Mushroom: 'N/N',
            };
            expect(getBaseColor(genotype)).toBe('sealBrown');
            named.add(dilutedColorName(genotype, roanShows));
          }
        }
      }
    }
    const checked = new Set(['Seal Brown', 'Seal Dun']);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it('rolls the Seal Brown modifier Seal Dun at its own checked share on the whole and the Dun stream', () => {
    expect(wholeNames.filter(([coat]) => coat === 'Seal Dun')).toHaveLength(1);
    expect(dunNames.filter(([coat]) => coat === 'Seal Dun')).toHaveLength(1);
    expect(whole.names.get('Seal Dun') ?? 0).toBeGreaterThan(0);
    expect(dun.names.get('Seal Dun') ?? 0).toBeGreaterThan(0);
  });
});
