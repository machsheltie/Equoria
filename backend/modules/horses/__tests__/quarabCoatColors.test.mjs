/**
 * Quarab coat colors (Equoria-zztft). Targets are game estimates, never observations, never shown to players.
 *
 * Owner ruling Q-DESK-946 C (2026-12-18): the Quarab is an approved crossbreed like the Welara (Q-DESK-813). It carries
 * everything the American Quarter Horse and the Arabian seed files carry, an explicit exception to Q-DESK-760, so the
 * two parent seeds are the evidence here, not outside sources.
 *
 * Old contract (seed before this bead): Cream n/n and n/Cr (0.89 / 0.11), True Dun D/nd1, nd1/nd1, nd1/nd2, nd2/nd2,
 * Gray g/g and G/g (0.82 / 0.18), Roan rn/rn and Rn/rn (0.97 / 0.03); no Champagne, Pearl, dominant white, Frame, Sabino,
 * Splash or double-copy pair; shade families for the plain coats only.
 * New contract: every allowed pair of the Quarter Horse and the Arabian is allowed (union per locus: Cr/Cr, D/D, D/nd2,
 * G/G, Rn/Rn, Ch/n, Ch/Ch, W3/w, W4/w, W20/w, W20/W20, O/n, SB1/n, SW1/n, SW1/SW1, n/prl, prl/prl, cr/prl). Tobiano stays
 * to/to only because neither parent carries it, so no Quarab is born Tobiano. O/O is not allowed (lethal white overo, the
 * Quarter Horse lists only O/n) and the Quarter Horse's W4/W4 rule is kept in disallowedCombinations. Each gene new to the
 * Quarab starts at 0.005, about 1 in 200 founders (Q-DESK-681 A): Ch/n, W3/w, W4/w, W20/w, O/n, SB1/n, SW1/n, n/prl, with
 * the rest of each locus carved in proportion. The other new pairs (Cr/Cr, D/D, D/nd2, G/G, Rn/Rn, Ch/Ch, W20/W20,
 * SW1/SW1, prl/prl, cr/prl) are allowed at weight 0: they come only from breeding. No existing weight, white marking,
 * modifier, rating or temperament moves. Shade families the Quarter Horse has and the Quarab lacked are added with the
 * Quarter Horse's shade weights. Q-DESK-752/684 research items: none (every added gene has a parent-breed source here).
 *
 * Equoria-0r2eu (the Quarter Horse's colors changed, and the union above follows it). Old contract: W4/w 0.005, w/w 0.985,
 * no Silver, Splash White 1 only, 1 percent white. New contract: W4 out; Silver Z/n, W10, W22, SW2, SW3 and SW6 at 0.005
 * each (w/w 0.98, splash n/n 0.98, Z n/n 0.995), so white is 1.5 percent, Splash 2 percent and Silver shows on 0.28
 * percent; no other weight moves. Silver shade sets added. The rare and Seal Brown streams keep Silver off; a new stream
 * checks it.
 * Breeding keeps any non-lethal genotype whose alleles belong to the breed; this test covers starting horses only.
 * Frame, Sabino and Splash are flags on the horse, not coat names, so they are checked as flag shares.
 *
 * Statistics: four seeded streams through the real generator and namer, each on its own pair of seeds (genotype, shade):
 *   whole    1,000,000 rolls, the seed as it is;
 *   rare       800,000 rolls, Gray, White and Silver fixed off, and Cream, True Dun, Roan, Champagne and Pearl each forced
 *              to "absent or one copy" at one half, so every rare family and every combination of them rolls (forced loci);
 *   silver     600,000 rolls, the rare stream with every founder carrying one Silver (forced loci);
 *   seal       900,000 rolls, forced Seal Brown loci (Gray, White and Silver off, E/e or E/E, At/a or At/At, nothing else),
 *              so the six Seal Brown shades roll at one sixth of the family each;
 *   shades       4,200 evenly spaced shade rolls of one fixed genotype for each of the 44 shade entries (no sampling error),
 *              checking the shade stored beside the name too, against the hard-coded splits in quarabCoatShades.mjs.
 * Every expected share is hard-coded in percent of its stream, measured by exact enumeration of the genotype weights through
 * the real namer and the real shade slots (never read from the seed under test). Every check's tolerance is the smaller of its
 * cap (0.15 points for a coat, 0.3 for a family, a gray share, a flag or a genotype) and 4.2 sampling deviations of its own
 * share; a meta-test fails when any check is under 4 sampling deviations. Seeds: arbitrary and fixed before any run (none
 * chosen to pass); five other seed sets (seed + 11000 ... 55000) were run by script on these loops over 237 checks, none
 * failed; largest deviation 0.0946 points (2.56 sd), largest in sampling deviations 3.30 (0.0240 points).
 *
 * Coverage table (tolerance in points; sd multiple is tolerance over the sampling deviation of its own share):
 *   check                              streams (rolls)        count  tolerance        sd multiple
 *   every coat of 0.01% or more        whole (1.0M)             54   0.0046-0.138     4.20-4.20
 *   every coat the rare stream names   rare (0.8M)              67   0.012-0.114      4.20-4.20
 *   every coat the Silver stream names silver (0.6M)            52   0.018-0.125      4.20-4.20
 *   Seal Brown, each of 6 shades       seal (0.9M), 16.6667     6    0.150-0.150      4.07-4.07
 *   14 families and gray               whole (1.0M)             15   0.0088-0.194     4.20-4.20
 *   every genotype with a weight       whole (1.0M)             39   0.030-0.207      4.20-4.20
 *   each shade of all 44 shade entries shades (4,200 each)     129   0.150            exact; worst off 0.0087
 * Families under 5 percent of founders (Dun 1.55, White 1.50, Roan 2.40, Champagne 0.40, Pearl 0.04, Palomino 2.51, Smoky Black
 * 1.46, Buckskin 3.77, Silver 0.28, Seal Brown 4.83, Seal Buckskin 0.60) are checked by name on the whole stream and again inside
 * a forced-loci stream, where the rarest checked coat (Chocolate Seal Brown, 0.06375%) still rolls 500 or more times.
 * Every Seal Brown modifier the namer can produce here has its own named check (Seal Buckskin, Seal Brown Roan, Seal Dun,
 * Seal Brown Dunskin, Seal Brown Pearl Cream, Sable Champagne, Sable Champagne Dun, Sable Cream Champagne, Sable Cream Dun
 * Champagne, Sable Cream Pearl Champagne, Ivory Dun Champagne, Silver Seal, Silver Seal Brown Dun, Silver Sable Champagne,
 * Silver Sable Dun Champagne, Silver Sable Cream Champagne, Silver Sable Cream Dun Champagne, Silver Ivory Champagne, Silver
 * Ivory Dun Champagne); the ones only breeding can name never roll on a founder.
 * Halving or doubling any 0.005 weight moves its genotype share by 0.25 or 0.5 points against a 0.03 tolerance, and each named
 * coat's share by at least half of itself against 4.2 sampling deviations (tested below).
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream; every shade of every
 * color rolls, Wild Bay is rare and counted inside bay, and all 118 shade entries are checked, not 44. Color totals stay.
 *
 * Light, standard and dark (Equoria-2zivy; owner rulings Q-DESK-810 and 2026-12-22, every shade; they authorise changing
 * the shade table this test reads). Old contract: Silver Seal, Silver Smoky Black and the seven Silver champagnes had older
 * words. New contract: light, standard and dark; the colors are as common as they were.
 *
 * Brindle (Equoria-nmnbp; owner ruling Q-DESK-1207 B with Q-DESK-946 C, the
 * Quarab carries everything its two parents carry; it authorises changing this test). Old contract: this
 * breed is never brindle. New contract: extremely rarely it is. Brindle replaces the coat name of a horse that is not white, so
 * on the whole stream every coat and family that is not gray or white is 0.995 of what it was, and no tolerance moves. The
 * forced streams keep Brindle off, as they keep Gray and White off, so their shares stand.
 *
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
 * a new horse has one Cream, W20, Splash 1 or Pearl at most; two are for foals, and the six Seal Brown coats that need two of
 * Cream or Pearl never roll. New contract: 0.32 percent of new horses have two Creams, 0.1 percent each two of the other
 * three, and no more horses carry any of them, so every Seal Brown coat rolls and has its own share. The rare and Silver streams
 * give a tenth of their horses two Creams and a tenth two Pearls; the four rarest coats of the rare stream are one group.
 * Cr/prl and the other double copies still come only from breeding. Shares worked out from the weights, as above. This
 * replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype, genericDefaults } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { isLethalCombination } from '../services/allelePairRules.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import {
  grayShare,
  wholeNames,
  rareNames,
  silverNames,
  sealShades,
  families,
  genotypeShares,
  flagShares,
  rareTail,
  sealRolling,
  allRollingNames,
} from './quarabCoatShares.mjs';
import { shadeTable } from './quarabCoatShades.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedsDir = join(here, '..', '..', '..', 'data', 'breeds');
const readBreed = file => parseBreedSourceFile(readFileSync(join(breedsDir, file), 'utf8'), file);
const sigmas = 4.2;
const shadeCap = 0.15;
const familyCap = 0.3;
// Evenly spaced shade rolls: the split is exact to 1/4200 of the color (0.024 points), with no sampling error.
const shadeSteps = 4200;
const sampleDeviation = (percent, count) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / count) * 100;
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

// Each stream: rolls, seeds (genotype, phenotype shade), and the loci it forces (weights normalised by the generator).
const gray = { 'g/g': 1 };
const noWhite = { 'w/w': 1 };
const noSilver = { 'n/n': 1 };
const noBrindle = { 'n/n': 1 };
const streams = {
  whole: { rolls: 1000000, seeds: [20261901, 20261902], forced: {} },
  rare: {
    rolls: 800000,
    seeds: [20261903, 20261904],
    forced: {
      G_Gray: gray,
      W_DominantWhite: noWhite,
      Z_Silver: noSilver,
      Cr_Cream: { 'n/n': 0.45, 'n/Cr': 0.45, 'Cr/Cr': 0.1 },
      D_Dun: { 'nd2/nd2': 0.5, 'D/nd1': 0.5 },
      Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
      Ch_Champagne: { 'n/n': 0.5, 'Ch/n': 0.5 },
      Prl_Pearl: { 'n/n': 0.45, 'n/prl': 0.45, 'prl/prl': 0.1 },
      BR1_Brindle1: noBrindle,
    },
  },
  seal: {
    // Equoria-j6cg4: 1013000 rolls, not 900000: at one sixth each the old size gave 3.8 sampling deviations.
    rolls: 1013000,
    seeds: [20261905, 20261906],
    forced: {
      G_Gray: gray,
      W_DominantWhite: noWhite,
      Z_Silver: noSilver,
      E_Extension: { 'E/e': 0.5, 'E/E': 0.5 },
      A_Agouti: { 'At/a': 0.5, 'At/At': 0.5 },
      Cr_Cream: { 'n/n': 1 },
      D_Dun: { 'nd2/nd2': 1 },
      Rn_Roan: { 'rn/rn': 1 },
      Ch_Champagne: { 'n/n': 1 },
      Prl_Pearl: { 'n/n': 1 },
      BR1_Brindle1: noBrindle,
    },
  },
  silver: {
    rolls: 600000,
    seeds: [20261907, 20261908],
    forced: {
      G_Gray: gray,
      W_DominantWhite: noWhite,
      Z_Silver: { 'Z/n': 1 },
      Cr_Cream: { 'n/n': 0.45, 'n/Cr': 0.45, 'Cr/Cr': 0.1 },
      D_Dun: { 'nd2/nd2': 0.5, 'D/nd1': 0.5 },
      Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
      Ch_Champagne: { 'n/n': 0.5, 'Ch/n': 0.5 },
      Prl_Pearl: { 'n/n': 0.45, 'n/prl': 0.45, 'prl/prl': 0.1 },
      BR1_Brindle1: noBrindle,
    },
  },
};

const neverFlags = ['hasTobiano', 'isAppaloosa'];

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
    for (const flag of ['hasFrameOvero', 'hasSabino', 'hasSplash', 'hasTobiano', 'isAppaloosa', 'isBrindle']) {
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

describe('Quarab coat colors (Equoria-zztft, Q-DESK-946 C)', () => {
  let breedName;
  let profile;
  let defaultTrait;
  let whole;
  let rare;
  let silver;
  let seal;

  beforeAll(() => {
    ({ name: breedName, profile, defaultTrait } = readBreed('Quarab.txt'));
    whole = runStream(profile, streams.whole);
    rare = runStream(profile, streams.rare);
    silver = runStream(profile, streams.silver);
    seal = runStream(profile, streams.seal);
  }, 600000);

  it('reads its own seed file: the parsed breed name is exactly Quarab, and only listed genotypes roll', () => {
    expect(breedName).toBe('Quarab');
    expect(defaultTrait).toBe('Reining');
    expect(whole.offList + rare.offList + silver.offList + seal.offList).toBe(0);
  });

  it('carries every pair the Quarter Horse and the Arabian carry, and nothing else (Q-DESK-946 C, like the Welara Q-DESK-813)', () => {
    const quarterHorse = readBreed('American Quarter Horse.txt').profile;
    const arabian = readBreed('Arabian.txt').profile;
    const loci = Object.keys(profile.allowedAlleles);
    expect(loci.sort()).toEqual(Object.keys(quarterHorse.allowedAlleles).sort());
    for (const locus of loci) {
      const union = new Set([...quarterHorse.allowedAlleles[locus], ...(arabian.allowedAlleles[locus] ?? [])]);
      expect([locus, [...profile.allowedAlleles[locus]].sort()]).toEqual([locus, [...union].sort()]);
    }
    // Neither parent carries Tobiano, Leopard Complex, Pattern 1 or Mushroom: the Quarab has none. Brindle comes from the
    // Quarter Horse (Equoria-nmnbp, Q-DESK-1207 B with Q-DESK-946 C); before that ruling neither parent carried it.
    // Silver comes from the Quarter Horse (Equoria-0r2eu): one copy only is listed.
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(profile.allowedAlleles.BR1_Brindle1).toEqual(['n/n', 'br1/n']);
  });

  it('adds no lethal genetics: no allowed pair is lethal or disallowed, and the Quarter Horse W4/W4 rule is kept', () => {
    expect(profile.disallowedCombinations).toEqual({ W_DominantWhite: ['W4/W4'] });
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n', 'O/n']);
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      for (const pair of pairs) {
        expect([locus, pair, isLethalCombination(locus, pair)]).toEqual([locus, pair, false]);
        expect([locus, pair, (profile.disallowedCombinations[locus] ?? []).includes(pair)]).toEqual([
          locus,
          pair,
          false,
        ]);
      }
    }
  });

  it('starts every gene new to the Quarab at 1 in 200 founders (Q-DESK-681 A), two copies of Cream, W20, Splash and Pearl included, and lets the other new pairs come only from breeding', () => {
    const rareWeights = {
      Ch_Champagne: ['Ch/n'],
      W_DominantWhite: ['W3/w', 'W10/w', 'W22/w'],
      Z_Silver: ['Z/n'],
      O_FrameOvero: ['O/n'],
      SB1_Sabino1: ['SB1/n'],
      SW_SplashWhite: ['SW2/n', 'SW3/n', 'SW6/n'],
      BR1_Brindle1: ['br1/n'],
    };
    for (const [locus, pairs] of Object.entries(rareWeights)) {
      for (const pair of pairs) {
        expect([locus, pair, profile.alleleWeights[locus][pair]]).toEqual([locus, pair, 0.005]);
      }
    }
    const oneAndTwoCopies = {
      Cr_Cream: { 'n/n': 0.89, 'n/Cr': 0.1068, 'Cr/Cr': 0.0032 },
      W_DominantWhite: { 'W20/w': 0.004, 'W20/W20': 0.001 },
      SW_SplashWhite: { 'SW1/n': 0.004, 'SW1/SW1': 0.001 },
      Prl_Pearl: { 'n/n': 0.995, 'n/prl': 0.004, 'prl/prl': 0.001 },
    };
    for (const [locus, weights] of Object.entries(oneAndTwoCopies)) {
      for (const [pair, weight] of Object.entries(weights)) {
        expect([locus, pair, profile.alleleWeights[locus][pair]]).toEqual([locus, pair, weight]);
      }
    }
    const breedingOnly = {
      D_Dun: ['D/D', 'D/nd2'],
      G_Gray: ['G/G'],
      Rn_Roan: ['Rn/Rn'],
      Ch_Champagne: ['Ch/Ch'],
      Prl_Pearl: ['cr/prl'],
    };
    for (const [locus, pairs] of Object.entries(breedingOnly)) {
      for (const pair of pairs) {
        expect([locus, pair, profile.alleleWeights[locus][pair]]).toEqual([locus, pair, 0]);
        expect([locus, pair, whole.genotypes.get(`${locus} ${pair}`) ?? 0]).toEqual([locus, pair, 0]);
      }
    }
    expect(profile.shadeBias).toBeDefined();
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      [
        ...new Set([
          ...Object.keys(readBreed('American Quarter Horse.txt').profile.shadeBias),
          ...Object.keys(readBreed('Arabian.txt').profile.shadeBias),
          ...Object.keys(profile.shadeBias),
        ]),
      ].sort(),
    );
  });

  it('rolls every genotype at its seed weight on the whole breed (cap 0.3 points)', () => {
    for (const [locus, pair, percent] of genotypeShares) {
      const share = ((whole.genotypes.get(`${locus} ${pair}`) ?? 0) / whole.rolls) * 100;
      if (percent === 0) {
        expect([locus, pair, share]).toEqual([locus, pair, 0]);
      } else {
        near(`${locus} ${pair}`, share, percent, whole.rolls, familyCap);
      }
    }
  });

  it('rolls Frame, Sabino, Splash and Brindle at their shares of founders that are not white, and never Tobiano or Appaloosa', () => {
    for (const [flag, percent] of flagShares) {
      near(flag, ((whole.flags.get(flag) ?? 0) / whole.rolls) * 100, percent, whole.rolls, familyCap);
    }
    for (const flag of neverFlags) {
      expect([flag, whole.flags.get(flag) ?? 0, rare.flags.get(flag) ?? 0, silver.flags.get(flag) ?? 0]).toEqual([
        flag,
        0,
        0,
        0,
      ]);
    }
    for (const stream of [rare, silver, seal]) {
      expect(stream.flags.has('isBrindle')).toBe(false);
    }
  });

  it('rolls gray at its share and every family of the whole breed within 0.3 points', () => {
    near('gray', shareOf(whole, ['GREY']), grayShare, whole.rolls, familyCap);
    for (const { label, names, percent } of families) {
      near(label, shareOf(whole, names), percent, whole.rolls, familyCap);
    }
  });

  it('rolls every coat of 0.01 percent or more on the whole breed within 0.15 points', () => {
    for (const [name, percent] of wholeNames) {
      near(name, shareOf(whole, [name]), percent, whole.rolls, shadeCap);
    }
  });

  it('rolls every coat the rare-gene stream (Dun, Roan and Champagne on half, Cream and Pearl on more than half, some with two copies) can name, within 0.15 points', () => {
    for (const [name, percent] of rareNames) {
      near(name, shareOf(rare, [name]), percent, rare.rolls, shadeCap);
    }
    near('the rarest coats together', shareOf(rare, rareTail.names), rareTail.percent, rare.rolls, shadeCap);
    expect([...rare.names.keys()].filter(name => !allRollingNames.includes(name))).toEqual([]);
    expect([...whole.names.keys()].filter(name => name !== 'GREY' && !allRollingNames.includes(name))).toEqual([]);
  });

  it('rolls every coat the Silver stream (every founder carries Silver, the other genes as in the rare-gene stream) can name, within 0.15 points', () => {
    for (const [name, percent] of silverNames) {
      near(name, shareOf(silver, [name]), percent, silver.rolls, shadeCap);
    }
    expect([...silver.names.keys()].filter(name => !silverNames.some(([listed]) => listed === name))).toEqual([]);
  });

  it('rolls each of the six Seal Brown shades at one sixth of the family (forced Seal Brown loci)', () => {
    expect(sealShades).toHaveLength(6);
    for (const [name, percent] of sealShades) {
      near(name, shareOf(seal, [name]), percent, seal.rolls, shadeCap);
    }
    expect([...seal.names.keys()].filter(name => !sealShades.some(([shade]) => shade === name))).toEqual([]);
  });

  it('has a shade check for every shade entry of the seed', () => {
    expect(shadeTable).toHaveLength(118);
    expect(shadeTable.map(([color]) => color).sort()).toEqual(Object.keys(profile.shadeBias).sort());
  });

  it.each(shadeTable)(
    'rolls the %s shades at their weights (within 0.15 points of the color)',
    (color, loci, expected) => {
      const genotype = { ...genericDefaults, ...loci };
      const counts = new Map();
      for (let i = 0; i < shadeSteps; i++) {
        const phenotype = calculateBreedPhenotype(genotype, profile, () => (i + 0.5) / shadeSteps);
        // Dark Chestnut has two owner names, each half of the one dark shade.
        const name = phenotype.colorName === 'Liver Chestnut' ? 'Dark Chestnut' : phenotype.colorName;
        const key = phenotype.shade === 'standard' ? name : `${name} / ${phenotype.shade}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      expect([...counts.keys()].sort()).toEqual(Object.keys(expected).sort());
      for (const [key, percent] of Object.entries(expected)) {
        const share = (counts.get(key) / shadeSteps) * 100;
        expect([color, key, Math.abs(share - percent) < shadeCap]).toEqual([color, key, true]);
      }
    },
  );

  it('keeps every tolerance at or under its cap and at 4 sampling deviations or more', () => {
    const multiples = [
      ...genotypeShares
        .filter(([, , percent]) => percent > 0)
        .map(([l, p, percent]) => [
          l + p,
          deviationsInTolerance(percent, whole.rolls, familyCap),
          familyCap,
          percent,
          whole.rolls,
        ]),
      ...flagShares.map(([flag, percent]) => [
        flag,
        deviationsInTolerance(percent, whole.rolls, familyCap),
        familyCap,
        percent,
        whole.rolls,
      ]),
      ['gray', deviationsInTolerance(grayShare, whole.rolls, familyCap), familyCap, grayShare, whole.rolls],
      ...families.map(({ label, percent }) => [
        label,
        deviationsInTolerance(percent, whole.rolls, familyCap),
        familyCap,
        percent,
        whole.rolls,
      ]),
      ...wholeNames.map(([name, percent]) => [
        name,
        deviationsInTolerance(percent, whole.rolls, shadeCap),
        shadeCap,
        percent,
        whole.rolls,
      ]),
      ...rareNames.map(([name, percent]) => [
        `rare ${name}`,
        deviationsInTolerance(percent, rare.rolls, shadeCap),
        shadeCap,
        percent,
        rare.rolls,
      ]),
      [
        'rare tail',
        deviationsInTolerance(rareTail.percent, rare.rolls, shadeCap),
        shadeCap,
        rareTail.percent,
        rare.rolls,
      ],
      ...silverNames.map(([name, percent]) => [
        `silver ${name}`,
        deviationsInTolerance(percent, silver.rolls, shadeCap),
        shadeCap,
        percent,
        silver.rolls,
      ]),
      ...sealShades.map(([name, percent]) => [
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

  it('would fail if a new gene weight were halved or doubled: each weight of 0.5 percent or less moves its share by half of itself or more, far outside its tolerance', () => {
    for (const [locus, pair, percent] of genotypeShares.filter(([, , p]) => p > 0 && p <= 0.5)) {
      const tolerance = shareTolerance(percent, whole.rolls, familyCap);
      expect([`${locus} ${pair}`, percent / 2 > tolerance]).toEqual([`${locus} ${pair}`, true]);
    }
    for (const [name, percent] of [...rareNames, ['the rarest coats together', rareTail.percent]]) {
      expect([name, percent / 2 > shareTolerance(percent, rare.rolls, shadeCap)]).toEqual([name, true]);
    }
    for (const [name, percent] of silverNames) {
      expect([name, percent / 2 > shareTolerance(percent, silver.rolls, shadeCap)]).toEqual([name, true]);
    }
  });

  it('names every Seal Brown coat the real namer can produce here: a name added to the namer fails until it is listed', () => {
    const named = new Set();
    for (const A_Agouti of ['At/a', 'At/At']) {
      for (const Cr_Cream of profile.allowedAlleles.Cr_Cream) {
        for (const Prl_Pearl of profile.allowedAlleles.Prl_Pearl) {
          for (const D_Dun of profile.allowedAlleles.D_Dun) {
            for (const Ch_Champagne of profile.allowedAlleles.Ch_Champagne) {
              for (const [Z_Silver, roanShows] of profile.allowedAlleles.Z_Silver.flatMap(z => [
                [z, false],
                [z, true],
              ])) {
                const genotype = {
                  E_Extension: 'E/e',
                  A_Agouti,
                  Cr_Cream,
                  Prl_Pearl,
                  Sdp_Snowdrop: 'n/n',
                  Sun_Sunshine: 'n/n',
                  D_Dun,
                  Z_Silver,
                  Ch_Champagne,
                  MFSD12_Mushroom: 'N/N',
                };
                expect(getBaseColor(genotype)).toBe('sealBrown');
                named.add(dilutedColorName(genotype, roanShows));
              }
            }
          }
        }
      }
    }
    const checked = new Set(['Seal Brown', ...sealRolling]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it.each(sealRolling)(
    'rolls the Seal Brown modifier %s, at its own checked share where the stream is big enough',
    name => {
      const shares = [...wholeNames, ...rareNames, ...silverNames].filter(([coat]) => coat === name);
      expect(shares.length).toBeGreaterThan(0);
      expect(
        (rare.names.get(name) ?? 0) + (silver.names.get(name) ?? 0) + (whole.names.get(name) ?? 0),
      ).toBeGreaterThan(0);
    },
  );
});
