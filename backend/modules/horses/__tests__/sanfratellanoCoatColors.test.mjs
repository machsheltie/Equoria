/**
 * Sanfratellano coat colors (Equoria-4vnp4, Q-DESK-682 B), from Dot's color audit. Targets are game estimates, never shown to
 * players.
 *
 * Old contract (seed before this bead): E_Extension e/e 0.03, E/e 0.25, E/E 0.72; A_Agouti a/a 0.55, A/a 0.32, A/A 0.032,
 * A/At 0.016, At/At 0.002, At/a 0.08. Shares of the whole breed by script through the real namer: Chestnut 3, Black 53.35,
 * Bay 35.696, Seal Brown 7.954 (Bay with Seal Brown 43.65).
 * Research direction (never copied as a target): the MASAF/ANAREAI 2026 standard accepts only Bay and Black coats, so visible
 * Chestnut is outside the registry palette; the hidden carriers stay (no stallion-only rule is modeled) and e/e stays an
 * allowed genotype so carrier pairings can still produce it.
 * New contract: one step away from visible Chestnut, capped at 5 points: e/e 0.03 -> 0, given to E/E (0.72 -> 0.75). E/e stays
 * 0.25 and every Agouti and shade weight is unchanged, so Black and Bay rise in proportion. Shares of the whole breed by the
 * same script: Chestnut 0, Black 55, Bay 36.8, Seal Brown 8.2 (Bay with Seal Brown 45). No Dun, Roan, Cream, Grey or pattern:
 * the breed has no gene for them (its Dun alleles are nd1 and nd2, neither is Dun).
 *
 * Every share below is a hard-coded percent of the whole breed (family x shade weight, from the arithmetic above), never read
 * from the seed. Every shade check is capped at 0.15 points and every family check at 0.3, each at about 4 sampling deviations
 * of its own share (tolerance = min(cap, 4.2 deviations)); a 0.05 change of any shade weight moves its share by 0.33 points
 * or more, so it fails.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; tolerances in points; deviations =
 * tolerance / sampling deviation of that share at the stated rolls, by script):
 *   family (shadeBias)  founder share  stream (rolls)                         shade tolerance (points)        deviations
 *   Black               55%            whole-breed, 2 shades (1.4M)           Nonfading .1500 (cap), Fading .1500 (cap)  3.97 each
 *   Bay                 36.8%          whole-breed, 3 shades (1.4M)           Standard .1258, Light(Golden) .1112,
 *                                                                              Dark(Mahogany) .1112                      4.20 each
 *   Seal Brown          8.2%           forced-loci within-family, 7 (0.9M)    .1500 (cap) of the family's own share each  4.07
 *   Family checks on the whole-breed stream: Black .1766, Bay .1712, Seal Brown .0974, Bay with Seal Brown .1764 (all 4.20).
 *   Genotype shares on the whole stream, 0.1537 points each (4.20): E/e 25, E/E 75, a/a 55.
 *   Seal Brown is 8.2% of founders and its six shades 1.3667% each, so they get a forced-loci stream (E/e and E/E at
 *   0.25:0.75, At/a and At/At at 0.08:0.002, every other locus as seeded) checked within the family. Every seal brown modifier the
 *   namer can name is checked by its own name, and none rolls (no Dun, Cream, Pearl, Champagne, Silver or Roan gene).
 * Seeds: whole-breed 20264201, forced seal brown 20264202 (arbitrary, fixed before any run). Five other pairs of seeds were run
 * by scratch script on the same streams; the worst deviation found is stated in the Equoria-4vnp4 fix1 report.
 *
 * Drives the real generator and color engine with the real seed profile.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream.
 *
 * Equoria-dklvd.2 (owner ruling Q-DESK-1327, which authorises changing this test). Old contract: e/e 0, so no new horse is
 * Chestnut, only the foal of two carriers. New contract: no color comes in foals only, so e/e takes 0.005 from E/e. Shares
 * of the breed: Black 54.725, Bay 36.616, Seal Brown 8.159, Chestnut 0.5. The shares in the older text above are
 * from before this ruling.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Sanfratellano.txt');
const wholeRolls = 1400000;
const sealRolls = 1000000;
const wholeSeed = 20264201;
const sealSeed = 20264202;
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
const bayNames = ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const blackNames = ['Nonfading Black', 'Fading Black'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
// Percent of the whole breed, hard-coded from the weights: 0.995 of the shares before the rare Chestnut, and Chestnut 0.5.
const shadeTargets = [
  { names: ['Nonfading Black'], percent: 27.3625, family: 54.725, own: 0.5, total: 1 },
  { names: ['Fading Black'], percent: 27.3625, family: 54.725, own: 0.5, total: 1 },
  { names: ['Golden Bay'], percent: 3.2641, family: 36.616, own: 0.3, total: 1 },
  { names: ['Standard Bay'], percent: 17.7712, family: 36.616, own: 0.4, total: 1 },
  { names: ['Mahogany Bay'], percent: 5.8028, family: 36.616, own: 0.3, total: 1 },
  { names: ['Blood Bay'], percent: 4.3521, family: 36.616, own: 0.3, total: 1 },
  { names: ['Copper Bay'], percent: 3.2641, family: 36.616, own: 0.3, total: 1 },
  { names: ['Honey Bay'], percent: 1.8134, family: 36.616, own: 0.3, total: 1 },
  { names: ['Standard Chestnut'], percent: 0.145, family: 0.5, own: 0.29, total: 1 },
  { names: ['Red Chestnut'], percent: 0.16, family: 0.5, own: 0.32, total: 1 },
  { names: ['Light Chestnut'], percent: 0.055, family: 0.5, own: 0.11, total: 1 },
  { names: ['Golden Chestnut'], percent: 0.035, family: 0.5, own: 0.07, total: 1 },
  { names: ['Dark Chestnut'], percent: 0.0525, family: 0.5, own: 0.105, total: 1 },
  { names: ['Liver Chestnut'], percent: 0.0525, family: 0.5, own: 0.105, total: 1 },
];
const familyTargets = [
  { label: 'Black', names: blackNames, percent: 54.725 },
  { label: 'Bay', names: bayNames, percent: 36.616 },
  { label: 'Seal Brown', names: sealNames, percent: 8.159 },
  { label: 'Bay with Seal Brown', names: [...bayNames, ...sealNames], percent: 44.775 },
  { label: 'Chestnut', names: chestnutNames, percent: 0.5 },
];
// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
// Every seal brown name the real namer can produce besides the plain family (named by shade). The breed has no gene for any of
// them, so none rolls.
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);
const knownNames = new Set([...bayNames, ...blackNames, ...sealNames, ...chestnutNames]);
const patternFlags = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

describe('Sanfratellano coat colors (Equoria-4vnp4)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, 'a/a': 0, dun: 0 };
  const flags = new Set();
  const shadeCounts = new Map();
  const sealCounts = new Map();
  const sealFlags = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Sanfratellano.txt'));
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
    // weights; checked within the family because Seal Brown is about 8% of founders.
    const forced = JSON.parse(JSON.stringify(profile));
    forced.alleleWeights.E_Extension = { 'E/e': 0.25, 'E/E': 0.75 };
    forced.alleleWeights.A_Agouti = { 'At/a': 0.08, 'At/At': 0.002 };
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

  it('reads its own seed file: the parsed breed name is exactly Sanfratellano and only listed genotypes roll', () => {
    expect(breedName).toBe('Sanfratellano');
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(offList).toBe(0);
  });

  it('stores the extension weights exactly and leaves the agouti weights alone', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.005, 'E/e': 0.245, 'E/E': 0.75 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.55,
      'A/a': 0.3168,
      'A/A': 0.0317,
      'A/At': 0.016,
      'At/At': 0.002,
      'At/a': 0.08,
      'A+/A': 0.0003,
      'A+/a': 0.0032,
    });
  });

  it('rolls e/e at its rare share and keeps 24.5 per cent Chestnut carriers', () => {
    for (const [label, count, percent] of [
      ['e/e', genotypeCounts['e/e'], 0.5],
      ['E/e', genotypeCounts['E/e'], 24.5],
      ['E/E', genotypeCounts['E/E'], 75],
      ['a/a', genotypeCounts['a/a'], 55],
    ]) {
      const tolerance = shareTolerance(percent, wholeRolls, familyCap);
      expect([label, Math.abs((count / wholeRolls) * 100 - percent) < tolerance]).toEqual([label, true]);
    }
  });

  it('rolls each Black, Bay and Chestnut shade at its share of the whole breed (at most 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls the plain coat families at their whole-breed shares (Black 54.725, Bay 36.616, Seal Brown 8.159, Chestnut 0.5)', () => {
    for (const { names, percent } of familyTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls each Seal Brown shade at one sixth of the family on a forced-loci stream (family 8.159% of founders)', () => {
    expect(sealCounts.size).toBe(sealNames.length);
    const within = 100 / 6;
    for (const name of sealNames) {
      const share = ((sealCounts.get(name) ?? 0) / sealRolls) * 100;
      expect([name, Math.abs(share - within) < shareTolerance(within, sealRolls, shadeCap)]).toEqual([name, true]);
    }
    expect(shareTolerance(within, sealRolls, shadeCap) / sampleDeviation(within, sealRolls)).toBeGreaterThanOrEqual(4);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name), sealCounts.has(name)]).toEqual([name, false, false]);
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
    const oldE = { 'e/e': 0.03, 'E/e': 0.25, 'E/E': 0.72 };
    const e = profile.alleleWeights.E_Extension;
    const a = profile.alleleWeights.A_Agouti;
    const black = (1 - e['e/e']) * a['a/a'];
    const bayFamily = (1 - e['e/e']) * (1 - a['a/a']);
    expect(Math.abs(black - 0.97 * 0.55)).toBeLessThanOrEqual(cap);
    expect(Math.abs(bayFamily - 0.97 * 0.45)).toBeLessThanOrEqual(cap);
    // Direction: away from visible Chestnut only; the carriers give the rare Chestnut its 0.005 (Equoria-dklvd.2).
    expect(oldE['e/e'] - e['e/e']).toBeCloseTo(0.025, 12);
    expect(oldE['E/e'] - e['E/e']).toBeCloseTo(0.005, 12);
    expect(e['E/E'] - oldE['E/E']).toBeCloseTo(0.03, 12);
    for (const key of Object.keys(oldE)) {
      expect([key, Math.abs(e[key] - oldE[key]) <= cap]).toEqual([key, true]);
    }
  });
});
