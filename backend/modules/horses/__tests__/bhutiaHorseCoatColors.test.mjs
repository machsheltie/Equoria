/**
 * Bhutia Horse founder color step (Equoria-bpvad, Q-DESK-682 B), from Dot's color audit. Targets are game estimates,
 * never shown to players.
 *
 * Old contract (seed before this bead): A_Agouti a/a 0.30, A/a 0.336, A/A 0.1792, A/At 0.0896, At/At 0.0112, At/a
 * 0.084; Grey 22 per cent (g/g 0.78); E_Extension e/e 0.30, E/e 0.42, E/E 0.28. Whole-breed visible shares: Bay
 * 33.0221 + Seal Brown 5.1979 (Bay family 38.22), Chestnut 23.4, Black 16.38, Grey 22.
 * Research direction (never copied as a target): Gupta et al. sampled 35 Bhutia, 69 per cent Bay, 23 per cent
 * Chestnut, 8 per cent Grey and other colors pooled; India's census breed guide emphasizes Bay; the broader
 * description names Grey and "iron Grey" only qualitatively, so Grey is kept as it is.
 * New contract: one step toward Bay in which no family and no genotype weight moves more than 5 points of the
 * breed's starting horses. The 5-point cap falls on a/a (0.30 -> 0.25), taken from Black; the Bay genotypes keep
 * their proportions (0.70 -> 0.75 of the agouti locus: A/a 0.36, A/A 0.192, A/At 0.096, At/At 0.012, At/a 0.09).
 * Visible shares move 2.73 points: Black 16.38 -> 13.65, Bay family 38.22 -> 40.95.
 * Documented cost (constants only): the sample's Bay share stays well above the game's, and Black (13.65) and Grey (22)
 * stay above the sample's pooled 8 per cent; the rest of the move waits for later 5-point steps (Q-DESK-682 B).
 * Occasional Roan: no step here. It waits on Dot's research (Q-DESK-684 and Q-DESK-752): no typed Roan gene or
 * sampled share exists, so no color is added at an invented rate.
 *
 * Whole-breed visible shares of the new seed (hard-coded, from the weights): non-grey 0.78; Chestnut 0.78 * 0.30 =
 * 23.4; Black 0.78 * 0.70 * 0.25 = 13.65; Seal Brown (At/At, At/a) 0.78 * 0.70 * 0.102 = 5.5692; Bay (A/a, A/A,
 * A/At) 0.78 * 0.70 * 0.648 = 35.3808; Grey 22. Each tolerance is at least 4 standard deviations of the sampling error
 * at 410000 rolls. Breeding keeps any non-lethal genotype whose alleles belong to the breed, so two carriers can foal
 * G/G.
 *
 * Drives the real generator and color engine with the real seed profile and a fixed seed.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Second step (Equoria-0pjm9, owner ruling Q-DESK-682 B, which authorises changing this test). Old contract: a/a 0.25,
 * rabicano 4%, tendency mean 541; Black 13.65, Bay family 40.95 (Bay with Wild Bay 35.6808 and Seal Brown 5.5692).
 * New contract: a/a 0.20 (the bay genotypes keep their proportions), mean 539, so Black 10.92 and Bay family 43.68
 * (Bay with Wild Bay 37.7395, Seal Brown 5.9405); Chestnut 23.4 and Grey 22 unchanged. Rabicano comes out: no
 * pure-breed evidence (Q-DESK-760; tested in breedBatchSevenMarkingsCoatColors.test.mjs). 440000 rolls, so every
 * tolerance stays at 4 sampling deviations or more. This replaces any figure above that says otherwise.
 * MEASURED: five other seeds (20261214 + 11000 ... 55000) by script, no check failed. Smallest sd multiple of a
 * tolerance 4.0 (both bays); largest deviation 0.13 points (grey), largest in sd 2.6 (black).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Bhutia Horse.txt');
const rolls = 440000;

// The old contract's constants (the seed before Equoria-0pjm9).
const old = {
  A_Agouti: {
    'a/a': 0.25,
    'A/a': 0.3564,
    'A/A': 0.1901,
    'A/At': 0.096,
    'At/At': 0.012,
    'At/a': 0.09,
    'A+/A': 0.0019,
    'A+/a': 0.0036,
  },
  blackVisible: 0.78 * 0.7 * 0.25,
  bayFamilyVisible: 0.78 * 0.7 * 0.75,
  chestnutVisible: 0.78 * 0.3,
  greyVisible: 0.22,
};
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

describe('Bhutia Horse coat colors (Equoria-bpvad)', () => {
  let profile;
  const genotypeCounts = new Map();
  const names = new Map();
  let grayHorses = 0;
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Bhutia Horse.txt'));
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
      bump(genotypeCounts, `agouti:${genotype.A_Agouti}`);
      bump(genotypeCounts, `gray:${genotype.G_Gray}`);
      bump(names, phenotype.colorName);
      if (phenotype.isGrey) {
        grayHorses++;
      }
    }
  }, 120000);

  const genotypeShare = key => ((genotypeCounts.get(key) ?? 0) / rolls) * 100;
  const nameShare = list => (list.reduce((sum, key) => sum + (names.get(key) ?? 0), 0) / rolls) * 100;

  it('parses the Bhutia Horse seed and rolls only genotypes it lists', () => {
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
    expect(offList).toBe(0);
  });

  it('stores the agouti weights exactly (0.20 black, Bay genotypes in their old proportions)', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.2,
      'A/a': 0.3802,
      'A/A': 0.2028,
      'A/At': 0.1024,
      'At/At': 0.0128,
      'At/a': 0.096,
      'A+/A': 0.002,
      'A+/a': 0.0038,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 539, status: 'derived' });
  });

  it('rolls the agouti genotypes at their weights', () => {
    expect(Math.abs(genotypeShare('agouti:a/a') - 20)).toBeLessThan(0.3);
    expect(Math.abs(genotypeShare('agouti:A/a') - 38.02)).toBeLessThan(0.3);
    expect(Math.abs(genotypeShare('agouti:A/A') - 20.28)).toBeLessThan(0.3);
    expect(Math.abs(genotypeShare('agouti:At/a') - 9.6)).toBeLessThan(0.3);
  });

  it('keeps grey at 22 of 100 horses (g/g 0.78) as before', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.78, 'G/g': 0.18, 'G/G': 0.04 });
    expect(Math.abs((grayHorses / rolls) * 100 - 22)).toBeLessThan(0.3);
  });

  it('rolls the plain coat families at their whole-breed shares', () => {
    expect(Math.abs(nameShare(plainChestnut) - 23.4)).toBeLessThan(0.3);
    expect(Math.abs(nameShare(plainBlack) - 10.92)).toBeLessThan(0.25);
    expect(Math.abs(nameShare(plainBay) - 37.7395)).toBeLessThan(0.3);
    expect(Math.abs(nameShare(plainSeal) - 5.9405)).toBeLessThan(0.15);
    expect(Math.abs(nameShare([...plainBay, ...plainSeal]) - 43.68)).toBeLessThan(0.3);
  });

  it('shows no color the breed does not carry', () => {
    const named = [...names.keys()].join('|');
    expect(named).not.toMatch(/Roan|Dun|Grulla|Buckskin|Palomino|Cremello|Perlino|Champagne|Silver/);
  });

  it('keeps the six Seal Brown shades and the other shade tables unchanged', () => {
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['chocolate', 'dark', 'light', 'mahogany', 'standard', 'black'].sort(),
    );
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
  });

  it('pins the Seal Brown base by name (no Roan, Dun or Cream modifier can roll in this breed)', () => {
    const rng = () => 0.5;
    const seal = {
      E_Extension: 'E/e',
      A_Agouti: 'At/a',
      G_Gray: 'g/g',
      Cr_Cream: 'n/n',
      D_Dun: 'nd2/nd2',
      Prl_Pearl: 'n/n',
    };
    expect(calculateBreedPhenotype(seal, profile, rng).colorName).toMatch(/Seal Brown/);
  });

  it('moves no family more than 5 points of the starting horses from the old contract (Q-DESK-682 B)', () => {
    const cap = 0.05 + 1e-12;
    const a = profile.alleleWeights.A_Agouti;
    const e = profile.alleleWeights.E_Extension;
    const g = profile.alleleWeights.G_Gray;
    const nonGray = g['g/g'];
    const black = nonGray * (1 - e['e/e']) * a['a/a'];
    const bayFamily = nonGray * (1 - e['e/e']) * (1 - a['a/a']);
    const chestnut = nonGray * e['e/e'];
    expect(Math.abs(black - old.blackVisible)).toBeLessThanOrEqual(cap);
    expect(Math.abs(bayFamily - old.bayFamilyVisible)).toBeLessThanOrEqual(cap);
    expect(chestnut).toBeCloseTo(old.chestnutVisible, 12);
    expect(1 - nonGray).toBeCloseTo(old.greyVisible, 12);
    // Direction: toward Bay, away from Black, by exactly 2.73 points; nothing else moves.
    expect(old.blackVisible - black).toBeCloseTo(0.0273, 12);
    expect(bayFamily - old.bayFamilyVisible).toBeCloseTo(0.0273, 12);
    // Every genotype weight, donors included, moves at most 5 points.
    for (const key of Object.keys(old.A_Agouti)) {
      expect([key, Math.abs(a[key] - old.A_Agouti[key]) <= cap]).toEqual([key, true]);
    }
  });

  it('leaves the white marking data alone (Q-DESK-683)', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.2, strip: 0.12, blaze: 0.05, snip: 0.08 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.22);
    expect(profile.markingBias.maxLegsMarked).toBe(4);
  });
});
