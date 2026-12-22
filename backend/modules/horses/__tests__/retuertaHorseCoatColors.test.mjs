/**
 * Retuerta horse coat colors (Equoria-wrgnm, Q-DESK-681), from Dot's color audit. Targets are game estimates, never shown to
 * players.
 *
 * Old contract (seed before this bead): G_Gray g/g 1 (no Grey). Shares of the whole breed by script through the real namer:
 * Chestnut 5, Bay 47.88, Black 38, Seal Brown 9.12, Grey 0.
 * Research: the Spanish Ministry breed morphology (torda) and the Cordoba research team name Grey for the Retuerta horse. No rate
 * or assay is published, so Grey is the Q-DESK-681 rare-gene default of about 1 founder in 200.
 * New contract: G/g 0.005, g/g 0.995; allowed Grey genotypes g/g and G/g. Every other weight, shade table and marking is
 * unchanged. Shares of the whole breed by the same script: Grey 0.5, Chestnut 4.975, Bay 47.6406, Black 37.81, Seal Brown
 * 9.0744 (each shade 1.29634). No Dun, Roan, Cream or pattern: the breed has no gene for them (its Dun alleles are nd1 and nd2,
 * neither is Dun); flecking is not Roan, so no Roan was added.
 *
 * Every share below is a hard-coded percent of the whole breed (family x shade weight x 0.995 non-Grey), never read from the
 * seed. Every shade check is capped at 0.15 points and every family check at 0.3, each at about 4 sampling deviations of its
 * own share (tolerance = min(cap, 4.2 deviations)). Grey, the rare family, is checked at 4.2 deviations (0.026 points) so that
 * halving (0.25) or doubling (1.0) its weight fails.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; shares are percent of all founders).
 * Chestnut is under 5 per cent, so it gets a forced-loci within-family stream; Seal Brown is checked on both streams.
 *   family (shadeBias)  founder share  stream (rolls)                      shade tolerance        deviations
 *   Chestnut            4.975          forced (1.8M), within family         each .15               4.1 or more
 *   Bay                 47.6406        whole-breed (1.3M)                   .15                    4.2 or more
 *   Black               37.81          whole-breed (1.3M)                   .15                    4.2 or more
 *   Seal Brown          9.0744         whole-breed (1.3M); forced (0.9M)    each .15; within .15   4.2; 4.1 or more
 *   Grey                0.5            whole-breed (1.3M)                   .026                   4.2
 * Seeds: whole-breed 20265401, forced seal brown 20265402, forced chestnut 20265403 (arbitrary, fixed before any run).
 * Five other whole-breed seeds (11,22,33,44,55) were run by scratch script: worst shade deviation 0.062 points (Standard Bay),
 * worst Seal Brown shade 0.030, worst Dark+Liver Chestnut 0.008, worst Grey 0.010; none failed. On the old seed the test fails
 * (Grey is never rolled).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Retuerta horse.txt');
const wholeRolls = 1300000;
const sealRolls = 1000000;
const chestnutRolls = 1800000;
const nameRolls = 2000;
const wholeSeed = 20265401;
const sealSeed = 20265402;
const chestnutSeed = 20265403;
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
// Percent of the whole breed, hard-coded (see the header): family share of all founders x shade weight; Seal Brown 9.0744 / 7.
const shadeTargets = [
  { names: ['Light Chestnut'], percent: 0.5473, family: 4.975, own: 0.11, total: 1 },
  { names: ['Red Chestnut'], percent: 1.592, family: 4.975, own: 0.32, total: 1 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 1.0447, family: 4.975, own: 0.21, total: 1 },
  { names: ['Standard Chestnut'], percent: 1.4428, family: 4.975, own: 0.29, total: 1 },
  { names: ['Golden Chestnut'], percent: 0.3483, family: 4.975, own: 0.07, total: 1 },
  { names: ['Golden Bay'], percent: 4.2485, family: 47.6406, own: 0.09, total: 1 },
  { names: ['Standard Bay'], percent: 23.1308, family: 47.6406, own: 0.49, total: 1 },
  { names: ['Mahogany Bay'], percent: 7.5529, family: 47.6406, own: 0.16, total: 1 },
  { names: ['Blood Bay'], percent: 5.6647, family: 47.6406, own: 0.12, total: 1 },
  { names: ['Copper Bay'], percent: 4.2485, family: 47.6406, own: 0.09, total: 1 },
  { names: ['Honey Bay'], percent: 2.3603, family: 47.6406, own: 0.05, total: 1 },
  { names: ['Nonfading Black'], percent: 18.905, family: 37.81, own: 0.5, total: 1 },
  { names: ['Fading Black'], percent: 18.905, family: 37.81, own: 0.5, total: 1 },
  ...sealNames.map(name => ({ names: [name], percent: 1.5124, family: 9.0744, own: 0.167, total: 1.002 })),
];
const familyTargets = [
  { label: 'Chestnut', names: chestnutNames, percent: 4.975, cap: shadeCap },
  { label: 'Bay', names: bayNames, percent: 47.6406, cap: familyCap },
  { label: 'Black', names: blackNames, percent: 37.81, cap: familyCap },
  { label: 'Seal Brown', names: sealNames, percent: 9.0744, cap: shadeCap },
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

describe('Retuerta horse coat colors (Equoria-wrgnm)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let wholeGrey = 0;
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, 'a/a': 0, 'g/g': 0, 'G/g': 0, dun: 0 };
  const flags = new Set();
  const shadeCounts = new Map();
  const sealCounts = new Map();
  const chestnutCounts = new Map();
  const chestnutFlags = new Set();
  const sealFlags = new Set();
  const unexpectedNames = new Set();
  const greyNames = [];

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Retuerta horse.txt'));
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
    forced.alleleWeights.E_Extension = { 'E/e': 0.35, 'E/E': 0.6 };
    forced.alleleWeights.A_Agouti = { 'At/a': 0.09, 'At/At': 0.006 };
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
    // Forced loci: only Chestnut horses (e/e, no Grey) at the seed's own agouti weights; checked within the family.
    const forcedChestnut = JSON.parse(JSON.stringify(profile));
    forcedChestnut.allowedAlleles.E_Extension = ['e/e'];
    forcedChestnut.alleleWeights.E_Extension = { 'e/e': 1 };
    forcedChestnut.allowedAlleles.G_Gray = ['g/g'];
    forcedChestnut.alleleWeights.G_Gray = { 'g/g': 1 };
    const chestnutRng = seededRng(chestnutSeed);
    for (let i = 0; i < chestnutRolls; i++) {
      const phenotype = calculateBreedPhenotype(
        generateGenotype(forcedChestnut, chestnutRng),
        forcedChestnut,
        chestnutRng,
      );
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          chestnutFlags.add(flag);
        }
      }
      chestnutCounts.set(phenotype.colorName, (chestnutCounts.get(phenotype.colorName) ?? 0) + 1);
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

  it('reads its own seed file: the parsed breed name is exactly Retuerta horse and only listed genotypes roll', () => {
    expect(breedName).toBe('Retuerta horse');
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(offList).toBe(0);
  });

  it('stores the unchanged weights exactly and the new Grey weights', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.4,
      'A/a': 0.3564,
      'A/A': 0.095,
      'A/At': 0.048,
      'At/At': 0.006,
      'At/a': 0.09,
      'A+/A': 0.001,
      'A+/a': 0.0036,
    });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.35, 'E/E': 0.6 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.995, 'G/g': 0.005 });
  });

  it('rolls the genotypes at their weights: e/e 5, E/e 35, E/E 60, a/a 40, G/g 0.5', () => {
    for (const [label, count, percent, cap] of [
      ['e/e', genotypeCounts['e/e'], 5, familyCap],
      ['E/e', genotypeCounts['E/e'], 35, familyCap],
      ['E/E', genotypeCounts['E/E'], 60, familyCap],
      ['a/a', genotypeCounts['a/a'], 40, familyCap],
      ['g/g', genotypeCounts['g/g'], 99.5, familyCap],
      ['G/g', genotypeCounts['G/g'], 0.5, familyCap],
    ]) {
      const tolerance = shareTolerance(percent, wholeRolls, cap);
      expect([label, Math.abs((count / wholeRolls) * 100 - percent) < tolerance]).toEqual([label, true]);
    }
  });

  it('rolls Grey on 0.5 per cent of founders (halving or doubling the weight fails) and every Grey genotype shows a Grey coat', () => {
    const tolerance = shareTolerance(0.5, wholeRolls, familyCap);
    expect(tolerance).toBeLessThan(0.03);
    expect(Math.abs((wholeGrey / wholeRolls) * 100 - 0.5)).toBeLessThan(tolerance);
    expect(wholeGrey).toBeGreaterThan(0);
    expect(greyNames.length).toBeGreaterThan(0);
    expect(greyNames.every(name => name.endsWith('Grey'))).toBe(true);
    expect(unexpectedNames.size).toBe(0);
  });

  it('rolls each Chestnut, Bay, Black and Seal Brown shade at its share of the whole breed (at most 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls the plain coat families at their whole-breed shares (Chestnut 4.975, Bay 47.6406, Black 37.81, Seal Brown 9.0744)', () => {
    for (const { names, percent, cap } of familyTargets) {
      near(names, percent, cap);
    }
  });

  it('rolls each Chestnut shade at its share of the family on a forced-loci stream (Standard 29, Red 32, Light 11, Golden 7, Dark and Liver 21)', () => {
    expect([...chestnutCounts.keys()].filter(name => !chestnutNames.includes(name))).toEqual([]);
    for (const [names, within] of [
      [['Standard Chestnut'], 29],
      [['Red Chestnut'], 32],
      [['Light Chestnut'], 11],
      [['Golden Chestnut'], 7],
      [['Dark Chestnut', 'Liver Chestnut'], 21],
    ]) {
      const count = names.reduce((sum, name) => sum + (chestnutCounts.get(name) ?? 0), 0);
      const share = (count / chestnutRolls) * 100;
      const tolerance = shareTolerance(within, chestnutRolls, shadeCap);
      expect([names, Math.abs(share - within) < tolerance]).toEqual([names, true]);
      expect(tolerance / sampleDeviation(within, chestnutRolls)).toBeGreaterThanOrEqual(4);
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
    expect([...flags, ...sealFlags, ...chestnutFlags]).toEqual([]);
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

  it('moves nothing but Grey: the whole-breed shares equal the old shares times 0.995 (hard-coded)', () => {
    const e = profile.alleleWeights.E_Extension;
    const w = profile.alleleWeights.A_Agouti;
    const ePositive = e['E/e'] + e['E/E'];
    const grey = profile.alleleWeights.G_Gray['G/g'];
    const shares = {
      chestnut: e['e/e'] * (1 - grey),
      black: ePositive * w['a/a'] * (1 - grey),
      // The Wild Bay pairs (A+) are bay horses too.
      bay: ePositive * (w['A/a'] + w['A/A'] + w['A/At'] + w['A+/A'] + w['A+/a']) * (1 - grey),
      seal: ePositive * (w['At/a'] + w['At/At']) * (1 - grey),
    };
    expect(shares.chestnut * 100).toBeCloseTo(4.975, 9);
    expect(shares.black * 100).toBeCloseTo(37.81, 9);
    expect(shares.bay * 100).toBeCloseTo(47.6406, 9);
    expect(shares.seal * 100).toBeCloseTo(9.0744, 9);
    expect(grey * 100).toBeCloseTo(0.5, 12);
  });
});
