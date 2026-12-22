/**
 * Yonaguni horse coat colors (Equoria-rcosd, Q-DESK-682 B), from Dot's color audit. Targets are game estimates, never shown to
 * players.
 *
 * Old contract (seed before this bead): E_Extension e/e 0.60, E/e 0.32, E/E 0.08; A_Agouti a/a 0.30, A/a 0.40, A/A 0.128,
 * A/At 0.064, At/At 0.008, At/a 0.10. Shares of the whole breed by arithmetic: Chestnut 60, Black 12, Bay 23.68, Seal Brown 4.32
 * (Bay with Seal Brown 28).
 * Research direction (never copied as a target): the JEAA registration table lists Bay, Dark Bay, Chestnut and Black, and the
 * conservation association describes mainly Bay shades. Chestnut is not banned, only less common than ours.
 * New contract: one 5-point step away from Chestnut: e/e 0.60 -> 0.55, given to the carriers (E/e 0.32 -> 0.37); E/E stays 0.08
 * and every Agouti and shade weight is unchanged, so Black and Bay rise in proportion. Shares of the whole breed: Chestnut 55,
 * Black 13.5, Bay 26.64, Seal Brown 4.86 (Bay with Seal Brown 31.5). No Dun, Roan, Cream, Grey or pattern: the breed has no
 * gene for them (its Dun alleles are nd1 and nd2, neither is Dun).
 *
 * Every share below is a hard-coded percent of the whole breed (family x shade weight, from the arithmetic above), never read
 * from the seed. Every shade check is capped at 0.15 points and every family check at 0.3, each at about 4 sampling deviations
 * of its own share (tolerance = min(cap, 4.2 deviations)); a 0.05 change of any shade weight moves its share by 0.3 points or
 * more, so it fails.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; tolerances in points; deviations =
 * tolerance / sampling deviation of that share at the stated rolls, by script):
 *   family (shadeBias)  founder share  stream (rolls)                          shade tolerance (points)             deviations
 *   Chestnut            55%            whole-breed, 3 shades (1.4M)            Light .1318, Red .1470,
 *                                                                               Dark+Liver .1318 (one shade, two names) 4.20 each
 *   Black               13.5%          whole-breed, 2 shades (1.4M)            Nonfading .0891, Fading .0891           4.20 each
 *   Bay                 26.64%         whole-breed, 3 shades (1.4M)            Standard .1095, Golden .0963,
 *                                                                               Mahogany .0963                          4.20 each
 *   Seal Brown          4.86%          forced-loci within-family, 7 (1.0M)     .1470 of the family's own share each    4.20
 *   Family checks on the whole-breed stream: Chestnut .1766, Black .1213, Bay .1569, Seal Brown .0763, Bay with Seal Brown
 *   .1649 (all 4.20). Genotype shares on the whole stream: e/e .1766, E/e .1714, E/E .0963, a/a .1627 points (4.20).
 *   Seal Brown is 4.86% of founders and its seven shades 0.694% each, so they get a forced-loci stream (E/e and E/E at 0.37:0.08,
 *   At/a and At/At at 0.10:0.008, every other locus as seeded) checked within the family. Every seal brown modifier the namer
 *   can name is checked by its own name, and none rolls (no Dun, Cream, Pearl, Champagne, Silver or Roan gene).
 * Seeds: whole-breed 20264301, forced seal brown 20264302 (arbitrary, fixed before any run). Five other pairs of seeds were run
 * by scratch script on the same streams; the worst deviation found is stated in the Equoria-rcosd report.
 *
 * Drives the real generator and color engine with the real seed profile.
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
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Yonaguni horse.txt');
const wholeRolls = 1400000;
const sealRolls = 1000000;
const wholeSeed = 20264301;
const sealSeed = 20264302;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));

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
const bayNames = ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const blackNames = ['Nonfading Black', 'Fading Black'];
// Percent of the whole breed, hard-coded (see the header for the arithmetic): Chestnut 55 x 0.3, 0.4, 0.3; Black 13.5 / 2;
// Bay 26.64 x 0.3, 0.4, 0.3. Dark Chestnut and Liver Chestnut are one shade (the genotype picks the name), so only their sum
// is a target.
const shadeTargets = [
  { names: ['Light Chestnut'], percent: 6.05, family: 55, own: 0.3, total: 1 },
  { names: ['Red Chestnut'], percent: 17.6, family: 55, own: 0.4, total: 1 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 11.55, family: 55, own: 0.3, total: 1 },
  { names: ['Standard Chestnut'], percent: 15.95, family: 55, own: 0.3, total: 1 },
  { names: ['Golden Chestnut'], percent: 3.85, family: 55, own: 0.3, total: 1 },
  { names: ['Nonfading Black'], percent: 6.75, family: 13.5, own: 0.5, total: 1 },
  { names: ['Fading Black'], percent: 6.75, family: 13.5, own: 0.5, total: 1 },
  { names: ['Golden Bay'], percent: 2.3762, family: 26.64, own: 0.3, total: 1 },
  { names: ['Standard Bay'], percent: 12.9372, family: 26.64, own: 0.4, total: 1 },
  { names: ['Mahogany Bay'], percent: 4.2244, family: 26.64, own: 0.3, total: 1 },
  { names: ['Blood Bay'], percent: 3.1683, family: 26.64, own: 0.3, total: 1 },
  { names: ['Copper Bay'], percent: 2.3762, family: 26.64, own: 0.3, total: 1 },
  { names: ['Honey Bay'], percent: 1.3201, family: 26.64, own: 0.3, total: 1 },
];
const familyTargets = [
  { label: 'Chestnut', names: chestnutNames, percent: 55 },
  { label: 'Black', names: blackNames, percent: 13.5 },
  { label: 'Bay', names: bayNames, percent: 26.64 },
  { label: 'Seal Brown', names: sealNames, percent: 4.86 },
  { label: 'Bay with Seal Brown', names: [...bayNames, ...sealNames], percent: 31.5 },
];
// Every seal brown name the real namer can produce besides the plain family (named by shade). The breed has no gene for any of
// them, so none rolls.
const absentSealModifierNames = [
  'Seal Dun',
  'Seal Brown Roan',
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Mushroom Seal Brown',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Buckskin',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino',
  'Seal Perlino Pearl',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];
const knownNames = new Set([...chestnutNames, ...bayNames, ...blackNames, ...sealNames]);
const patternFlags = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

describe('Yonaguni horse coat colors (Equoria-rcosd)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, 'a/a': 0, dun: 0 };
  const flags = new Set();
  const shadeCounts = new Map();
  const sealCounts = new Map();
  const sealFlags = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Yonaguni horse.txt'));
    const rng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.E_Extension]++;
      if (genotype.A_Agouti === 'a/a') {
        genotypeCounts['a/a']++;
      }
      if (genotype.D_Dun.includes('D')) {
        genotypeCounts.dun++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Forced loci: only the horses that are Seal Brown (At/a or At/At with an E-positive pair), at the seed's own relative
    // weights; checked within the family because Seal Brown is under 5% of founders.
    const forced = JSON.parse(JSON.stringify(profile));
    forced.alleleWeights.E_Extension = { 'E/e': 0.37, 'E/E': 0.08 };
    forced.alleleWeights.A_Agouti = { 'At/a': 0.1, 'At/At': 0.008 };
    const sealRng = seededRng(sealSeed);
    for (let i = 0; i < sealRolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(forced, sealRng), forced, sealRng);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          sealFlags.add(flag);
        }
      }
      sealCounts.set(phenotype.colorName, (sealCounts.get(phenotype.colorName) ?? 0) + 1);
    }
  }, 300000);

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('reads its own seed file: the parsed breed name is exactly Yonaguni horse and only listed genotypes roll', () => {
    expect(breedName).toBe('Yonaguni horse');
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(offList).toBe(0);
  });

  it('stores the extension weights exactly and leaves the agouti weights alone', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.55, 'E/e': 0.37, 'E/E': 0.08 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.3,
      'A/a': 0.396,
      'A/A': 0.1267,
      'A/At': 0.064,
      'At/At': 0.008,
      'At/a': 0.1,
      'A+/A': 0.0013,
      'A+/a': 0.004,
    });
  });

  it('rolls each extension and agouti genotype at its share of the whole breed', () => {
    for (const [label, count, percent] of [
      ['e/e', genotypeCounts['e/e'], 55],
      ['E/e', genotypeCounts['E/e'], 37],
      ['E/E', genotypeCounts['E/E'], 8],
      ['a/a', genotypeCounts['a/a'], 30],
    ]) {
      const tolerance = shareTolerance(percent, wholeRolls, familyCap);
      expect([label, Math.abs((count / wholeRolls) * 100 - percent) < tolerance]).toEqual([label, true]);
    }
  });

  it('rolls each Chestnut, Black and Bay shade at its share of the whole breed (at most 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls the plain coat families at their whole-breed shares (Chestnut 55, Black 13.5, Bay 26.64, Seal Brown 4.86, Bay with Seal Brown 31.5)', () => {
    for (const { names, percent } of familyTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls each Seal Brown shade at one sixth of the family on a forced-loci stream (family 4.86% of founders)', () => {
    expect(sealCounts.size).toBe(sealNames.length);
    const within = 100 / 6;
    for (const name of sealNames) {
      const share = ((sealCounts.get(name) ?? 0) / sealRolls) * 100;
      expect([name, Math.abs(share - within) < shareTolerance(within, sealRolls, shadeCap)]).toEqual([name, true]);
    }
    expect(shareTolerance(within, sealRolls, shadeCap) / sampleDeviation(within, sealRolls)).toBeGreaterThanOrEqual(4);
  });

  it('rolls no seal brown modifier, Dun, Roan or pattern, and no color the breed does not carry', () => {
    expect(absentSealModifierNames.filter(name => shadeCounts.has(name) || sealCounts.has(name))).toEqual([]);
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    expect([...sealCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    expect(genotypeCounts.dun).toBe(0);
    expect([...flags, ...sealFlags]).toEqual([]);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    for (const locus of ['Cr_Cream', 'Z_Silver', 'Ch_Champagne', 'G_Gray', 'Rn_Roan', 'Prl_Pearl']) {
      expect([locus, profile.allowedAlleles[locus].length]).toEqual([locus, 1]);
    }
  });

  it('keeps the shade tables as the seed states them (hard-coded)', () => {
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias['Seal Brown']).toEqual({
      standard: 0.167,
      dark: 0.167,
      light: 0.167,
      black: 0.167,
      mahogany: 0.167,
      chocolate: 0.167,
    });
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });

  it('uses tolerances tighter than the shift a 0.05 change of the shade own weight would cause', () => {
    for (const { names, percent, family, own, total } of shadeTargets) {
      const at = delta => (family * (own + delta)) / (total + delta);
      const shift = Math.min(Math.abs(at(0.05) - at(0)), Math.abs(at(-0.05) - at(0)));
      expect([names, shareTolerance(percent, wholeRolls, shadeCap) < shift]).toEqual([names, true]);
    }
    const within = 100 / 6;
    // Seal Brown within the family: own 0.143 of a total 1.001; +/-0.05 on one shade.
    const sealAt = delta => (100 * (0.143 + delta)) / (1.001 + delta);
    const sealShift = Math.min(Math.abs(sealAt(0.05) - sealAt(0)), Math.abs(sealAt(-0.05) - sealAt(0)));
    expect(shareTolerance(within, sealRolls, shadeCap)).toBeLessThan(sealShift);
  });

  it('moves no family more than 5 points of the starting horses from the old contract (Q-DESK-682 B)', () => {
    const cap = 0.05 + 1e-12;
    const oldE = { 'e/e': 0.6, 'E/e': 0.32, 'E/E': 0.08 };
    const e = profile.alleleWeights.E_Extension;
    const a = profile.alleleWeights.A_Agouti;
    const black = (1 - e['e/e']) * a['a/a'];
    const bayFamily = (1 - e['e/e']) * (1 - a['a/a']);
    expect(Math.abs(black - 0.4 * 0.3)).toBeLessThanOrEqual(cap);
    expect(Math.abs(bayFamily - 0.4 * 0.7)).toBeLessThanOrEqual(cap);
    expect(Math.abs(e['e/e'] - oldE['e/e'])).toBeLessThanOrEqual(cap);
    // Direction: away from Chestnut only, toward the carriers; E/E keeps its weight.
    expect(oldE['e/e'] - e['e/e']).toBeCloseTo(0.05, 12);
    expect(e['E/e'] - oldE['E/e']).toBeCloseTo(0.05, 12);
    expect(e['E/E']).toBe(oldE['E/E']);
  });
});
