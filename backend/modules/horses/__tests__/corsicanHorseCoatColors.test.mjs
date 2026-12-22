/**
 * Corsican horse founder color step (Equoria-plj7z, Q-DESK-682 B), from Dot's color audit. Targets are game estimates,
 * never shown to players.
 *
 * Old contract (seed before this bead): E_Extension e/e 0.10, E/e 0.42, E/E 0.48; A_Agouti a/a 0.35, A/a 0.336,
 * A/A 0.1472, A/At 0.0736, At/At 0.0092, At/a 0.084; no Grey. Whole-breed visible shares: Chestnut 10, Black 31.5,
 * Bay family 58.5 (Seal Brown included).
 * Research direction (never copied as a target): the studbook's recognized visible coats are Black, noir pangare and Bay;
 * visible Chestnut is outside that palette, and mares under the initial-registration clause may carry it, so carriers
 * are kept (no sex-linked inheritance, no stallion-only rule is modeled).
 * New contract: one step away from visible Chestnut, capped at 5 points of the breed's starting horses: e/e 0.10 -> 0.05,
 * given to E/E (0.48 -> 0.53). E/e (carriers) stays 0.42 and every Agouti weight is unchanged, so Black and Bay move
 * toward the registry coats in proportion: Chestnut 10 -> 5, Black 31.5 -> 33.25, Bay family 58.5 -> 61.75.
 * Whole-breed visible shares of the new seed (hard-coded, from the weights): Chestnut 5; Black 0.95 * 0.35 = 33.25;
 * Seal Brown (At/At, At/a) 0.95 * 0.0932 = 8.854; Bay (A/a, A/A, A/At) 0.95 * 0.5568 = 52.896. Each tolerance is at
 * least 4 standard deviations of the sampling error at 410000 rolls.
 * White face and leg markings were stepped later by Q-DESK-758 A (Equoria-q5y84); the marking roll has no sex or height gate.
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
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Corsican horse.txt');
const rolls = 410000;

// The old contract's constants (the seed before Equoria-plj7z).
const old = {
  chestnutVisible: 0.1,
  blackVisible: 0.9 * 0.35,
  bayFamilyVisible: 0.9 * 0.65,
  E: { 'e/e': 0.1, 'E/e': 0.42, 'E/E': 0.48 },
};
const plainBay = ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const plainChestnut = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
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

describe('Corsican horse coat colors (Equoria-plj7z)', () => {
  let profile;
  const genotypeCounts = new Map();
  const names = new Map();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Corsican horse.txt'));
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
      bump(genotypeCounts, `extension:${genotype.E_Extension}`);
      bump(names, phenotype.colorName);
    }
  }, 120000);

  const genotypeShare = key => ((genotypeCounts.get(key) ?? 0) / rolls) * 100;
  const nameShare = list => (list.reduce((sum, key) => sum + (names.get(key) ?? 0), 0) / rolls) * 100;

  it('parses the Corsican horse seed and rolls only genotypes it lists', () => {
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(offList).toBe(0);
  });

  it('stores the extension weights exactly and leaves the agouti weights and derived mean alone', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.42, 'E/E': 0.53 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.35,
      'A/a': 0.3326,
      'A/A': 0.1457,
      'A/At': 0.0736,
      'At/At': 0.0092,
      'At/a': 0.084,
      'A+/A': 0.0015,
      'A+/a': 0.0034,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 544, status: 'derived' });
  });

  it('rolls the extension genotypes at their weights, keeping 42 per cent Chestnut carriers', () => {
    expect(Math.abs(genotypeShare('extension:e/e') - 5)).toBeLessThan(0.15);
    expect(Math.abs(genotypeShare('extension:E/e') - 42)).toBeLessThan(0.3);
    expect(Math.abs(genotypeShare('extension:E/E') - 53)).toBeLessThan(0.3);
  });

  it('rolls the plain coat families at their whole-breed shares', () => {
    expect(Math.abs(nameShare(plainChestnut) - 5)).toBeLessThan(0.15);
    expect(Math.abs(nameShare(plainBlack) - 33.25)).toBeLessThan(0.3);
    expect(Math.abs(nameShare(plainBay) - 52.896)).toBeLessThan(0.3);
    expect(Math.abs(nameShare(plainSeal) - 8.854)).toBeLessThan(0.25);
    expect(Math.abs(nameShare([...plainBay, ...plainSeal]) - 61.75)).toBeLessThan(0.3);
  });

  it('shows no color the breed does not carry', () => {
    const named = [...names.keys()].join('|');
    expect(named).not.toMatch(/Roan|Grey|Gray|Grulla|Buckskin|Palomino|Cremello|Perlino|Champagne|Silver/);
  });

  it('keeps the six Seal Brown shades and the other shade tables unchanged', () => {
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['chocolate', 'dark', 'light', 'mahogany', 'standard', 'black'].sort(),
    );
    expect(profile.shadeBias.Bay).toEqual({
      light: 0.185,
      standard: 0.296,
      dark: 0.259,
      blood: 0.12,
      copper: 0.09,
      honey: 0.05,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
  });

  it('moves no family more than 5 points of the starting horses from the old contract (Q-DESK-682 B)', () => {
    const cap = 0.05 + 1e-12;
    const e = profile.alleleWeights.E_Extension;
    const a = profile.alleleWeights.A_Agouti;
    const black = (1 - e['e/e']) * a['a/a'];
    const bayFamily = (1 - e['e/e']) * (1 - a['a/a']);
    expect(old.chestnutVisible - e['e/e']).toBeCloseTo(0.05, 12);
    expect(Math.abs(black - old.blackVisible)).toBeLessThanOrEqual(cap);
    expect(Math.abs(bayFamily - old.bayFamilyVisible)).toBeLessThanOrEqual(cap);
    // Direction: away from visible Chestnut only; carriers keep their weight.
    expect(e['E/e']).toBe(old.E['E/e']);
    expect(e['E/E'] - old.E['E/E']).toBeCloseTo(0.05, 12);
    for (const key of Object.keys(old.E)) {
      expect([key, Math.abs(e[key] - old.E[key]) <= cap]).toEqual([key, true]);
    }
  });

  // Q-DESK-758 A (Equoria-q5y84) changed this contract. Old: face none 0.55, strip 0.12, blaze 0.05, snip 0.06, legs 0.25.
  // New: one small step lower, star kept (the full marking contract is in corsicanHorseMarkings.integration.test.mjs).
  it('holds the white marking data at the Q-DESK-758 A step, star and leg cap kept', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.6, star: 0.22, strip: 0.09, blaze: 0.04, snip: 0.05 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.markingBias.maxLegsMarked).toBe(4);
  });
});
