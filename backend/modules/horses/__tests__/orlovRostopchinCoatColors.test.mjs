/**
 * Orlov-Rostopchin coat colors (Equoria-tum3c). The bead's targets (the sporthorse association's
 * breed standard; game estimates, never observations, never shown to players), as shares of all
 * generated horses: Black 73 (Nonfading 56.21, Fading 16.79), Seal Brown 19, Bay 6 (Standard 2.94,
 * Golden 0.54, Blood 0.72, Copper 0.54, Mahogany 0.96, Honey 0.3, Wild 0), Black roan 1, Silver dun 1.
 * "Silver dun" is read visually first, as the bead says, so it is the dun gene (Grulla on a black
 * base); no silver allele is allowed.
 *
 * Fit. Black base family 75 = plain black 73 + Blue Roan 1 + Grulla 1 (roan and dun each 0.0135, so
 * 75 x 0.0135 x 0.9865 = 1.0 each). The other 25 points are A/a and At/a.
 *
 * COST 1 (owner question queued). The owner ruling of 2026-12-11 (Q-DESK-672, Equoria-2raf5) ties At to
 * 20 percent of the A copies and every Seal Brown shade to 0.143, and bayBreedsCarrySealBrown.test.mjs
 * enforces both. Under that rule 25 points can hold at most 5 seal brown (every A copy in A/a, 20
 * bay), so the seed has A/a 0.20 and At/a 0.05: seal brown family 5 (bead 19) and bay family 20 (bead
 * 6). Black keeps 73. The seal brown shades are one sixth each, not the bead's split.
 *
 * COST 2. Roan and dun roll on every base, so the seal brown and bay bases also give Seal Brown Roan,
 * Seal Dun, Bay Roan, Bay Dun, Bay Dun Roan (and Grulla Roan on black). They count inside their family
 * (Seal Brown Roan also takes the roan-and-dun seal brown horses, as the engine names them). Their
 * expected shares below come from the fitted roan/dun rate 0.0135, not from the bead.
 *
 * Every expected share is a constant (bead targets, or the stated fit), never read from the shadeBias or
 * alleleWeights under test, so a wrong weight copied into the seed and migration fails here. One
 * million rolls count the families; genotypes come from one stream and the horses of each family are
 * named on a stream of their own. Every shade tolerance is at most 0.15 and smaller than the shift a
 * 0.05 change in that shade's own weight would cause (the last test proves it).
 *
 * Equoria-9qwmm (Q-DESK-682 B, one 5-point step). OLD CONTRACT: E_Extension allowed only E/E (weight 1.0),
 * so every founder was E/E and no chestnut could be foaled. NEW RULING: hidden Chestnut carriers, E/E 0.95 and
 * E/e 0.05, from Nikolaeva et al., Genetika 59(9) 2023, Table 5 (Russian Riding Horse EE 61.5 percent, Ee
 * 38.5 percent, ee none; a small sample, so only the minimum step). No e/e founder, so no starter horse is a
 * visible Chestnut and no visible coat moves; two carriers can foal a Chestnut (about one foal in four). The
 * seed has no cream, no chestnut-base shades and no Seal Buckskin or Seal Perlino coats, so the seal brown
 * coats the profile can produce are the six shades plus Seal Brown Roan and Seal Dun, each named below.
 * Proof it fails on the old seed: the carrier-share, carrier-foaling and allowed-alleles checks all failed
 * against the E/E-only seed (3 failed, 9 passed) before the seed changed.
 *
 * Measured coverage (1,000,000 founders, stream seeds below; every number measured by script):
 *   family / check          founder share  stream         rolls    tolerance  sd of the share  sd multiple
 *   Black base (a/a)        75.03          genotype       1000000  0.15       0.043            3.5
 *   Seal Brown base (At/a)  5.00           genotype       1000000  0.15       0.022            6.9
 *   Bay base (A/a)          19.97          genotype       1000000  0.15       0.040            3.7
 *   E/e carriers            5.01           genotype       1000000  0.15       0.022            6.9
 *   Seal brown shades, within the family (about 50,000 horses, scale 5): tolerance 0.05, 6.4 sd or more.
 *   Rare families: none (Seal Brown is 5.00, no cream, no silver, no pattern); Seal Brown Roan and Seal Dun
 *   are the 0.07 leaks checked by name below. Worst deviation over five other seeds (111, 222, 333, 444, 555):
 *   family shares 0.076 (Seal Brown 5.076), carriers 0.035 (4.966), worst shade 0.045 (main seed 0.052),
 *   against shade tolerances of 0.05 (seal brown) and 0.1 (bay, black).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Owner rulings 2026-12-30 (chat-1230-no-foal-only-colors, Q-DESK-1309 B; Equoria-dklvd.3; they authorize changing this test).
 * Old contract: E/E 0.95 and E/e 0.05, so no new horse was chestnut. New contract: E/e 0.045 and e/e 0.005, so chestnut, with its
 * Dun and Roan forms, is sold as a rare color. Every other share is the older one above, times 0.995. A stream of their own
 * counts the chestnuts, because a Red Dun Roan is about one new horse in a million.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { noteWrongPlainName } from './plainCoatNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Orlov-Rostopchin.txt');
const rolls = 1000000;
const chestnutRolls = 400000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealKeys = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'];
const blackNames = ['Nonfading Black', 'Fading Black'];
const chestnutNames = ['Standard', 'Red', 'Light', 'Golden', 'Dark', 'Liver'].map(shade => `${shade} Chestnut`);
const familyNames = {
  Black: [...blackNames, 'Blue Roan', 'Grulla', 'Grulla Roan'],
  'Seal Brown': [...sealNames, 'Seal Brown Roan', 'Seal Dun'],
  Bay: [...bayNames, 'Bay Roan', 'Bay Dun', 'Bay Dun Roan'],
  Chestnut: [...chestnutNames, 'Red Dun', 'Red Roan', 'Red Dun Roan'],
};

// Whole-breed family percents of the fit (see COST 1: black 75 = 73 + roan 1 + dun 1 of the bead), times 0.995.
const familyPercent = { Black: 74.625, 'Seal Brown': 4.975, Bay: 19.9, Chestnut: 0.5 };
const plainBlackPercent = 72.6237;
const blueRoanPercent = 0.9938;
const grullaPercent = 0.9938;
// COST 2 leaks, percent of all horses, from the fitted roan/dun rate 0.0135 (not bead targets).
const leakPercent = {
  'Seal Brown Roan': 0.0672,
  'Seal Dun': 0.0663,
  'Bay Roan': 0.265,
  'Bay Dun': 0.265,
  'Bay Dun Roan': 0.0036,
  'Grulla Roan': 0.0136,
};
// Percent of the chestnut horses, from the same rate, with the limit (4.2 sampling deviations at chestnutRolls).
const chestnutForms = [
  ['Chestnut', chestnutNames, 97.318, 0.107],
  ['Red Dun', ['Red Dun'], 1.3318, 0.076],
  ['Red Roan', ['Red Roan'], 1.3318, 0.076],
  ['Red Dun Roan', ['Red Dun Roan'], 0.0182, 0.009],
];

// Hard-coded shade targets from bead Equoria-tum3c (percentages of all generated horses). The black
// shades are the bead's own (0.77 and 0.23) of plain black; the bay shades are the bead's shares of its Bay 6 applied to the fitted
// bay family 20; the seal brown shades are one sixth of the fitted seal brown family (COST 1).
const beadBlackShade = { 'Nonfading Black': 55.9202, 'Fading Black': 16.7035 };
const beadBayShade = {
  'Standard Bay': 2.9106,
  'Golden Bay': 0.5346,
  'Blood Bay': 0.7128,
  'Copper Bay': 0.5346,
  'Mahogany Bay': 0.9504,
  'Honey Bay': 0.297,
};
const beadBayTotal = 6;
// Each shade check: the name counted, the family it is counted in, the shadeBias map and key whose
// weight sets it, the expected percent of the whole breed, the scale of the plain horses of that family
// and the tolerance in points (none above 0.15).
const shadeChecks = [
  ...[
    ['Standard Bay', 'standard'],
    ['Golden Bay', 'light'],
    ['Blood Bay', 'blood'],
    ['Copper Bay', 'copper'],
    ['Mahogany Bay', 'dark'],
    ['Honey Bay', 'honey'],
  ].map(([name, key]) => ({
    name,
    family: 'Bay',
    map: 'Bay',
    key,
    percent: (beadBayShade[name] / beadBayTotal) * familyPercent.Bay,
    scale: familyPercent.Bay,
    names: bayNames,
    tolerance: 0.1,
  })),
  ...blackNames.map((name, index) => ({
    name,
    family: 'Black',
    map: 'Black',
    key: ['standard', 'faded'][index],
    percent: beadBlackShade[name],
    scale: plainBlackPercent,
    names: blackNames,
    tolerance: 0.1,
  })),
  ...sealNames.map((name, index) => ({
    name,
    family: 'Seal Brown',
    map: 'Seal Brown',
    key: sealKeys[index],
    percent: familyPercent['Seal Brown'] / 6,
    scale: familyPercent['Seal Brown'],
    names: sealNames,
    tolerance: 0.05,
  })),
];

// e/e is chestnut; then A/a is bay, At/a seal brown, a/a black (the only A_Agouti genotypes the seed weights).
const familyOf = genotype =>
  genotype.E_Extension === 'e/e' ? 'Chestnut' : ({ 'a/a': 'Black', 'At/a': 'Seal Brown' }[genotype.A_Agouti] ?? 'Bay');

describe('Orlov-Rostopchin coat colors (Equoria-tum3c)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let familyMismatches = 0;
  let offList = 0;
  const familyHorses = { Black: 0, 'Seal Brown': 0, Bay: 0, Chestnut: 0 };
  const chestnutCounts = new Map();
  const wrongNames = new Set();
  const extensionCounts = new Map();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Orlov-Rostopchin.txt'));
    const rng = seededRng(20261214881);
    const shadeRng = {
      Black: seededRng(20261214882),
      'Seal Brown': seededRng(20261214883),
      Bay: seededRng(20261214884),
      Chestnut: seededRng(20261214885),
    };
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const family = familyOf(genotype);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng[family]);
      noteWrongPlainName(wrongNames, genotype, phenotype.colorName);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
        'hasTobiano',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.isGrey) {
        flags.add('isGrey');
      }
      familyHorses[family]++;
      extensionCounts.set(genotype.E_Extension, (extensionCounts.get(genotype.E_Extension) ?? 0) + 1);
      if (!familyNames[family].includes(phenotype.colorName)) {
        familyMismatches++;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
    const chestnutRng = seededRng(20261214886);
    for (let i = 0; i < chestnutRolls; i++) {
      const genotype = { ...generateGenotype(profile, chestnutRng), E_Extension: 'e/e' };
      const { colorName } = calculateBreedPhenotype(genotype, profile, chestnutRng);
      noteWrongPlainName(wrongNames, genotype, colorName);
      chestnutCounts.set(colorName, (chestnutCounts.get(colorName) ?? 0) + 1);
    }
  }, 200000);

  const percentOf = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  // Whole-breed share of one shade: its share of the plain horses of the family times the family scale.
  const measured = ({ name, names, scale }) => {
    const plain = names.reduce((sum, n) => sum + (counts.get(n) ?? 0), 0);
    return ((counts.get(name) ?? 0) / plain) * scale;
  };

  it('rolls only the named coats and their roan and dun forms, with no pattern flags and every genotype on the allowed list', () => {
    const known = new Set(Object.values(familyNames).flat());
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(familyMismatches).toBe(0);
    expect(offList).toBe(0);
  });

  it('gives every horse a name that fits its own genes', () => {
    expect([...wrongNames]).toEqual([]);
  });

  it('rolls the rare chestnuts: every shade, Red Dun and Red Roan among all horses, and each form at its share of them', () => {
    for (const name of [...chestnutNames, 'Red Dun', 'Red Roan']) {
      expect([name, counts.has(name)]).toEqual([name, true]);
    }
    expect(Math.abs(percentOf(familyNames.Chestnut) - 0.5)).toBeLessThan(0.03);
    expect(Math.abs(percentOf(['Red Dun']) - 0.0067)).toBeLessThan(0.0035);
    expect(Math.abs(percentOf(['Red Roan']) - 0.0067)).toBeLessThan(0.0035);
    for (const [form, names, percent, limit] of chestnutForms) {
      const share = (names.reduce((sum, name) => sum + (chestnutCounts.get(name) ?? 0), 0) / chestnutRolls) * 100;
      expect([form, Math.abs(share - percent) < limit]).toEqual([form, true]);
    }
  });

  it('rolls black 74.625, seal brown 4.975, bay 19.9 and chestnut 0.5 of all horses, each family with its own roan and dun forms', () => {
    for (const [family, percent] of Object.entries(familyPercent)) {
      expect([family, Math.abs((familyHorses[family] / rolls) * 100 - percent) < 0.15]).toEqual([family, true]);
    }
  });

  it('rolls plain black 72.62, Blue Roan and Grulla 0.99 (the bead asks 73, 1 and 1)', () => {
    expect(Math.abs(percentOf(blackNames) - plainBlackPercent)).toBeLessThan(0.15);
    expect(Math.abs(percentOf(['Blue Roan']) - blueRoanPercent)).toBeLessThan(0.1);
    expect(Math.abs(percentOf(['Grulla']) - grullaPercent)).toBeLessThan(0.1);
  });

  it('rolls the unlisted roan and dun forms on the seal brown and bay bases at the fitted small rates', () => {
    for (const [name, percent] of Object.entries(leakPercent)) {
      const tolerance = percent < 0.05 ? 0.01 : 0.03;
      expect([name, Math.abs(percentOf([name]) - percent) < tolerance]).toEqual([name, true]);
    }
  });

  it('rolls each bay shade at its share of the bead Bay 6, scaled to the bay family', () => {
    for (const check of shadeChecks.filter(c => c.map === 'Bay')) {
      expect([check.name, Math.abs(measured(check) - check.percent) < check.tolerance]).toEqual([check.name, true]);
    }
  });

  it('rolls each seal brown shade at one sixth of the seal brown family', () => {
    for (const check of shadeChecks.filter(c => c.map === 'Seal Brown')) {
      expect([check.name, Math.abs(measured(check) - check.percent) < check.tolerance]).toEqual([check.name, true]);
    }
  });

  it('rolls the black shades at 0.77 nonfading and 0.23 fading of the bead', () => {
    for (const check of shadeChecks.filter(c => c.map === 'Black')) {
      expect([check.name, Math.abs(measured(check) - check.percent) < check.tolerance]).toEqual([check.name, true]);
    }
  });

  it('rolls 4.5 percent of founders as hidden Chestnut carriers (E/e), 95 percent E/E and 0.5 percent e/e (Q-DESK-1309 B)', () => {
    const share = genotype => ((extensionCounts.get(genotype) ?? 0) / rolls) * 100;
    expect(Math.abs(share('E/e') - 4.5)).toBeLessThan(0.15);
    expect(Math.abs(share('E/E') - 95)).toBeLessThan(0.15);
    expect(Math.abs(share('e/e') - 0.5)).toBeLessThan(0.03);
    expect([...extensionCounts.keys()].sort()).toEqual(['E/E', 'E/e', 'e/e']);
  });

  it('lets two carriers foal a Chestnut (about one foal in four)', () => {
    const rng = seededRng(20261221271);
    const phenotypeRng = seededRng(20261221272);
    const foals = 8000;
    let chestnuts = 0;
    let chestnutNamed = 0;
    for (let i = 0; i < foals; i++) {
      const sire = { ...generateGenotype(profile, rng), E_Extension: 'E/e' };
      const dam = { ...generateGenotype(profile, rng), E_Extension: 'E/e' };
      const foal = inheritColorGenotype(sire, dam, profile, rng);
      if (foal.E_Extension === 'e/e') {
        chestnuts++;
        if (/Chestnut|Red Dun|Red Roan/.test(calculateBreedPhenotype(foal, profile, phenotypeRng).colorName)) {
          chestnutNamed++;
        }
      }
    }
    expect(Math.abs((chestnuts / foals) * 100 - 25)).toBeLessThan(2);
    expect(chestnutNamed).toBe(chestnuts);
  });

  it('rolls Wild Bay from the A+ pairs only, and never a gray, cream or pinto founder', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
    expect([...counts.keys()].filter(name => /Grey|Palomino|Buckskin|Cream|Silver/.test(name))).toEqual([]);
  });

  it('keeps every shade tolerance at 0.15 or less and smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { name, tolerance, map, key, scale } of shadeChecks) {
      expect(tolerance).toBeLessThanOrEqual(0.15);
      const weights = profile.shadeBias[map];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * scale;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed)) * scale - base);
      });
      expect([name, tolerance < Math.min(...shifts)]).toEqual([name, true]);
    }
  });

  it('keeps the seed file to a black, seal brown, bay and rare chestnut base with roan and dun only', () => {
    const open = ['E_Extension', 'A_Agouti', 'D_Dun', 'Rn_Roan'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'E/E': 0.95, 'E/e': 0.045, 'e/e': 0.005 });
    expect(profile.allowedAlleles.A_Agouti).toEqual(['a/a', 'A/a', 'At/a', 'A+/A+', 'A+/a', 'A+/A', 'A+/At']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Bay Dun Roan',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Chestnut',
      'Grulla',
      'Grulla Roan',
      'Red Dun',
      'Red Dun Roan',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
      'Seal Dun',
    ]);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
