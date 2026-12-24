/**
 * Andalusian (Pure Spanish Horse) founder color step (Equoria-bdfp3, Q-DESK-682 B and Q-DESK-681 A), from Dot's
 * color audit. Targets are game estimates, never shown to players.
 *
 * Old contract (seed before this bead): Grey 70 per cent (g/g 0.30, G/g 0.45, G/G 0.25); any white on the face
 * 55 per cent (none 0.45; star 0.25, strip 0.13, blaze 0.07, snip 0.10); Cr_Cream n/n 0.985, n/Cr 0.015 (no
 * double cream); D_Dun without D/nd2 (nd1/nd1 0.05, nd1/nd2 0.10, nd2/nd2 0.85).
 * Research direction (never copied as a target): about 48 per cent Grey among about 224,213 PRE horses born
 * 2000-2016 (Poyato-Bonilla et al.); white on the face 34.2 per cent of 42,080 PRE (Encina et al.); a registered
 * Cremello and a revised double-Cream stallion (Epic Andalusians, ANCCE guide); a UC Davis true-Dun result on the
 * registered PRE stallion Vasallo de Marquez.
 * New contract: one step in that direction in which no family, donor included, moves more than 5 points of the
 * breed's starting horses. Grey 70 -> 65 (g/g 0.35, G/g 0.42, G/G 0.23); face white 55 -> 50 (none 0.50, the old
 * star : strip : blaze : snip proportions kept: 0.227, 0.118, 0.064, 0.091); rare Cr/Cr 0.005 (Cremello, Perlino,
 * Smoky Cream; n/n 0.98); rare D/nd2 0.005 (true Dun; nd2/nd2 0.845), each about 1 in 200 (Q-DESK-681 A).
 * Pearl stays out (deferred). The Seal Brown A-genotype split of Q-DESK-672 is untouched.
 *
 * Whole-breed visible shares of the new seed (hard-coded, from the weights): non-gray 0.35; plain coats (no cream,
 * dun or pearl, factor 0.98 * 0.995 * 0.999): Chestnut 0.35 * 0.2 = 6.8189, Black 0.35 * 0.8 * 0.35 = 9.5464, Bay
 * 0.35 * 0.8 * 0.552 = 15.0561, Seal Brown 0.35 * 0.8 * 0.098 = 2.673 (all times the factor); double cream 0.175,
 * true Dun 0.175 of all horses.
 * Each tolerance is at least 4 standard deviations of the sampling error at 100000 rolls. Breeding keeps any
 * non-lethal genotype whose alleles belong to the breed, so two carriers can foal Cr/Cr or G/G.
 *
 * Drives the real generator and color engine with the real seed profile and a fixed seed.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { ordinaryWhitePriorMeans } from '../services/appearanceMarkingModel.mjs';
import { inverseStandardNormal } from '../services/appearanceTendencyModel.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Andalusian.txt');
const rolls = 100000;

// The old contract's constants (the seed before Equoria-bdfp3).
const old = {
  G_Gray: { 'g/g': 0.3, 'G/g': 0.45, 'G/G': 0.25 },
  Cr_Cream: { 'n/n': 0.985, 'n/Cr': 0.015 },
  D_Dun: { 'nd1/nd1': 0.05, 'nd1/nd2': 0.1, 'nd2/nd2': 0.85 },
  faceNone: 0.45,
  agoutiAA: 0.2,
  agoutiAa: 0.45,
  agoutiaa: 0.35,
  eee: 0.2,
};
const plainFactor = 0.98 * 0.995 * 0.999;
const plainBay = ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const plainChestnut = [
  'Light Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const plainBlack = ['Nonfading Black', 'Fading Black'];
const plainSeal = [
  'Standard Seal Brown',
  'Light Seal Brown',
  'Dark Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];

describe('Andalusian coat colors (Equoria-bdfp3)', () => {
  let profile;
  const genotypeCounts = new Map();
  const names = new Map();
  let grayHorses = 0;
  let doubleCreamVisible = 0;
  let doubleCreamNamed = 0;
  let dunVisible = 0;
  let dunNamed = 0;
  let dunPlain = 0;
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Andalusian.txt'));
    const rng = seededRng(20261214);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(genotypeCounts, `gray:${genotype.G_Gray}`);
      bump(genotypeCounts, `cream:${genotype.Cr_Cream}`);
      bump(genotypeCounts, `dun:${genotype.D_Dun}`);
      bump(names, phenotype.colorName);
      if (phenotype.isGrey) {
        grayHorses++;
        continue;
      }
      if (genotype.Cr_Cream === 'Cr/Cr') {
        doubleCreamVisible++;
        if (/^(Cremello|Perlino|Wild Perlino|Seal Perlino|Smoky Cream)/.test(phenotype.colorName)) {
          doubleCreamNamed++;
        }
      } else if (genotype.D_Dun === 'D/nd2') {
        dunVisible++;
        // A cream-and-pearl combination is named for the pearl coat, as the engine already does for every breed.
        if (genotype.Prl_Pearl === 'n/n') {
          dunPlain++;
          if (/Dun|Grulla/.test(phenotype.colorName)) {
            dunNamed++;
          }
        }
      }
    }
  }, 20000);

  const genotypeShare = key => ((genotypeCounts.get(key) ?? 0) / rolls) * 100;
  const nameShare = list => (list.reduce((sum, key) => sum + (names.get(key) ?? 0), 0) / rolls) * 100;

  it('rolls only genotypes the seed lists', () => {
    expect(offList).toBe(0);
  });

  it('rolls gray on 65 of 100 horses (was 70), 4 standard deviations of sampling error', () => {
    expect(Math.abs((grayHorses / rolls) * 100 - 65)).toBeLessThan(0.61);
    expect(Math.abs(genotypeShare('gray:G/g') - 42)).toBeLessThan(0.63);
    expect(Math.abs(genotypeShare('gray:G/G') - 23)).toBeLessThan(0.54);
    expect(Math.abs(genotypeShare('gray:g/g') - 35)).toBeLessThan(0.61);
  });

  it('stores the gray weights exactly', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.35, 'G/g': 0.42, 'G/G': 0.23 });
  });

  it('rolls rare double cream at 1 in 200 and keeps single cream at 0.015', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.98, 'n/Cr': 0.015, 'Cr/Cr': 0.005 });
    expect(Math.abs(genotypeShare('cream:Cr/Cr') - 0.5)).toBeLessThan(0.09);
    expect(Math.abs(genotypeShare('cream:n/Cr') - 1.5)).toBeLessThan(0.16);
  });

  it('shows Cremello, Perlino and Smoky Cream on every double cream horse a gray overlay does not hide', () => {
    expect(Math.abs((doubleCreamVisible / rolls) * 100 - 0.175)).toBeLessThan(0.06);
    expect(doubleCreamNamed).toBe(doubleCreamVisible);
    for (const name of ['Cremello', 'Perlino', 'Smoky Cream']) {
      expect(names.has(name)).toBe(true);
      expect(Object.values(profile.shadeBias[name]).reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 9);
    }
  });

  it('rolls rare true Dun at 1 in 200 (a registered PRE stallion) and names it a Dun or Grulla coat', () => {
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd2', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd2': 0.005, 'nd1/nd1': 0.05, 'nd1/nd2': 0.1, 'nd2/nd2': 0.845 });
    expect(Math.abs(genotypeShare('dun:D/nd2') - 0.5)).toBeLessThan(0.09);
    expect(Math.abs((dunVisible / rolls) * 100 - 0.175)).toBeLessThan(0.06);
    expect(dunNamed).toBe(dunPlain);
    expect(dunPlain).toBeGreaterThan(0);
  });

  it('rolls the plain coat families at their whole-breed shares', () => {
    expect(Math.abs(nameShare(plainChestnut) - 0.35 * 0.2 * plainFactor * 100)).toBeLessThan(0.32);
    expect(Math.abs(nameShare(plainBlack) - 0.35 * 0.8 * 0.35 * plainFactor * 100)).toBeLessThan(0.38);
    expect(Math.abs(nameShare(plainBay) - 0.35 * 0.8 * 0.552 * plainFactor * 100)).toBeLessThan(0.46);
    expect(Math.abs(nameShare(plainSeal) - 0.35 * 0.8 * 0.098 * plainFactor * 100)).toBeLessThan(0.21);
  });

  it('keeps the Seal Brown split of Q-DESK-672 and the six Seal Brown shades unchanged', () => {
    // p = 0.2 (A/A before the split), q = 0.45 (A/a): A/A 0.64p, A/At 0.32p, At/At 0.04p; A/a 0.8q, At/a 0.2q.
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.35,
      'A/a': 0.3564,
      'A/A': 0.1267,
      'A/At': 0.064,
      'At/At': 0.008,
      'At/a': 0.09,
      'A+/A': 0.0013,
      'A+/a': 0.0036,
    });
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['chocolate', 'dark', 'light', 'mahogany', 'standard', 'black'].sort(),
    );
  });

  it('pins the Dun, Buckskin, Perlino and Dunskin Seal Brown coats by name', () => {
    const rng = () => 0.5;
    const seal = {
      E_Extension: 'E/e',
      A_Agouti: 'At/a',
      G_Gray: 'g/g',
      Cr_Cream: 'n/n',
      D_Dun: 'nd2/nd2',
      Prl_Pearl: 'n/n',
    };
    const nameOf = changes => calculateBreedPhenotype({ ...seal, ...changes }, profile, rng).colorName;
    expect(nameOf({ D_Dun: 'D/nd2' })).toBe('Seal Dun');
    expect(nameOf({ Cr_Cream: 'n/Cr' })).toBe('Seal Buckskin');
    expect(nameOf({ Cr_Cream: 'Cr/Cr' })).toBe('Seal Perlino');
    expect(nameOf({ Cr_Cream: 'n/Cr', D_Dun: 'D/nd2' })).toBe('Seal Brown Dunskin');
  });

  it('moves no family more than 5 points of the starting horses from the old contract (Q-DESK-682 B)', () => {
    const cap = 0.05 + 1e-12;
    const g = profile.alleleWeights.G_Gray;
    const a = profile.alleleWeights.A_Agouti;
    const e = profile.alleleWeights.E_Extension;
    const nowNonGray = g['g/g'];
    const oldNonGray = old.G_Gray['g/g'];
    const aClass = 1 - a['a/a'];
    const families = {
      gray: [1 - oldNonGray, 1 - nowNonGray],
      chestnut: [oldNonGray * old.eee, nowNonGray * e['e/e']],
      black: [oldNonGray * (1 - old.eee) * old.agoutiaa, nowNonGray * (1 - e['e/e']) * a['a/a']],
      bay: [oldNonGray * (1 - old.eee) * (1 - old.agoutiaa), nowNonGray * (1 - e['e/e']) * aClass],
      doubleCream: [0, nowNonGray * profile.alleleWeights.Cr_Cream['Cr/Cr']],
      dun: [0, nowNonGray * profile.alleleWeights.D_Dun['D/nd2']],
      faceWhite: [1 - old.faceNone, 1 - profile.markingBias.face.none],
    };
    for (const [family, [before, after]] of Object.entries(families)) {
      expect([family, Math.abs(after - before) <= cap]).toEqual([family, true]);
    }
    // The two the audit calls too common take exactly one step, away from nothing and toward the research.
    expect(families.gray[0] - families.gray[1]).toBeCloseTo(0.05, 12);
    expect(families.faceWhite[0] - families.faceWhite[1]).toBeCloseTo(0.05, 12);
    expect(families.gray[1]).toBeGreaterThan(0.48);
    expect(families.faceWhite[1]).toBeGreaterThan(0.342);
    // Every genotype weight, donors included, moves at most 5 points.
    const moved = (before, after) =>
      Object.keys({ ...before, ...after }).map(k => Math.abs((after[k] ?? 0) - (before[k] ?? 0)));
    for (const [locus, before] of Object.entries({ G_Gray: old.G_Gray, Cr_Cream: old.Cr_Cream, D_Dun: old.D_Dun })) {
      expect([locus, Math.max(...moved(before, profile.alleleWeights[locus])) <= cap]).toEqual([locus, true]);
    }
  });

  it('puts white on the face of 50 of 100 horses (was 55), keeping the old star, strip, blaze, snip proportions', () => {
    const face = profile.markingBias.face;
    expect(Object.values(face).reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 9);
    expect(face.none).toBeCloseTo(0.5, 9);
    expect(face.star).toBeCloseTo(0.227, 9);
    expect(face.strip).toBeCloseTo(0.118, 9);
    expect(face.blaze).toBeCloseTo(0.064, 9);
    expect(face.snip).toBeCloseTo(0.091, 9);
    const { means, sources } = ordinaryWhitePriorMeans({ markingBias: profile.markingBias });
    expect(sources.face).toBe('breedPrior');
    expect(means.face).toBeCloseTo(inverseStandardNormal(0.5), 9);
  });

  // Equoria-k01o5 (Q-DESK-783 A) lowered the per-leg chance 0.3 -> 0.25 on top of this bead's face step; the leg type mix and cap stand.
  it('keeps the leg type mix and cap of this color step (per-leg chance moved by Equoria-k01o5)', () => {
    expect(profile.markingBias.legsGeneralProbability).toBe(0.25);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.35,
      pastern: 0.3,
      sock: 0.22,
      stocking: 0.13,
    });
    expect(profile.markingBias.maxLegsMarked).toBe(4);
  });
});
