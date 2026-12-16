/**
 * Sanfratellano founder color step (Equoria-4vnp4, Q-DESK-682 B), from Dot's color audit. Targets are game estimates, never
 * shown to players.
 *
 * Old contract (seed before this bead): E_Extension e/e 0.03, E/e 0.25, E/E 0.72; A_Agouti a/a 0.55, A/a 0.32, A/A 0.032,
 * A/At 0.016, At/At 0.002, At/a 0.08. Whole-breed visible shares: Chestnut 3, Black 0.97 * 0.55 = 53.35, Bay family
 * 0.97 * 0.45 = 43.65 (Seal Brown included).
 * Research direction (never copied as a target): the MASAF/ANAREAI 2026 standard accepts only Bay and Black coats, so visible
 * Chestnut is outside the registry palette; the hidden carriers stay (no stallion-only rule is modeled) and e/e stays an
 * allowed genotype so carrier pairings can still produce it.
 * New contract: one step away from visible Chestnut, capped at 5 points: e/e 0.03 -> 0, given to E/E (0.72 -> 0.75). E/e stays
 * 0.25 and every Agouti weight is unchanged, so Black and Bay rise in proportion: Chestnut 3 -> 0, Black 53.35 -> 55, Bay
 * family 43.65 -> 45.
 * Whole-breed visible shares of the new seed (hard-coded, from the weights): Chestnut 0; Black 0.55 * 100 = 55; Seal Brown
 * (At/At, At/a) 8.2; Bay (A/a, A/A, A/At) 0.368 * 100 = 36.8; Bay family 45. Each tolerance is at least 4 standard deviations
 * of the sampling error at 450000 rolls. Shade tables are not changed by this bead and are checked as constants.
 *
 * Drives the real generator and color engine with the real seed profile and a fixed seed.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Sanfratellano.txt');
const rolls = 450000;

// The old contract's constants (the seed before Equoria-4vnp4).
const old = {
  chestnutVisible: 0.03,
  blackVisible: 0.97 * 0.55,
  bayFamilyVisible: 0.97 * 0.45,
  E: { 'e/e': 0.03, 'E/e': 0.25, 'E/E': 0.72 },
};
const plainBay = ['Golden Bay', 'Standard Bay', 'Mahogany Bay'];
const plainChestnut = ['Standard Chestnut'];
const plainBlack = ['Nonfading Black', 'Fading Black'];
const plainSeal = [
  'Standard Seal Brown',
  'Light Seal Brown',
  'Dark Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
  'Sealskin',
];

describe('Sanfratellano coat colors (Equoria-4vnp4)', () => {
  let profile;
  const genotypeCounts = new Map();
  const names = new Map();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Sanfratellano.txt'));
    const rng = seededRng(20261221);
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

  it('parses the Sanfratellano seed, parses its name and rolls only genotypes it lists', () => {
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(offList).toBe(0);
  });

  it('stores the extension weights exactly and leaves the agouti weights alone', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0, 'E/e': 0.25, 'E/E': 0.75 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.55,
      'A/a': 0.32,
      'A/A': 0.032,
      'A/At': 0.016,
      'At/At': 0.002,
      'At/a': 0.08,
    });
  });

  it('rolls no Chestnut founder and keeps 25 per cent Chestnut carriers', () => {
    expect(genotypeCounts.get('extension:e/e') ?? 0).toBe(0);
    expect(names.get('Standard Chestnut') ?? 0).toBe(0);
    expect(Math.abs(genotypeShare('extension:E/e') - 25)).toBeLessThan(0.3);
    expect(Math.abs(genotypeShare('extension:E/E') - 75)).toBeLessThan(0.3);
  });

  it('rolls the plain coat families at their whole-breed shares', () => {
    expect(nameShare(plainChestnut)).toBe(0);
    expect(Math.abs(nameShare(plainBlack) - 55)).toBeLessThan(0.3);
    expect(Math.abs(nameShare(plainBay) - 36.8)).toBeLessThan(0.3);
    expect(Math.abs(nameShare(plainSeal) - 8.2)).toBeLessThan(0.25);
    expect(Math.abs(nameShare([...plainBay, ...plainSeal]) - 45)).toBeLessThan(0.3);
  });

  it('shows no color the breed does not carry', () => {
    const named = [...names.keys()].join('|');
    expect(named).not.toMatch(/Chestnut|Roan|Grey|Gray|Grulla|Buckskin|Palomino|Cremello|Perlino|Champagne|Silver/);
  });

  it('keeps the seven Seal Brown shades and the other shade tables unchanged', () => {
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['chocolate', 'dark', 'light', 'mahogany', 'sealskin', 'standard', 'black'].sort(),
    );
    expect(profile.shadeBias.Bay).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
  });

  it('moves no family more than 5 points of the starting horses from the old contract (Q-DESK-682 B)', () => {
    const cap = 0.05 + 1e-12;
    const e = profile.alleleWeights.E_Extension;
    const a = profile.alleleWeights.A_Agouti;
    const black = (1 - e['e/e']) * a['a/a'];
    const bayFamily = (1 - e['e/e']) * (1 - a['a/a']);
    expect(old.chestnutVisible - e['e/e']).toBeCloseTo(0.03, 12);
    expect(Math.abs(black - old.blackVisible)).toBeLessThanOrEqual(cap);
    expect(Math.abs(bayFamily - old.bayFamilyVisible)).toBeLessThanOrEqual(cap);
    // Direction: away from visible Chestnut only; carriers keep their weight.
    expect(e['E/e']).toBe(old.E['E/e']);
    expect(e['E/E'] - old.E['E/E']).toBeCloseTo(0.03, 12);
    for (const key of Object.keys(old.E)) {
      expect([key, Math.abs(e[key] - old.E[key]) <= cap]).toEqual([key, true]);
    }
  });
});
