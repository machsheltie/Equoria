/**
 * Kladruber founder colors, Bay family one step toward Black (Equoria-ifax2; Q-DESK-682 B, Q-DESK-680 A, Q-DESK-760). Targets are game
 * estimates, never shown to players.
 *
 * Evidence: the Kladruber is the purebred national studbook of Narodni hrebcin Kladruby. 2022 yearbook (CHOV_2022): 608 registered breeding
 * adults, 278 + 273 mares and 28 + 29 stallions of the two colours, every one grey or black, 0 bay counted (stallions of other colours
 * excluded); studbook about 1800 horses, 52% black and the rest grey (end 2017, CJAS 2019, 64(1), 41-48). No count of all-born foals, so
 * the typical-starter palette follows the registered adults.
 *
 * Old contract (seed on master): A_Agouti a/a 0.70, A/a 0.16, A/A 0.064, A/At 0.032, At/At 0.004, At/a 0.04.
 * New ruling, one 5-point step (Q-DESK-682 B): a/a 0.70 -> 0.75 and the other five weights scaled by 0.25/0.30, so A/a : At/a stays
 * 0.8 : 0.2 and A/A : A/At : At/At stays 0.64 : 0.32 : 0.04 (Q-DESK-672): A/a 0.133334, A/A 0.053333, A/At 0.026667, At/At 0.003333,
 * At/a 0.033333 (sum exactly 1). Grey (g/g 0.50), Extension (e/e 0.02), Dun (nd only), shadeBias (fading Black), hidden alleles, markings
 * and modifiers do not move. Existing horses keep their genes.
 *
 * Visible colours before and after, percent of founders (exact enumeration of the 162 genotype weights through the real namer, then
 * checked by the rolls below); every colour moves under 5 points:
 *   Black 34.3 -> 36.75 (+2.45: Nonfading 20.58 -> 22.05, Fading 13.72 -> 14.7)   Bay 12.544 -> 10.4534 (-2.0906)
 *   Seal Brown 2.156 -> 1.7967 (-0.3593, 0.308 -> 0.2567 per name)   Chestnut 1.0 -> 1.0   Grey 50 -> 50 (the six names re-split by
 *   genotype hash: Dapple 10.7274 -> 11.1645, Steel 1.1642 -> 0.9702, Rose 16.4335 -> 16.7413, White 19.2032 -> 19.0527, Fleabitten
 *   1.8116 -> 1.5097, Light Dapple 0.6599 -> 0.5616). The Bay family (Bay + Seal Brown) moves 14.70 -> 12.25.
 *
 * Colors by name (the engine names them; grey hides everything under it): every Bay shade and Wild Bay, every Chestnut shade
 * (e/e 0.02 of founders), Nonfading and Fading Black (0.6/0.4), six Seal Brown names (1/6 each) and six Grey names
 * that a new horse rolls. No Roan, Dun, Cream, Silver, Champagne, pattern or white coat rolls. Every seal brown modifier name the
 * namer could give (Seal Brown Roan, Seal Dun, Seal Buckskin, Seal Brown Dunskin, Seal Perlino, Seal Pearl, Mushroom Seal Brown, Sable,
 * Seal Brown Pearl Cream, Silver Seal, Silver Seal Brown Dun) has its own never-rolls check.
 *
 * Shade families (every shadeBias entry in the seed, listed by script: Black, Seal Brown). Expected shares are hard-coded percents of the
 * whole breed (non-grey 0.50 x E dominant 0.98 = 0.49: Black a/a 0.75 -> 36.75, Bay A/a + A/A + A/At 0.213334 -> 10.4534, Seal Brown
 * At/a + At/At 0.036666 -> 1.7967; Chestnut 0.50 x 0.02 = 1.0; the grey split enumerated over the real genotype hash), never read from
 * the seed under test. Tolerances are 4.2 sampling deviations capped at 0.15 points for a name and 0.3 for a family.
 *
 * Coverage table (measured by script; "worst" is the largest deviation in sampling deviations over seven seeds, the committed seeds plus
 * offsets 11, 22, 33, 44, 55 and 66, against a limit of 4.2):
 *   family (shadeBias)  founder share  stream                                 tolerance     sd multiple  worst
 *   Black               36.7500%       whole-breed name, 2 (1.5M)             0.1214-0.1422 4.20         1.51 (Nonfading), 3.61 (Fading)
 *                                      whole-breed family (1.5M)              0.1653        4.20         2.13
 *   Seal Brown          1.7967%        whole-breed name, 7 at 0.2567 (1.5M)   0.0174        4.20         1.23-2.93
 *   (under 5%)                         whole-breed family (1.5M)              0.0456        4.20         1.31
 *                                      forced loci, within family (1.0M)      0.1470        4.20         0.74-3.05 (per seed)
 *   Bay (no entry)      10.4534%       whole-breed name and family (1.5M)     0.1049        4.20         1.43
 *   Chestnut (no entry) 1.0000%        whole-breed name and family (1.5M)     0.0341        4.20         1.10
 *   six Grey names: Dapple 11.1645 (0.1080), Steel 0.9702 (0.0336), Rose 16.7413 (0.1280), White 19.0527 (0.1347), Fleabitten 1.5097
 *   (0.0418), Light Dapple 0.5616 (0.0256), each 4.20 deviations, worst 1.11-1.79; Grey family 50% (0.1715, 4.20, 1.30).
 *   Genotype e/e 2% / E/e 30% / E/E 68% on the same stream: fixed 0.3 points, at least 8 deviations.
 * Largest deviation over all seven seeds and every check: 3.61 sampling deviations (Fading Black on the committed seed, limit 4.2).
 * Seeds: whole-breed stream 20262361 and forced stream 20262362, fixed before any run; none was chosen to pass. Halving or doubling the
 * Chestnut weight (1.0 -> 0.5 or 2.0), or any single Agouti weight moving by 0.05, fails a name or family check above.
 *
 * Documented cost (constants only, Q-DESK-682 B): the registered adults are all grey or black, so Bay (10.45%), Seal Brown (1.80%) and
 * Chestnut (1.0%) are still drawn; the founders are one 5-point step closer, not at the registered count (no all-born foal count exists, so
 * no target rate is claimed).
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Kladruber.txt');
const tolerance = 0.003;
const shadeRolls = 1500000;
const shadeCap = 0.15;
const familyCap = 0.3;
const lockstepRolls = 30000;
const forcedRolls = 1000000;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealNameOfShade = {
  standard: 'Standard Seal Brown',
  dark: 'Dark Seal Brown',
  light: 'Light Seal Brown',
  black: 'Black Seal Brown',
  mahogany: 'Mahogany Seal Brown',
  chocolate: 'Chocolate Seal Brown',
};
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Every name the namer gives that this profile cannot roll: no Roan (rn/rn only), Dun (nd1/nd2 only), Cream, Silver, Champagne,
// Mushroom, Pearl, pattern or white gene.
const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const neverRollNames = [
  'Red Roan',
  'Blue Roan',
  'Bay Roan',
  'Seal Brown Roan',
  'Seal Dun',
  'Seal Buckskin',
  'Seal Brown Dunskin',
  'Seal Perlino',
  'Seal Pearl',
  'Mushroom Seal Brown',
  'Sable',
  'Seal Brown Pearl Cream',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Buckskin',
  'Palomino',
  'Perlino',
  'Cremello',
  'Smoky Black',
  'Champagne',
  'Bay Dun',
  'Grulla',
];
// Equoria-ifax2: percent of the whole breed, hard-coded (see the header for the arithmetic): not grey 0.50 x E dominant 0.98 x Agouti.
const shadeTargets = [
  // Equoria-j6cg4: Bay 10.4534 less Wild Bay 0.0882 is 10.3652, split 49/9/12/9/16/5; Chestnut 1 is split 29/32/11/7/21.
  { names: ['Standard Bay'], percent: 5.0789 },
  { names: ['Golden Bay'], percent: 0.9329 },
  { names: ['Blood Bay'], percent: 1.2438 },
  { names: ['Copper Bay'], percent: 0.9329 },
  { names: ['Mahogany Bay'], percent: 1.6584 },
  { names: ['Honey Bay'], percent: 0.5183 },
  { names: ['Wild Bay'], percent: 0.0882 },
  { names: ['Standard Chestnut'], percent: 0.29 },
  { names: ['Red Chestnut'], percent: 0.32 },
  { names: ['Light Chestnut'], percent: 0.11 },
  { names: ['Golden Chestnut'], percent: 0.07 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 0.21 },
  { names: ['Nonfading Black'], percent: 22.05 },
  { names: ['Fading Black'], percent: 14.7 },
  ...sealNames.map(name => ({ names: [name], percent: 0.2995 })),
  { names: ['Dapple Grey'], percent: 11.1111 },
  { names: ['Steel Grey'], percent: 5.5556 },
  { names: ['Rose Grey'], percent: 16.6667 },
  { names: ['White Grey'], percent: 5.5556 },
  { names: ['Fleabitten Grey'], percent: 5.5556 },
  { names: ['Light Dapple Grey'], percent: 5.5556 },
];
const familyShareTargets = [
  { label: 'Bay (plain)', names: bayNames, percent: 10.4534 },
  { label: 'Chestnut (plain)', names: chestnutNames, percent: 1 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 1.7967 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 36.75 },
  { label: 'Grey (all names)', names: greyNames, percent: 50 },
];
// The old Seal Brown had a seventh shade; no plain seal brown has it since 2026-12-22 (Equoria-j6cg4).
const oldSealNames = [...sealNames, 'old seventh shade'];
// Old contract, exact enumeration of the seed on master (percent of the whole breed): the "no colour moves 5 points" check.
const oldShares = {
  'Standard Bay': 12.544,
  'Standard Chestnut': 1,
  'Nonfading Black': 20.58,
  'Fading Black': 13.72,
  ...Object.fromEntries(oldSealNames.map(name => [name, 0.308])),
  'Dapple Grey': 10.7274,
  'Steel Grey': 1.1642,
  'Rose Grey': 16.4335,
  'White Grey': 19.2032,
  'Fleabitten Grey': 1.8116,
  'Light Dapple Grey': 0.6599,
};
// The old total of a whole color: its names today plus, for Seal Brown, the old seventh shade.
const oldTotal = (shares, names) =>
  (names === sealNames ? oldSealNames : names).reduce((sum, name) => sum + (shares[name] ?? 0), 0);
// Forced-loci stream for Seal Brown (under 5% of founders): every share is a hard-coded percent of the family.
const forcedStream = {
  family: 'Seal Brown',
  seed: 20262362,
  count: forcedRolls,
  loci: { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g' },
  shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
};

describe('Kladruber coat colors (Equoria-ifax2)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let eCarriers = 0;
  let eeCarriers = 0;
  const shadeCounts = new Map();
  let forced;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Kladruber.txt'));
    const shadeRng = seededRng(20262361);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.E_Extension === 'E/e') {
        eCarriers++;
      } else if (genotype.E_Extension === 'e/e') {
        eeCarriers++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Forced stream: the engine's own selectShade on the family's weights, plus a lockstep proof against the real namer.
    const { seed, count, loci, family } = forcedStream;
    const rollRng = seededRng(seed);
    const tallies = new Map();
    for (let i = 0; i < count; i++) {
      const name = sealNameOfShade[selectShade(family, profile.shadeBias, 0, rollRng)];
      tallies.set(name, (tallies.get(name) ?? 0) + 1);
    }
    const namerRng = seededRng(seed);
    const twinRng = seededRng(seed);
    const genotypeRng = seededRng(seed + 1000);
    const colorNames = new Set();
    let mismatches = 0;
    for (let i = 0; i < lockstepRolls; i++) {
      const genotype = { ...generateGenotype(profile, genotypeRng), ...loci };
      const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
      const shade = selectShade(family, profile.shadeBias, 0, twinRng);
      colorNames.add(phenotype.colorName);
      if (phenotype.shade !== 'standard' || phenotype.colorName !== sealNameOfShade[shade]) {
        mismatches++;
      }
    }
    forced = { tallies, colorNames: [...colorNames].sort(), mismatches };
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Kladruber, and only listed genotypes roll', () => {
    expect(breedName).toBe('Kladruber');
    expect(offList).toBe(0);
  });

  it('steps Agouti a/a 0.70 -> 0.75 and scales the other five weights by 0.25/0.30, keeping the two ruled splits', () => {
    const weights = profile.alleleWeights.A_Agouti;
    expect(weights).toEqual({
      'a/a': 0.75,
      'A/a': 0.132034,
      'A/A': 0.052833,
      'A/At': 0.026667,
      'At/At': 0.003333,
      'At/a': 0.033333,
      'A+/A': 0.0005,
      'A+/a': 0.0013,
    });
    expect(Object.values(weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    // Q-DESK-672: A/a : At/a = 0.8 : 0.2 and A/A : A/At : At/At = 0.64 : 0.32 : 0.04 (six-decimal rounding only).
    // Equoria-j6cg4: Wild Bay's A+ pairs are counted with the plain pairs they came from.
    const plainAa = weights['A/a'] + weights['A+/a'];
    const plainAA = weights['A/A'] + weights['A+/A'];
    const aa = plainAa + weights['At/a'];
    const dominant = plainAA + weights['A/At'] + weights['At/At'];
    expect(Math.abs(plainAa - 0.8 * aa)).toBeLessThan(0.000002);
    expect(Math.abs(weights['At/a'] - 0.2 * aa)).toBeLessThan(0.000002);
    expect(Math.abs(plainAA - 0.64 * dominant)).toBeLessThan(0.000002);
    expect(Math.abs(weights['A/At'] - 0.32 * dominant)).toBeLessThan(0.000002);
    expect(Math.abs(weights['At/At'] - 0.04 * dominant)).toBeLessThan(0.000002);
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
  });

  it('fails if the old Agouti weights return', () => {
    expect(profile.alleleWeights.A_Agouti['a/a']).not.toBe(0.7);
    expect(profile.alleleWeights.A_Agouti['A/a']).not.toBe(0.16);
    expect(shadeCounts.size).toBeGreaterThan(0);
  });

  it('leaves Grey 50%, Extension, Dun, Cream and every other weight map exactly as before', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.5, 'G/g': 0.35, 'G/G': 0.15 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.02, 'E/e': 0.3, 'E/E': 0.68 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.disallowedCombinations).toEqual({});
  });

  it('keeps the shade weight maps (fading Black) exactly as the seed states them', () => {
    expect(profile.shadeBias).toEqual({
      Bay: { standard: 0.49, light: 0.09, blood: 0.12, copper: 0.09, dark: 0.16, honey: 0.05 },
      Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
      Black: { standard: 0.6, faded: 0.4 },
      'Seal Brown': {
        standard: 0.167,
        dark: 0.167,
        light: 0.167,
        black: 0.167,
        mahogany: 0.167,
        chocolate: 0.167,
      },
    });
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('moves no visible colour 5 points or more from the old contract, and moves Bay down and Black up by the one step', () => {
    // Bay, Chestnut and Grey are compared as whole colors. The owner's rulings of 2026-12-17 and 2026-12-22 give every
    // carrier all of a color's names and let a new horse roll its Grey name, so single names inside a color do move
    // further than 5 points (White Grey most of all); the shade targets above pin each of them.
    const wholeColors = [bayNames, chestnutNames, greyNames];
    for (const names of wholeColors) {
      expect([names, Math.abs(shareOf(names) * 100 - oldTotal(oldShares, names)) < 5]).toEqual([names, true]);
    }
    for (const [name, before] of Object.entries(oldShares).filter(([name]) => !wholeColors.flat().includes(name))) {
      expect([name, Math.abs(shareOf([name]) * 100 - before) < 5]).toEqual([name, true]);
    }
    for (const { label, names, percent } of familyShareTargets) {
      const before = oldTotal(oldShares, names);
      expect([label, Math.abs(percent - before) < 5]).toEqual([label, true]);
    }
    // The Bay family (Bay + Seal Brown) 14.70 -> 12.25 and Black 34.30 -> 36.75: about 2.45 points of the whole breed each.
    const bayFamilyNow = shareOf([...bayNames, ...sealNames]) * 100;
    const blackNow = shareOf(['Nonfading Black', 'Fading Black']) * 100;
    expect(Math.abs(bayFamilyNow - 12.25)).toBeLessThan(0.3);
    expect(Math.abs(blackNow - 36.75)).toBeLessThan(0.3);
    expect(blackNow).toBeGreaterThan(34.3 + 2);
    expect(bayFamilyNow).toBeLessThan(14.7 - 2);
  });

  it('rolls only the named coats: Bay, Chestnut, Black, Seal Brown and Grey', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
  });

  it('rolls every coat name within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each family within its tolerance (Bay, Chestnut, Seal Brown, Black, Grey; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls the hidden e allele in carriers at 30% and E/E at 68% (fixed 0.3 points), e/e at 2%', () => {
    expect(Math.abs(eCarriers / shadeRolls - 0.3)).toBeLessThan(tolerance);
    expect(Math.abs(eeCarriers / shadeRolls - 0.02)).toBeLessThan(tolerance);
    expect(Math.abs(1 - eCarriers / shadeRolls - eeCarriers / shadeRolls - 0.68)).toBeLessThan(tolerance);
  });

  it(`names every Seal Brown horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls)`, () => {
    expect(forced.colorNames).toEqual([...sealNames].sort());
    expect(forced.mismatches).toBe(0);
  });

  it(`rolls Seal Brown names within 0.15 points of the family on its own forced-loci stream (${forcedRolls} rolls)`, () => {
    expect([...forced.tallies.keys()].sort()).toEqual([...sealNames].sort());
    for (const [name, percent] of Object.entries(forcedStream.shares)) {
      const share = ((forced.tallies.get(name) ?? 0) / forcedRolls) * 100;
      const limit = shareTolerance(percent, forcedRolls, shadeCap);
      expect([name, Math.abs(share - percent) < limit]).toEqual([name, true]);
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...[2, 30, 68].map(percent => [
        `genotype share ${percent}`,
        (tolerance * 100) / sampleDeviation(percent, shadeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
      ...Object.entries(forcedStream.shares).map(([name, percent]) => [
        name,
        deviationsInTolerance(percent, forcedRolls, shadeCap),
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(neverRollNames)('never rolls %s (no founder carries the gene or the name is out)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('leaves markings and modifiers unchanged', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.85, star: 0.1, strip: 0.03, blaze: 0, snip: 0.02 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.03);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0, pangare: 0.03, rabicano: 0.03 });
  });
});
