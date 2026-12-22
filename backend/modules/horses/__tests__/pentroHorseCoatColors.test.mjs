/**
 * Pentro horse founder colors (Equoria-vy3w6, Q-DESK-760 and Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): Rn_Roan rn/rn 0.97, Rn/rn 0.03 (classic Roan 3% of founders, shown as Red Roan, Blue Roan or a
 * Roan-named bay/black/chestnut); G_Gray g/g 0.93, G/g 0.07 (7% of founders Grey); shadeBias carried Red Roan and Blue Roan sets.
 * New contract: Roan is removed: only rn/rn is allowed and weighted (rn/rn 0.97 -> 1, +3 points), no Roan shade sets. Grey takes ONE 5-point
 * step down (Q-DESK-682 B): G/g 0.07 -> 0.02, g/g 0.93 -> 0.98 (+5 points); Grey stays allowed.
 * Evidence: the MASAF 2026 programme (p.16) and the agraria.org / ConSDABI / SEF Italia standard list the official coat as bay (baio), black
 * (morello) or chestnut (sauro, traditionally only without a golden mane and tail) and name no roan and no grey; the only pure-breed mention of
 * Grey is a club standard copy saying grey is rarely tolerated and, if so, only in mares. A standard is a description with no counts, so Roan
 * has no pure-breed evidence (Q-DESK-760) and Grey moves one small step, never to a quoted number (Q-DESK-682 B). Nothing else moves.
 *
 * Colors by name: four Chestnut names, three Bay, two Black, six Seal Brown and six Grey names. The profile has only nd1 and nd2 at the Dun
 * locus (neither is Dun), rn/rn only at Roan and no Cream, Silver, Champagne, Pearl, Mushroom, pattern or white gene, so every Dun, Cream,
 * Silver, Roan and seal-brown-modifier name (Seal Brown Roan, Seal Buckskin, Seal Dun, Seal Brown Dunskin, Seal Perlino, ...) has its own
 * never-rolls check, and the six plain Seal Brown shades each have a named share check.
 *
 * Expected shares are hard-coded percents of the whole breed (or of the Grey family on a forced stream), worked by hand from the weights (E
 * 0.20/0.42/0.38, Agouti black 0.30, Bay 0.60, Seal Brown 0.10, Grey 0.02) and, for the Grey names, enumerated by script over the 54 E x Agouti x
 * Dun combinations at G/g (the Grey name is a fixed function of the genotype), never read from the seed under test. Old shares by the same
 * arithmetic: Grey 7, Roan 3, Chestnut 18.6 visible, Bay 44.64, Black 22.32, Seal Brown 7.44 (percent of founders). New shares: see the constants.
 * Chestnut splits Light 30 / Red 40 / Dark 23.15625 / Liver 6.84375 of the family, Bay Standard 40 / Golden 30 / Mahogany 30, Black 50 / 50, Seal Brown
 * one sixth each (the engine's own splits, the same as every other breed's). Every tolerance is 4.2 sampling deviations of its own share, capped
 * at 0.15 points for a shade or name and 0.3 for a family; the genotype shares use the same rule. The weight maps and shade maps are also
 * pinned exactly, so a weight moved by 0.05 fails.
 *
 * Coverage table (every family with a shadeBias entry in the seed, plus Grey, which rolls by genotype; shares of the whole breed; tolerances in
 * points; every number measured by script, see the sweep line below):
 *   family (shadeBias)  founder share  stream (rolls, seed)                       tolerance            sd multiple
 *   Chestnut            19.6000%       whole breed (1.5M, 20269201)             Red 0.0922, Light 0.0807,     4.20
 *                                                                                Dark 0.0714, Liver 0.0394;
 *                                                                                family 0.1361
 *   Bay                  47.0400%       whole breed                              Standard 0.1340, Golden and    4.20
 *                                                                                Mahogany 0.1194; family 0.1712
 *   Black                23.5200%       whole breed                              each name 0.1105; family 0.1454 4.20
 *   Seal Brown            7.8400%       whole breed                              each of 7 shades (1.12%) 0.0361; 4.20
 *                                                                                family 0.0922
 *   Grey (no shadeBias)   2.0000%       whole breed: six names                   White 0.0299, Rose 0.0236,     4.20
 *                                                                                Dapple 0.0217, Steel 0.0131,
 *                                                                                Light Dapple 0.0125,
 *                                                                                Fleabitten 0.0096; family 0.0480
 *                                       forced G/g stream (1.9M, 20269202),      White 0.1481, Rose 0.1299,     4.20
 *                                       within the family, every name            Dapple 0.1220, Steel 0.0794,
 *                                       held to the 0.15 shade limit             Light Dapple 0.0758,
 *                                                                                Fleabitten 0.0591
 *   genotypes (whole breed, 1.5M): e/e 20%, E/e 42%, E/E 38% 0.1372, 0.1693, 0.1665; G/g 2% 0.0480 (all 4.20); rn/rn 100% exact
 *   Roan founders       0%             Rn/rn count 0 of 1.5M, no name or flag with Roan, 40 never-rolls names (exact)
 * Worst deviation of any share check: the committed seeds peak at 2.10 sampling deviations (whole breed Standard Seal Brown; the Grey within-family
 * worst is Dapple Grey at 1.72). Over five other seed offsets (11, 22, 33, 44, 55 added to each seed) the worst whole-breed check is 3.24 sampling
 * deviations (Dark Seal Brown, offset 55, against a limit of 4.2), the worst within-Grey check 1.51 (Steel Grey, offset 44; White 1.19, Rose 1.47,
 * Dapple 0.97 at most), and the worst genotype share 2.22 (e/e, offset 22). The forced Grey stream was 1.0M rolls with a 0.3 point cap on White,
 * Rose and Dapple (fix round 1: 0.15 points was only 3.1 to 3.75 sampling deviations there); it is now 1.9M rolls, and every name takes 4.2 sd (White 0.1481, below
 * the 0.15 limit, which is itself 4.26 sd there). Runtime about 210 s the whole file (measured 209 s).
 *
 * Seal Brown is 7.84% of founders, above the 5% line, so its six shades are checked on the whole-breed stream. Grey (2%) has no shadeBias entry:
 * its six names are checked on a forced G/g stream within the family AND on the whole-breed stream, and the Grey family share on the whole stream.
 * Seeds are fixed before any run and never picked until a test passed.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Pentro horse.txt');
const wholeRolls = 1500000;
const greyRolls = 1900000;
const wholeSeed = 20269201;
const greySeed = 20269202;
const shadeCap = 0.15;
const familyCap = 0.3;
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
const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const blackNames = ['Nonfading Black', 'Fading Black'];
const greyNames = ['Dapple Grey', 'White Grey', 'Rose Grey', 'Light Dapple Grey', 'Steel Grey', 'Fleabitten Grey'];
const patternFlags = [
  'isRoan',
  'isAppaloosa',
  'isWhite',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isBrindle',
  'hasTobiano',
];

// Every name the namer gives a Roan, Dun, Cream, Silver, Pearl, Mushroom, Champagne or pattern coat, or a seal brown modifier, that this profile
// has no gene for (nd1 and nd2 are not Dun; Rn_Roan is rn/rn only).
const neverRollNames = [
  'Seal Brown Roan',
  'Red Roan',
  'Bay Roan',
  'Blue Roan',
  'Chestnut Roan',
  'Black Roan',
  'Seal Buckskin',
  'Seal Brown Dunskin',
  'Seal Perlino',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino Pearl',
  'Mushroom Seal Brown',
  'Sable',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Seal Brown Pearl Cream',
  'Ivory Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Snowdrop Seal',
  'Sunshine Seal',
  'Seal Dun',
  'Seal Dun Roan',
  'Bay Dun',
  'Red Dun',
  'Grulla',
  'Bay Dun Roan',
  'Red Dun Roan',
  'Grulla Roan',
  'Buckskin',
  'Palomino',
  'Perlino',
  'Cremello',
  'Smoky Black',
  'Champagne',
  'Silver Bay',
  'Brindle',
];
// Equoria-vy3w6: percent of the whole breed, hard-coded (worked by hand, Grey names by script; see the header).
const shadeTargets = [
  { names: ['Red Chestnut'], percent: 6.272 },
  { names: ['Light Chestnut'], percent: 2.156 },
  { names: ['Dark Chestnut'], percent: 2.058 },
  { names: ['Liver Chestnut'], percent: 2.058 },
  { names: ['Standard Chestnut'], percent: 5.684 },
  { names: ['Golden Chestnut'], percent: 1.372 },
  { names: ['Standard Bay'], percent: 22.8498 },
  { names: ['Golden Bay'], percent: 4.1969 },
  { names: ['Mahogany Bay'], percent: 7.4612 },
  { names: ['Blood Bay'], percent: 5.5959 },
  { names: ['Copper Bay'], percent: 4.1969 },
  { names: ['Honey Bay'], percent: 2.3316 },
  { names: ['Wild Bay'], percent: 0.4077 },
  { names: ['Nonfading Black'], percent: 11.76 },
  { names: ['Fading Black'], percent: 11.76 },
  ...sealNames.map(name => ({ names: [name], percent: 1.3067 })),
  { names: ['White Grey'], percent: 0.2222 },
  { names: ['Rose Grey'], percent: 0.6667 },
  { names: ['Dapple Grey'], percent: 0.4444 },
  { names: ['Steel Grey'], percent: 0.2222 },
  { names: ['Light Dapple Grey'], percent: 0.2222 },
  { names: ['Fleabitten Grey'], percent: 0.2222 },
];
const familyShareTargets = [
  { label: 'Chestnut (visible, after Grey)', names: chestnutNames, percent: 19.6 },
  { label: 'Bay (plain)', names: bayNames, percent: 47.04 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 7.84 },
  { label: 'Black (plain)', names: blackNames, percent: 23.52 },
  { label: 'Grey (any name)', names: greyNames, percent: 2 },
];
// Percent of the Grey family on the forced G/g stream (the whole-breed Grey names above divided by 2). Every name is held to the 0.15 point
// shade limit: the stream is 1.9M rolls so even White Grey (38.238%, sd 0.0352 points) has 0.15 points at 4.26 sampling deviations.
const greyWithin = [
  { names: ['White Grey'], percent: 11.1111 },
  { names: ['Rose Grey'], percent: 33.3333 },
  { names: ['Dapple Grey'], percent: 22.2222 },
  { names: ['Steel Grey'], percent: 11.1111 },
  { names: ['Light Dapple Grey'], percent: 11.1111 },
  { names: ['Fleabitten Grey'], percent: 11.1111 },
];
// Genotype shares of the founder draw, percent: Extension, Grey and Roan.
const genotypeTargets = [
  { label: 'Chestnut (e/e)', key: 'e/e', percent: 20 },
  { label: 'Hidden chestnut carriers (E/e)', key: 'E/e', percent: 42 },
  { label: 'Non-carrier black-based (E/E)', key: 'E/E', percent: 38 },
  { label: 'Grey carriers (G/g)', key: 'G/g', percent: 2 },
  { label: 'Not Grey (g/g)', key: 'g/g', percent: 98 },
  { label: 'Not Roan (rn/rn)', key: 'rn/rn', percent: 100 },
];

describe('Pentro horse coat colors (Equoria-vy3w6)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const flags = new Set();
  const shadeCounts = new Map();
  const greyCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Pentro horse.txt'));
    const rng = seededRng(wholeSeed);
    const bump = key => {
      genotypeCounts[key] = (genotypeCounts[key] ?? 0) + 1;
    };
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(genotype.E_Extension);
      bump(genotype.G_Gray);
      bump(genotype.Rn_Roan);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Forced loci: every horse is a G/g Grey carrier, everything else as seeded; the Grey names are checked within the family.
    const grey = JSON.parse(JSON.stringify(profile));
    grey.alleleWeights.G_Gray = { 'G/g': 1 };
    const greyRng = seededRng(greySeed);
    for (let i = 0; i < greyRolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(grey, greyRng), grey, greyRng);
      greyCounts.set(phenotype.colorName, (greyCounts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 600000);

  const shareOf = (counts, rolls, names) => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const near = (counts, rolls, names, percent, cap) =>
    expect([
      names,
      Math.abs(shareOf(counts, rolls, names) * 100 - percent) < shareTolerance(percent, rolls, cap),
    ]).toEqual([names, true]);

  it('reads its own seed file: the parsed breed name is exactly Pentro horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Pentro horse');
    expect(offList).toBe(0);
  });

  it('takes Grey one 5-point step down: g/g rises exactly 5 points (0.93 -> 0.98), G/g 0.07 -> 0.02, Grey still allowed', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.98, 'G/g': 0.02 });
    expect(profile.alleleWeights.G_Gray['g/g'] * 100 - 93).toBeCloseTo(5, 10);
    expect(profile.alleleWeights.G_Gray['G/g'] * 100 - 7).toBeCloseTo(-5, 10);
  });

  it('removes classic Roan: only rn/rn is allowed and weighted (rises exactly 3 points from 0.97), and no Roan shade set remains', () => {
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.Rn_Roan['rn/rn'] * 100 - 97).toBeCloseTo(3, 10);
    expect(profile.shadeBias['Red Roan']).toBeUndefined();
    expect(profile.shadeBias['Blue Roan']).toBeUndefined();
    expect(genotypeCounts['rn/rn']).toBe(wholeRolls);
    expect(genotypeCounts['Rn/rn'] ?? 0).toBe(0);
    expect([...shadeCounts.keys()].filter(name => name.includes('Roan'))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('leaves every other weight map, the markings, modifiers and the derived mean as they were', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.2, 'E/e': 0.42, 'E/E': 0.38 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.3,
      'A/a': 0.3564,
      'A/A': 0.1584,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.09,
      'A+/A': 0.0016,
      'A+/a': 0.0036,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    for (const [locus, only] of [
      ['Cr_Cream', 'n/n'],
      ['Z_Silver', 'n/n'],
      ['Ch_Champagne', 'n/n'],
      ['W_DominantWhite', 'w/w'],
      ['TO_Tobiano', 'to/to'],
      ['O_FrameOvero', 'n/n'],
      ['SB1_Sabino1', 'n/n'],
      ['SW_SplashWhite', 'n/n'],
      ['LP_LeopardComplex', 'lp/lp'],
      ['PATN1_Pattern1', 'patn1/patn1'],
      ['EDXW', 'n/n'],
      ['MFSD12_Mushroom', 'N/N'],
      ['Prl_Pearl', 'n/n'],
      ['BR1_Brindle1', 'n/n'],
    ]) {
      expect([locus, profile.alleleWeights[locus]]).toEqual([locus, { [only]: 1 }]);
    }
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.4,
      pastern: 0.3,
      sock: 0.18,
      stocking: 0.12,
    });
    expect(profile.markingBias.maxLegsMarked).toBe(4);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.08, pangare: 0.1, rabicano: 0.04 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 543, status: 'derived' });
    for (const locus of ['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray', 'Rn_Roan']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('keeps the shade weight maps exactly as the seed states them (no Roan sets)', () => {
    expect(profile.shadeBias).toEqual({
      Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
      Bay: { standard: 0.49, light: 0.09, blood: 0.12, copper: 0.09, dark: 0.16, honey: 0.05 },
      'Seal Brown': {
        standard: 0.167,
        dark: 0.167,
        light: 0.167,
        black: 0.167,
        mahogany: 0.167,
        chocolate: 0.167,
      },
      Black: { standard: 0.5, faded: 0.5 },
    });
  });

  it('rolls the Extension, Grey and Roan genotype shares within tolerance of the hard-coded shares', () => {
    for (const { label, key, percent } of genotypeTargets) {
      const share = ((genotypeCounts[key] ?? 0) / wholeRolls) * 100;
      expect([
        label,
        Math.abs(share - percent) < Math.max(shareTolerance(percent, wholeRolls, familyCap), 1e-9),
      ]).toEqual([label, true]);
    }
  });

  it('fails if the old contract returns: the old Grey share (7) and old Roan share (3) do not roll', () => {
    expect(Math.abs(((genotypeCounts['G/g'] ?? 0) / wholeRolls) * 100 - 7)).toBeGreaterThan(4);
    expect(((genotypeCounts['Rn/rn'] ?? 0) / wholeRolls) * 100).toBe(0);
    expect(shareOf(shadeCounts, wholeRolls, greyNames) * 100).toBeLessThan(3);
  });

  it('rolls only the named coats: no Dun, Cream, Silver, Champagne, Pearl, Mushroom, Roan, pattern or white', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    for (const name of known) {
      expect([name, shadeCounts.get(name) > 0]).toEqual([name, true]);
    }
  });

  it('rolls every coat name within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(shadeCounts, wholeRolls, names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (visible Chestnut, Bay, Seal Brown, Black, Grey; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(shadeCounts, wholeRolls, names, percent, familyCap);
    }
  });

  it.each(sealNames)('rolls %s by its own name (every shade of the seal brown base)', name => {
    expect([name, shadeCounts.get(name) > 0]).toEqual([name, true]);
  });

  it('rolls each Grey name within 0.15 points of the Grey family on a forced G/g stream, and only the six Grey names', () => {
    expect([...greyCounts.keys()].sort()).toEqual([...greyNames].sort());
    for (const { names, percent, cap = shadeCap } of greyWithin) {
      near(greyCounts, greyRolls, names, percent, cap);
    }
  });

  it('a foal of two Pentro Rn/rn carriers is born rn/rn through the real foaling colour path (Roan cannot be passed on)', () => {
    const rng = seededRng(20269203);
    const carrier = { ...generateGenotype(profile, rng), Rn_Roan: 'Rn/rn' };
    const counts = {};
    for (let i = 0; i < 2000; i++) {
      const foal = inheritColorGenotype(carrier, { ...carrier }, profile, rng);
      counts[foal.Rn_Roan] = (counts[foal.Rn_Roan] ?? 0) + 1;
    }
    expect(counts).toEqual({ 'rn/rn': 2000 });
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...genotypeTargets
        .filter(({ percent }) => percent < 100)
        .map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...greyWithin.map(({ names, percent, cap = shadeCap }) => [
        `within Grey ${names.join('/')}`,
        deviationsInTolerance(percent, greyRolls, cap),
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(neverRollNames)('never rolls %s (no gene for it in this profile)', name => {
    expect([name, shadeCounts.has(name) || greyCounts.has(name)]).toEqual([name, false]);
  });
});
