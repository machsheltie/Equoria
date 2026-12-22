/**
 * Sardinian Anglo-Arab coat colors (Equoria-u2fyk, Q-DESK-682 B), from Dot's color audit. Targets are game estimates, never
 * shown to players.
 *
 * Old contract (seed before this bead): A_Agouti a/a 0.20, A/a 0.36, A/A 0.224, A/At 0.112, At/At 0.014, At/a 0.09;
 * E_Extension e/e 0.30, E/e 0.42, E/E 0.28; Grey g/g 0.85, G/g 0.15. Shares of the whole breed by script through the real
 * namer: Grey 15, and of all founders (Grey excluded) Chestnut 25.5, Bay 41.412, Black 11.9, Seal Brown 6.188.
 * Research direction (never copied as a target): the Sardinian government standard and MASAF name Bay, Chestnut and the less
 * frequent Grey, and no Black. This is not a ban or a measured rate, so Black moves one step down and no further.
 * New contract: Black falls 4.9 points of the starting horses before Grey (14 -> 9.1: a/a 0.20 -> 0.13),. The 0.07 goes to the A/a
 * pool and keeps the ruled 0.8 : 0.2 split of Q-DESK-672 (A/a 0.36 -> 0.416, At/a 0.09 -> 0.104). Chestnut, Grey, A/A, A/At,
 * At/At, every shade table and every marking are unchanged. Shares of all founders by the same script, Grey excluded:
 * Chestnut 25.5, Bay 44.744, Black 7.735, Seal Brown 7.021. No Dun, Roan, Cream
 * or pattern: the breed has no gene for them (its Dun alleles are nd1 and nd2, neither is Dun).
 *
 * Every share below is a hard-coded percent of the whole breed (family x shade weight x 0.85 non-Grey), never read from the
 * seed. Every shade check is capped at 0.15 points and every family check at 0.3, each at about 4 sampling deviations of its
 * own share (tolerance = min(cap, 4.2 deviations)); a 0.05 change of any shade weight moves its share by 0.3 points or more.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; shares are percent of all founders;
 * every one of them is 5 per cent or more, so all ride the whole-breed stream; Seal Brown also gets a forced-loci stream
 * checked within its family). Tolerances in points; the deviation multiple is the tolerance divided by the sampling
 * deviation of that share at the stated rolls, measured by script:
 *   family (shadeBias)  founder share  stream (rolls)                     shade tolerance        deviations
 *   Chestnut            25.5           whole-breed (1.3M)                  Light/Dark+Liver .15, Red .15     4.2 or more
 *   Bay                 44.744         whole-breed (1.3M)                  Golden/Mahogany .15, Standard .15  4.2 or more
 *   Black               7.735          whole-breed (1.3M)                  Nonfading .15, Fading .15         4.2 or more
 *   Seal Brown          7.021          whole-breed (1.3M); forced (0.9M)   each .15; within family .15       4.2; 4.1 or more
 *   Family checks on the whole-breed stream: Chestnut, Bay, Black .3 (Seal Brown .15), Grey .3.
 * Seeds: whole-breed 20265301, forced seal brown 20265302 (arbitrary, fixed before any run). Five other pairs of seeds were
 * run by scratch script on the same streams (seeds 11,22,33,44,55 whole-breed; 101..505 forced): worst deviation 0.086 points
 * on the whole-breed shade checks and 0.116 on the forced Seal Brown shades, none failed. On the old seed the test fails (4 of 11).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Sardinian Anglo-Arab.txt');
const wholeRolls = 1300000;
const sealRolls = 1000000;
const nameRolls = 2000;
const wholeSeed = 20265301;
const sealSeed = 20265302;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));

const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const bayNames = ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const blackNames = ['Fading Black', 'Nonfading Black'];
const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// Percent of the whole breed, hard-coded (see the header): family share of all founders x shade weight; Seal Brown 7.021 / 7.
const shadeTargets = [
  { names: ['Light Chestnut'], percent: 2.805, family: 25.5, own: 0.11, total: 1 },
  { names: ['Red Chestnut'], percent: 8.16, family: 25.5, own: 0.32, total: 1 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 5.355, family: 25.5, own: 0.21, total: 1 },
  { names: ['Standard Chestnut'], percent: 7.395, family: 25.5, own: 0.29, total: 1 },
  { names: ['Golden Chestnut'], percent: 1.785, family: 25.5, own: 0.07, total: 1 },
  { names: ['Golden Bay'], percent: 3.9927, family: 44.744, own: 0.09, total: 1 },
  { names: ['Standard Bay'], percent: 21.738, family: 44.744, own: 0.49, total: 1 },
  { names: ['Mahogany Bay'], percent: 7.0981, family: 44.744, own: 0.16, total: 1 },
  { names: ['Blood Bay'], percent: 5.3236, family: 44.744, own: 0.12, total: 1 },
  { names: ['Copper Bay'], percent: 3.9927, family: 44.744, own: 0.09, total: 1 },
  { names: ['Honey Bay'], percent: 2.2182, family: 44.744, own: 0.05, total: 1 },
  { names: ['Nonfading Black'], percent: 3.8675, family: 7.735, own: 0.5, total: 1 },
  { names: ['Fading Black'], percent: 3.8675, family: 7.735, own: 0.5, total: 1 },
  ...sealNames.map(name => ({ names: [name], percent: 1.1702, family: 7.021, own: 0.167, total: 1.002 })),
];
const familyTargets = [
  { label: 'Chestnut', names: chestnutNames, percent: 25.5, cap: familyCap },
  { label: 'Bay', names: bayNames, percent: 44.744, cap: familyCap },
  { label: 'Black', names: blackNames, percent: 7.735, cap: familyCap },
  { label: 'Seal Brown', names: sealNames, percent: 7.021, cap: shadeCap },
];
// Every seal brown name the real namer can produce besides the plain family (named by shade). The breed has no gene for any
// of them, so none rolls.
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
const bases = {
  chestnut: { E_Extension: ['e/e'] },
  bay: { E_Extension: ['E/e', 'E/E'], A_Agouti: ['A/a', 'A/A', 'A/At'] },
  black: { E_Extension: ['E/e', 'E/E'], A_Agouti: ['a/a'] },
  seal: { E_Extension: ['E/e', 'E/E'], A_Agouti: ['At/At', 'At/a'] },
};
const forceLoci = (profile, fixed) => {
  const forced = JSON.parse(JSON.stringify(profile));
  for (const [locus, alleles] of Object.entries(fixed)) {
    forced.allowedAlleles[locus] = alleles;
    forced.alleleWeights[locus] = Object.fromEntries(alleles.map(a => [a, 1 / alleles.length]));
  }
  return forced;
};

describe('Sardinian Anglo-Arab coat colors (Equoria-u2fyk)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let wholeGrey = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, 'a/a': 0, 'g/g': 0, 'G/g': 0, dun: 0 };
  const flags = new Set();
  const shadeCounts = new Map();
  const sealCounts = new Map();
  const sealFlags = new Set();
  const unexpectedNames = new Set();
  const greyNames = [];

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Sardinian Anglo-Arab.txt'));
    const rng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.E_Extension]++;
      genotypeCounts[genotype.G_Gray]++;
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
      if (phenotype.isGrey) {
        wholeGrey++;
        if (!phenotype.colorName.endsWith('Grey')) {
          unexpectedNames.add(phenotype.colorName);
        }
      } else {
        shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
      }
    }
    // Forced loci: only the horses that are Seal Brown (At/a or At/At with an E-positive pair, no Grey), at the seed's own
    // relative weights; checked within the family.
    const forced = JSON.parse(JSON.stringify(profile));
    forced.allowedAlleles.G_Gray = ['g/g'];
    forced.alleleWeights.G_Gray = { 'g/g': 1 };
    forced.alleleWeights.E_Extension = { 'E/e': 0.42, 'E/E': 0.28 };
    forced.alleleWeights.A_Agouti = { 'At/a': 0.104, 'At/At': 0.014 };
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
    // Every Grey genotype shows a Grey coat on every base.
    for (const base of Object.values(bases)) {
      for (const grey of ['G/g', 'G/G']) {
        const greyProfile = forceLoci(profile, { ...base, G_Gray: [grey] });
        const greyRng = seededRng(sealSeed + 1);
        for (let i = 0; i < nameRolls; i++) {
          greyNames.push(
            calculateBreedPhenotype(generateGenotype(greyProfile, greyRng), greyProfile, greyRng).colorName,
          );
        }
      }
    }
  }, 300000);

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('reads its own seed file: the parsed breed name is exactly Sardinian Anglo-Arab and only listed genotypes roll', () => {
    expect(breedName).toBe('Sardinian Anglo-Arab');
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(offList).toBe(0);
  });

  it('stores the agouti weights exactly and leaves extension and Grey alone', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.13,
      'A/a': 0.4118,
      'A/A': 0.2218,
      'A/At': 0.112,
      'At/At': 0.014,
      'At/a': 0.104,
      'A+/A': 0.0022,
      'A+/a': 0.0042,
    });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.85, 'G/g': 0.15 });
  });

  it('rolls the genotypes at their weights: e/e 30, E/e 42, E/E 28, a/a 13, G/g 15 (Black cut from 20 to 13)', () => {
    for (const [label, count, percent] of [
      ['e/e', genotypeCounts['e/e'], 30],
      ['E/e', genotypeCounts['E/e'], 42],
      ['E/E', genotypeCounts['E/E'], 28],
      ['a/a', genotypeCounts['a/a'], 13],
      ['g/g', genotypeCounts['g/g'], 85],
      ['G/g', genotypeCounts['G/g'], 15],
    ]) {
      const tolerance = shareTolerance(percent, wholeRolls, familyCap);
      expect([label, Math.abs((count / wholeRolls) * 100 - percent) < tolerance]).toEqual([label, true]);
    }
  });

  it('rolls Grey on 15 per cent of founders and every Grey genotype shows a Grey coat on every base', () => {
    const tolerance = shareTolerance(15, wholeRolls, familyCap);
    expect(Math.abs((wholeGrey / wholeRolls) * 100 - 15)).toBeLessThan(tolerance);
    expect(greyNames.length).toBeGreaterThan(0);
    expect(greyNames.every(name => name.endsWith('Grey'))).toBe(true);
    expect(unexpectedNames.size).toBe(0);
  });

  it('rolls each Chestnut, Bay, Black and Seal Brown shade at its share of the whole breed (at most 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls the plain coat families at their whole-breed shares (Chestnut 25.5, Bay 44.744, Black 7.735, Seal Brown 7.021)', () => {
    for (const { names, percent, cap } of familyTargets) {
      near(names, percent, cap);
    }
  });

  it('rolls each Seal Brown shade at one sixth of the family on a forced-loci stream', () => {
    expect(sealCounts.size).toBe(sealNames.length);
    const within = 100 / 6;
    for (const name of sealNames) {
      const share = ((sealCounts.get(name) ?? 0) / sealRolls) * 100;
      expect([name, Math.abs(share - within) < shareTolerance(within, sealRolls, shadeCap)]).toEqual([name, true]);
    }
    expect(shareTolerance(within, sealRolls, shadeCap) / sampleDeviation(within, sealRolls)).toBeGreaterThanOrEqual(4);
  });

  it('rolls no seal brown modifier (Seal Brown Roan, Seal Dun, Seal Buckskin, Seal Brown Dunskin ...), Dun, Roan or pattern', () => {
    expect(absentSealModifierNames.filter(name => shadeCounts.has(name) || sealCounts.has(name))).toEqual([]);
    for (const name of ['Seal Brown Roan', 'Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin']) {
      expect([name, shadeCounts.has(name), sealCounts.has(name)]).toEqual([name, false, false]);
    }
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    expect([...sealCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    expect(genotypeCounts.dun).toBe(0);
    expect([...flags, ...sealFlags]).toEqual([]);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    for (const locus of ['Cr_Cream', 'Z_Silver', 'Ch_Champagne', 'Rn_Roan', 'Prl_Pearl']) {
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
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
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
  });

  it('moves Black one step only; Bay and Seal Brown take it at the ruled 0.8 : 0.2 split (Q-DESK-682 B)', () => {
    const e = profile.alleleWeights.E_Extension;
    const w = profile.alleleWeights.A_Agouti;
    const ePositive = e['E/e'] + e['E/E'];
    const black = ePositive * w['a/a'];
    // A Wild Bay pair (A+) counts with the plain pair it came from.
    const plainAa = w['A/a'] + w['A+/a'];
    const bayGain = ePositive * (plainAa + w['A/A'] + w['A+/A'] + w['A/At'] - (0.36 + 0.224 + 0.112));
    const sealGain = ePositive * (w['At/a'] + w['At/At'] - (0.09 + 0.014));
    expect(0.14 - black).toBeGreaterThan(0);
    expect(0.14 - black).toBeLessThanOrEqual(0.05 + 1e-12);
    expect(bayGain).toBeLessThanOrEqual(0.05 + 1e-12);
    expect(sealGain).toBeLessThanOrEqual(0.05 + 1e-12);
    expect(bayGain + sealGain).toBeCloseTo(0.14 - black, 12);
    expect(plainAa / (plainAa + w['At/a'])).toBeCloseTo(0.8, 12);
  });
});
